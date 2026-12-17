import { neon } from "./neonClient";

function formatIT(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

// Stessa regola dell'app: una fascia "15:00" vale dalle 15:00 alle 16:00.
function scheduleChange(slots, date, time) {
  if (!slots || slots.length === 0 || !date) return null;
  const toMin = (t) => {
    if (!t) return null;
    const [h, m] = t.split(":").map(Number);
    return h * 60 + (m || 0);
  };
  const t = toMin(time);
  const inBand = (s) => {
    const start = toMin(s.time);
    return t !== null && start !== null && t >= start && t < start + 60;
  };
  if (slots.some((s) => s.date === date && inBand(s))) return null;
  if (slots.some((s) => s.date === date)) return "orario";
  if (slots.some((s) => inBand(s))) return "data";
  return "data e orario";
}

function translateAuthError(msg) {
  if (!msg) return "Si è verificato un errore. Riprova.";
  const m = msg.toLowerCase();
  if (m.includes("invalid") && (m.includes("password") || m.includes("credential")))
    return "Email o password non corretti.";
  if (m.includes("already exist") || m.includes("already registered") || m.includes("duplicate"))
    return "Esiste già un account con questa email.";
  if (m.includes("password") && (m.includes("least") || m.includes("short")))
    return "La password è troppo corta (minimo 8 caratteri).";
  return msg;
}

// ---------------- Autenticazione ----------------

export async function getSession() {
  try {
    const { data } = await neon.auth.getSession();
    if (data && data.session && data.user) return data.user;
    return null;
  } catch (e) {
    console.error("getSession error:", e);
    return null;
  }
}

export async function signIn(email, password) {
  try {
    const res = await neon.auth.signIn.email({ email, password });
    if (res.error) return { ok: false, error: translateAuthError(res.error.message) };
    return { ok: true };
  } catch (e) {
    console.error("signIn error:", e);
    return { ok: false, error: "Errore di accesso: " + (e.message || String(e)) };
  }
}

export async function requestPasswordResetOtp(email) {
  try {
    const res = await neon.auth.forgetPassword.emailOtp({ email });
    if (res.error) return { ok: false, error: translateAuthError(res.error.message) };
    return { ok: true };
  } catch (e) {
    console.error("requestPasswordResetOtp error:", e);
    return { ok: false, error: "Non è stato possibile inviare il codice: " + (e.message || String(e)) };
  }
}

export async function resetPasswordWithOtp(email, otp, newPassword) {
  try {
    const check = await neon.auth.emailOtp.checkVerificationOtp({
      email,
      otp,
      type: "forget-password",
    });
    if (check.error || !check.data || !check.data.success) {
      return { ok: false, error: "Codice non valido o scaduto." };
    }
    const res = await neon.auth.emailOtp.resetPassword({ email, otp, password: newPassword });
    if (res.error) return { ok: false, error: translateAuthError(res.error.message) };
    return { ok: true };
  } catch (e) {
    console.error("resetPasswordWithOtp error:", e);
    return {
      ok: false,
      error: "Non è stato possibile reimpostare la password: " + (e.message || String(e)),
    };
  }
}

export async function signUpAdmin(email, password) {
  try {
    const res = await neon.auth.signUp.email({ email, password, name: email });
    if (res.error) return { ok: false, error: translateAuthError(res.error.message) };
    return { ok: true };
  } catch (e) {
    console.error("signUpAdmin error:", e);
    return { ok: false, error: "Errore nella creazione dell'account: " + (e.message || String(e)) };
  }
}

export async function signUpClient({
  businessName,
  email,
  password,
  deliveryAddress,
  phone,
  billingName,
  billingVat,
  billingAddress,
  clientType,
}) {
  try {
    const signUpRes = await neon.auth.signUp.email({ email, password, name: businessName });
    if (signUpRes.error) return { ok: false, error: translateAuthError(signUpRes.error.message) };
    const userId = signUpRes.data.user.id;
    // Se la lavanderia aveva già creato la scheda con questa email, l'account si collega a quella
    const claim = await claimAccount();
    if (claim.ok && claim.clientId) return { ok: true, claimed: true };
    const { error } = await neon.from("clients").insert([
      {
        user_id: userId,
        name: businessName,
        email,
        phone,
        delivery_address: deliveryAddress,
        billing_name: billingName,
        billing_vat: billingVat,
        billing_address: billingAddress,
        client_type: clientType || "privato",
      },
    ]);
    if (error) {
      console.error("signUpClient insert clients error:", error);
      return {
        ok: false,
        error: "Account creato ma non ho potuto salvare il profilo: " + error.message,
      };
    }
    return { ok: true };
  } catch (e) {
    console.error("signUpClient error:", e);
    return { ok: false, error: "Errore nella registrazione: " + (e.message || String(e)) };
  }
}

// Collega l'account appena entrato alla scheda cliente o addetta creata dalla lavanderia con la stessa email
export async function claimAccount() {
  try {
    const { data, error } = await neon.rpc("pz_claim_account");
    if (error) return { ok: false, error: error.message };
    return data || { ok: false };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

// Cliente creato dalla lavanderia (dal CRM): nessun account finché la persona non lo attiva con la sua email
export async function createInvitedClient(fields) {
  try {
    const email = (fields.email || "").trim().toLowerCase();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Email non valida" };
    const dup = await neon.from("clients").select("id").ilike("email", email);
    if (dup.data && dup.data.length) return { ok: false, error: "Esiste già un cliente con questa email" };
    const { data, error } = await neon.from("clients").insert([
      {
        user_id: null,
        name: fields.businessName,
        email,
        phone: fields.phone || "",
        delivery_address: fields.deliveryAddress || "",
        billing_name: fields.billingName || fields.businessName,
        billing_vat: fields.billingVat || "",
        billing_address: fields.billingAddress || fields.deliveryAddress || "",
        client_type: fields.clientType || "privato",
      },
    ]).select("id");
    if (error) {
      if (/null value in column "user_id"|not-null/i.test(error.message)) return { ok: false, error: "Per creare clienti dal CRM va rieseguito il file SQL aggiornato su Neon" };
      return { ok: false, error: "Non ho potuto creare il cliente: " + error.message };
    }
    return { ok: true, id: data && data[0] ? data[0].id : null };
  } catch (e) {
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

export async function signOut() {
  await neon.auth.signOut();
}

// ---------------- Lettura dati ----------------

export async function fetchAll() {
  const [catalogRes, clientsRes, ordersRes, notifRes, staffRes, returnsRes, addressesRes] = await Promise.all([
    neon.from("catalog_items").select("*").order("category"),
    neon.from("clients").select("*, client_pricing(item_id, price)"),
    neon.from("orders").select("*, order_items(*), order_slots(*), order_messages(*)"),
    neon.from("notifications").select("*"),
    neon.from("staff").select("user_id"),
    neon.from("returns").select("*"),
    neon.from("client_addresses").select("*").order("created_at"),
  ]);

  const catalog = (catalogRes.data || []).map((r) => ({
    id: r.id,
    name: r.name,
    category: r.category,
    weightKg: Number(r.weight_kg),
    clientId: r.client_id || null,
    price: r.price == null ? null : Number(r.price), // prezzo base del listino generale
    description: r.description || "",
  }));

  const clients = (clientsRes.data || []).map((c) => ({
    id: c.id,
    userId: c.user_id,
    name: c.name,
    paymentMethod: c.payment_method || "contanti",
    deliveryFee: Number(c.delivery_fee || 0),
    deliveryEnabled: !!c.delivery_enabled,
    clientType: c.client_type || "privato",
    pricing: Object.fromEntries(
      (c.client_pricing || []).map((p) => [p.item_id, Number(p.price)])
    ),
    account: {
      email: c.email || "",
      phone: c.phone || "",
      deliveryAddress: c.delivery_address || "",
      billingName: c.billing_name || "",
      billingVat: c.billing_vat || "",
      billingAddress: c.billing_address || "",
    },
  }));

  const orders = (ordersRes.data || []).map((o) => ({
    id: o.id,
    clientId: o.client_id,
    createdDate: o.created_date,
    status: o.status,
    paymentStatus: o.payment_status || "da_pagare",
    deliveryDate: o.delivery_date,
    deliveryTime: o.delivery_time ? o.delivery_time.slice(0, 5) : null,
    note: o.note || "",
    lastModification: o.last_modification || "",
    paymentMethod: o.payment_method || "contanti",
    deliveryFee: Number(o.delivery_fee || 0),
    createdBy: o.created_by || "client",
    addressId: o.address_id || null,
    addressLabel: o.address_label || "",
    addressSnapshot: o.address_snapshot || "",
    addressIntercom: o.address_intercom || "",
    addressFloor: o.address_floor || "",
    addressUnit: o.address_unit || "",
    addressNotes: o.address_notes || "",
    scheduleNoticeDismissed: o.schedule_notice_dismissed || "",
    total: Number(o.total),
    items: (o.order_items || []).map((it) => ({
      itemId: it.item_id,
      // pezzo creato solo per questo ordine (non è nel listino)
      customKey: it.item_id ? null : `c${it.id}`,
      weightKg: it.weight_kg != null ? Number(it.weight_kg) : null,
      name: it.name,
      qty: it.qty,
      price: Number(it.price),
    })),
    preferredSlots: (o.order_slots || []).map((s) => ({
      date: s.slot_date,
      time: s.slot_time ? s.slot_time.slice(0, 5) : "",
    })),
    messages: (o.order_messages || [])
      .map((m) => ({
        id: m.id,
        sender: m.sender,
        message: m.message,
        createdAt: m.created_at,
      }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }));

  const notifications = (notifRes.data || []).map((n) => ({
    id: n.id,
    clientId: n.client_id,
    message: n.message,
    createdAt: n.created_at,
    audience: n.audience || "client",
  }));

  const returns = (returnsRes.data || []).map((r) => ({
    id: r.id,
    clientId: r.client_id,
    orderId: r.order_id,
    itemName: r.item_name,
    qty: r.qty,
    amount: Number(r.amount),
    reason: r.reason,
    note: r.note || "",
    applied: r.applied,
    appliedOrderId: r.applied_order_id,
    createdAt: r.created_at,
    staffSeen: r.staff_seen !== false,
  }));

  const addresses = (addressesRes.data || []).map((a) => ({
    id: a.id,
    clientId: a.client_id,
    label: a.label,
    address: a.address,
    intercom: a.intercom || "",
    floor: a.floor || "",
    unit: a.unit || "",
    notes: a.notes || "",
    isDefault: !!a.is_default,
    createdAt: a.created_at,
  }));

  const isStaff = (staffRes.data || []).length > 0;

  // Cestino: clienti, strutture e ordini eliminati restano 7 giorni e si possono ripristinare
  const delAt = {};
  (clientsRes.data || []).forEach((c) => { if (c.deleted_at) delAt[c.id] = c.deleted_at; });
  (addressesRes.data || []).forEach((a) => { if (a.deleted_at) delAt[`a${a.id}`] = a.deleted_at; });
  const rawOrders = ordersRes.data || [];
  const orderDel = Object.fromEntries(rawOrders.filter((o) => o.deleted_at).map((o) => [o.id, o.deleted_at]));
  const live = {
    clients: clients.filter((c) => !delAt[c.id]),
    addresses: addresses.filter((a) => !delAt[`a${a.id}`]),
    orders: orders.filter((o) => !orderDel[o.id] && !delAt[o.clientId]),
  };
  const trash = {
    clients: clients.filter((c) => delAt[c.id]).map((c) => ({ ...c, deletedAt: delAt[c.id] })),
    addresses: addresses.filter((a) => delAt[`a${a.id}`]).map((a) => ({ ...a, deletedAt: delAt[`a${a.id}`] })),
    orders: orders.filter((o) => orderDel[o.id]).map((o) => ({ ...o, deletedAt: orderDel[o.id] })),
  };

  return { catalog, ...live, notifications, returns, isStaff, trash };
}

// ---------------- Clienti / listino ----------------

export async function setClientPrice(clientId, itemId, price) {
  await neon
    .from("client_pricing")
    .upsert([{ client_id: clientId, item_id: itemId, price }], { onConflict: "client_id,item_id" });
}

export async function removeClientItem(clientId, itemId) {
  await neon.from("client_pricing").delete().eq("client_id", clientId).eq("item_id", itemId);
}

export async function addCatalogItemForClient(clientId, { name, category, weightKg, price }) {
  const { data, error } = await neon
    .from("catalog_items")
    .insert([{ name, category, weight_kg: weightKg, client_id: clientId }])
    .select();
  if (error || !data || !data[0]) throw new Error(error?.message || "Errore creazione capo");
  const itemId = data[0].id;
  await neon.from("client_pricing").insert([{ client_id: clientId, item_id: itemId, price }]);
}

export async function setClientPaymentMethod(clientId, method) {
  try {
    const { error } = await neon.from("clients").update({ payment_method: method }).eq("id", clientId);
    if (error) return { ok: false, error: "Non ho potuto salvare: " + error.message };
    return { ok: true };
  } catch (e) {
    console.error("setClientPaymentMethod error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

export async function setClientDelivery(clientId, enabled, fee) {
  try {
    const { error, data } = await neon
      .from("clients")
      .update({ delivery_enabled: enabled, delivery_fee: enabled ? fee : 0 })
      .eq("id", clientId)
      .select();
    if (error) return { ok: false, error: "Non ho potuto salvare: " + error.message };
    if (!data || data.length === 0) {
      return { ok: false, error: "Il salvataggio non ha avuto effetto (probabile problema di permessi)." };
    }
    return { ok: true };
  } catch (e) {
    console.error("setClientDelivery error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

export async function completeProfile(clientId, fields) {
  try {
    const { error } = await neon
      .from("clients")
      .update({
        name: fields.businessName,
        delivery_address: fields.deliveryAddress,
        phone: fields.phone,
        billing_name: fields.billingName,
        billing_vat: fields.billingVat,
        billing_address: fields.billingAddress,
        client_type: fields.clientType || "privato",
      })
      .eq("id", clientId);
    if (error) {
      console.error("completeProfile error:", error);
      return { ok: false, error: "Non ho potuto salvare i dati: " + error.message };
    }
    return { ok: true };
  } catch (e) {
    console.error("completeProfile error:", e);
    return { ok: false, error: "Errore nel salvare i dati: " + (e.message || String(e)) };
  }
}

export async function createClientProfile(userId, email, fields) {
  try {
    const { error } = await neon.from("clients").insert([
      {
        user_id: userId,
        name: fields.businessName,
        email,
        phone: fields.phone,
        delivery_address: fields.deliveryAddress,
        billing_name: fields.billingName,
        billing_vat: fields.billingVat,
        billing_address: fields.billingAddress,
        client_type: fields.clientType || "privato",
      },
    ]);
    if (error) {
      console.error("createClientProfile error:", error);
      return { ok: false, error: "Non ho potuto salvare il profilo: " + error.message };
    }
    return { ok: true };
  } catch (e) {
    console.error("createClientProfile error:", e);
    return { ok: false, error: "Errore nel salvare il profilo: " + (e.message || String(e)) };
  }
}

// ---------------- Notifiche ----------------

export async function addNotification(clientId, message, audience = "client") {
  await neon.from("notifications").insert([{ client_id: clientId, message, audience }]);
}

// ---------------- Ordini ----------------


export async function createOrder({ clientId, items, total, preferredSlots, note, returns, paymentMethod, address, deliveryFee }) {
  const fee = Number(deliveryFee || 0);
  const { data, error } = await neon
    .from("orders")
    .insert([{
      client_id: clientId,
      total: total + fee,
      delivery_fee: fee,
      status: "nuovo",
      note: note || "",
      payment_method: paymentMethod || "contanti",
      created_by: "client",
      address_id: address?.id || null,
      address_label: address?.label || "",
      address_snapshot: address?.address || "",
      address_intercom: address?.intercom || "",
      address_floor: address?.floor || "",
      address_unit: address?.unit || "",
      address_notes: address?.notes || "",
    }])
    .select();
  if (error || !data || !data[0]) {
    console.error("createOrder insert orders error:", error);
    throw new Error(error?.message || "Errore nella creazione dell'ordine.");
  }
  const orderId = data[0].id;

  const fail = async (context, err) => {
    console.error(`createOrder error (${context}):`, err);
    // Ripulisco l'ordine appena creato per non lasciare dati a metà.
    await neon.from("orders").delete().eq("id", orderId);
    throw new Error(`Errore durante "${context}": ${err?.message || err}`);
  };

  if (items.length > 0) {
    const { error: itemsError } = await neon.from("order_items").insert(
      items.map((it) => ({ order_id: orderId, item_id: it.itemId, name: it.name, qty: it.qty, price: it.price }))
    );
    if (itemsError) await fail("salvataggio capi ordinati", itemsError);
  }
  if (preferredSlots && preferredSlots.length > 0) {
    const { error: slotsError } = await neon
      .from("order_slots")
      .insert(preferredSlots.map((s) => ({ order_id: orderId, slot_date: s.date, slot_time: s.time })));
    if (slotsError) await fail("salvataggio orari richiesti", slotsError);
  }
  if (note && note.trim()) {
    const { error: msgError } = await neon
      .from("order_messages")
      .insert([{ order_id: orderId, sender: "client", message: note.trim() }]);
    if (msgError) {
      // Non blocco l'intero ordine per una nota non salvata: la segnalo soltanto.
      console.error("createOrder note->message error:", msgError);
    } else {
      await addNotification(
        clientId,
        `Nuovo messaggio dal cliente sull'ordine #${orderId}: "${note.trim()}"`,
        "staff"
      );
    }
  }
  if (returns && returns.length > 0) {
    const { error: returnsError } = await neon.from("returns").insert(
      returns.map((r) => ({
        client_id: clientId,
        order_id: r.orderId || null,
        item_name: r.itemName,
        qty: r.qty,
        amount: r.amount,
        reason: r.reason,
        note: r.note || "",
        applied: false,
        staff_seen: false,
      }))
    );
    if (returnsError) await fail("salvataggio resi segnalati", returnsError);
  }
  await addNotification(clientId, `Il tuo ordine #${orderId} è stato ricevuto.`);
  return orderId;
}

export async function sendOrderMessage(orderId, sender, message) {
  try {
    const { error } = await neon
      .from("order_messages")
      .insert([{ order_id: orderId, sender, message }]);
    if (error) {
      console.error("sendOrderMessage error:", error);
      return { ok: false, error: "Non ho potuto inviare il messaggio: " + error.message };
    }
    if (sender === "staff") {
      const clientId = await getOrderClientId(orderId);
      if (clientId) {
        await addNotification(
          clientId,
          `La lavanderia ha una richiesta per il tuo ordine #${orderId}. Guarda i messaggi sull'ordine.`
        );
      }
    } else {
      const clientId = await getOrderClientId(orderId);
      if (clientId) {
        await addNotification(
          clientId,
          `Nuovo messaggio dal cliente sull'ordine #${orderId}: "${message}"`,
          "staff"
        );
      }
    }
    return { ok: true };
  } catch (e) {
    console.error("sendOrderMessage error:", e);
    return { ok: false, error: "Errore nell'invio del messaggio: " + (e.message || String(e)) };
  }
}

export async function markReturnSeen(returnId) {
  try {
    const { error } = await neon.from("returns").update({ staff_seen: true }).eq("id", returnId);
    if (error) return { ok: false, error: "Non ho potuto salvare: " + error.message };
    return { ok: true };
  } catch (e) {
    console.error("markReturnSeen error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

export async function deleteReturn(returnId) {
  try {
    const { error, data } = await neon.from("returns").delete().eq("id", returnId).select();
    if (error) return { ok: false, error: "Non ho potuto eliminare: " + error.message };
    if (!data || data.length === 0) {
      return { ok: false, error: "Il reso non risulta eliminato (probabile problema di permessi)." };
    }
    return { ok: true };
  } catch (e) {
    console.error("deleteReturn error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

export async function adminCreateOrder({ clientId, items, total, deliveryDate, deliveryTime, paymentMethod, returnIds, address, deliveryFee }) {
  const status = deliveryDate ? "programmato" : "nuovo";
  const fee = Number(deliveryFee || 0);
  const { data, error } = await neon
    .from("orders")
    .insert([
      {
        client_id: clientId,
        total: total + fee,
        delivery_fee: fee,
        status,
        delivery_date: deliveryDate || null,
        delivery_time: deliveryTime || null,
        payment_method: paymentMethod || "contanti",
        created_by: "lavanderia",
        address_id: address?.id || null,
        address_label: address?.label || "",
        address_snapshot: address?.address || "",
        address_intercom: address?.intercom || "",
        address_floor: address?.floor || "",
        address_unit: address?.unit || "",
        address_notes: address?.notes || "",
      },
    ])
    .select();
  if (error || !data || !data[0]) {
    console.error("adminCreateOrder insert orders error:", error);
    throw new Error(error?.message || "Errore nella creazione dell'ordine.");
  }
  const orderId = data[0].id;
  if (items.length > 0) {
    const { error: itemsError } = await neon.from("order_items").insert(
      items.map((it) => ({ order_id: orderId, item_id: it.itemId, name: it.name, qty: it.qty, price: it.price }))
    );
    if (itemsError) {
      console.error("adminCreateOrder items error:", itemsError);
      await neon.from("orders").delete().eq("id", orderId);
      throw new Error("Errore durante il salvataggio dei capi: " + itemsError.message);
    }
  }
  if (returnIds && returnIds.length > 0) {
    await applyReturnsToOrder(returnIds, orderId);
  }
  await addNotification(clientId, `La lavanderia ha registrato un nuovo ordine per te (#${orderId}).`);
  if (deliveryDate) {
    await addNotification(
      clientId,
      `Il tuo ordine #${orderId} è stato programmato per il ${formatIT(deliveryDate)} alle ${deliveryTime}.`
    );
  }
  return orderId;
}

async function getOrderClientId(orderId) {
  const { data } = await neon.from("orders").select("client_id").eq("id", orderId);
  return data && data[0] ? data[0].client_id : null;
}

export async function scheduleOrder(orderId, date, time) {
  const clientId = await getOrderClientId(orderId);
  await neon
    .from("orders")
    .update({ status: "programmato", delivery_date: date, delivery_time: time })
    .eq("id", orderId);
  if (clientId) {
    const { data: slotRows } = await neon
      .from("order_slots")
      .select("slot_date, slot_time")
      .eq("order_id", orderId);
    const requested = (slotRows || []).map((r) => ({
      date: r.slot_date,
      time: r.slot_time ? r.slot_time.slice(0, 5) : "",
    }));
    const change = scheduleChange(requested, date, time);
    const when = `${formatIT(date)} alle ${time}`;
    const message = !change
      ? `Il tuo ordine #${orderId} è stato programmato per il ${when}.`
      : `⚠️ ATTENZIONE: per l'ordine #${orderId} la lavanderia ha modificato ${
          change === "data e orario" ? "data e orario" : change === "data" ? "la data" : "l'orario"
        } di consegna. Nuova consegna: ${when} (avevi richiesto ${requested
          .map((s) => `${formatIT(s.date)} ${s.time}`)
          .join(" / ")}). Scrivici nei messaggi dell'ordine se hai bisogno di riparlarne.`;
    await addNotification(clientId, message);
  }
}

export async function unscheduleOrder(orderId) {
  const clientId = await getOrderClientId(orderId);
  await neon
    .from("orders")
    .update({ status: "pronto", delivery_date: null, delivery_time: null })
    .eq("id", orderId);
  if (clientId) {
    await addNotification(
      clientId,
      `La consegna del tuo ordine #${orderId} è stata rimandata: verrà riprogrammata a breve.`
    );
  }
}

export async function markReady(orderId) {
  try {
    const { data, error } = await neon
      .from("orders")
      .update({ status: "pronto" })
      .eq("id", orderId)
      .select("id, status");
    if (error) {
      console.error("markReady error:", error);
      return { ok: false, error: "Non ho potuto segnare l'ordine come pronto: " + error.message };
    }
    if (!data || data.length === 0) {
      return {
        ok: false,
        error: "L'ordine non è stato aggiornato (nessuna riga modificata: controlla i permessi sul database).",
      };
    }
    return { ok: true };
  } catch (e) {
    console.error("markReady error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

export async function markDelivered(orderId) {
  const clientId = await getOrderClientId(orderId);
  await neon.from("orders").update({ status: "consegnato" }).eq("id", orderId);
  if (clientId) {
    await addNotification(clientId, `Il tuo ordine #${orderId} è stato consegnato. Grazie!`);
  }
}

export async function deleteOrder(orderId) {
  try {
    const clientId = await getOrderClientId(orderId);
    const soft = await softDelete("orders", orderId);
    if (soft.ok) {
      if (clientId) await addNotification(clientId, `Il tuo ordine #${orderId} è stato annullato dalla lavanderia.`);
      return soft;
    }
    if (soft.error) return { ok: false, error: "Non ho potuto eliminare l'ordine: " + soft.error };

    const { error: err1 } = await neon.from("returns").delete().eq("order_id", orderId);
    if (err1) {
      console.error("deleteOrder returns(order_id) error:", err1);
      return { ok: false, error: "Non ho potuto eliminare i resi collegati: " + err1.message };
    }
    const { error: err2 } = await neon.from("returns").delete().eq("applied_order_id", orderId);
    if (err2) {
      console.error("deleteOrder returns(applied_order_id) error:", err2);
      return { ok: false, error: "Non ho potuto eliminare i crediti collegati: " + err2.message };
    }
    const { error: err3, data } = await neon.from("orders").delete().eq("id", orderId).select();
    if (err3) {
      console.error("deleteOrder orders error:", err3);
      return { ok: false, error: "Non ho potuto eliminare l'ordine: " + err3.message };
    }
    if (!data || data.length === 0) {
      return { ok: false, error: "L'ordine non risulta eliminato (probabile problema di permessi)." };
    }
    if (clientId) {
      await addNotification(clientId, `Il tuo ordine #${orderId} è stato annullato dalla lavanderia.`);
    }
    return { ok: true };
  } catch (e) {
    console.error("deleteOrder error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

export async function updateOrderItemQty(orderId, itemId, newQty) {
  if (newQty <= 0) {
    await neon.from("order_items").delete().eq("order_id", orderId).eq("item_id", itemId);
  } else {
    await neon.from("order_items").update({ qty: newQty }).eq("order_id", orderId).eq("item_id", itemId);
  }
  const { data: itemRows } = await neon.from("order_items").select("qty, price").eq("order_id", orderId);
  const total = (itemRows || []).reduce((s, it) => s + it.qty * Number(it.price), 0);
  await neon.from("orders").update({ total }).eq("id", orderId);
}

export async function updateOrderItems(orderId, items) {
  try {
    const { data: oldRows } = await neon
      .from("order_items")
      .select("*")
      .eq("order_id", orderId);
    const oldItems = oldRows || [];
    const keep = items.filter((it) => it.qty > 0);
    // Il peso si salva solo per i pezzi creati per questo ordine (gli altri lo prendono dal catalogo)
    const hasCustom = keep.some((it) => !it.itemId) || oldItems.some((r) => r.weight_kg != null);
    const toRow = (it) => ({
      order_id: orderId,
      item_id: it.itemId || null,
      name: it.name,
      qty: it.qty,
      price: it.price,
      ...(hasCustom ? { weight_kg: it.itemId ? null : it.weightKg ?? null } : {}),
    });

    await neon.from("order_items").delete().eq("order_id", orderId);
    if (keep.length > 0) {
      const { error: insErr } = await neon.from("order_items").insert(keep.map(toRow));
      if (insErr) {
        // Ripristino i pezzi di prima, così l'ordine non resta vuoto
        if (oldItems.length > 0) {
          await neon.from("order_items").insert(oldItems.map(({ id, ...rest }) => rest));
        }
        return { ok: false, error: "Non ho potuto salvare i pezzi: " + insErr.message };
      }
    }
    const total = keep.reduce((s, it) => s + it.qty * it.price, 0);
    await neon.from("orders").update({ total }).eq("id", orderId);

    const oldKey = (it) => it.item_id ?? `c:${it.name}`;
    const newKey = (it) => it.itemId ?? `c:${it.name}`;
    const oldMap = Object.fromEntries(oldItems.map((it) => [oldKey(it), it]));
    const newMap = Object.fromEntries(keep.map((it) => [newKey(it), it]));
    const diffLines = [];
    const summaryParts = [];
    for (const it of keep) {
      const old = oldMap[newKey(it)];
      if (!old) {
        diffLines.push(`+ aggiunto ${it.qty}× ${it.name}`);
        summaryParts.push(`aggiunto ${it.qty}× ${it.name}`);
      } else if (old.qty !== it.qty) {
        diffLines.push(`✎ ${it.name}: da ${old.qty} a ${it.qty} pezzi`);
        summaryParts.push(`${it.name} da ${old.qty} a ${it.qty}`);
      }
    }
    for (const old of oldItems) {
      if (!newMap[oldKey(old)]) {
        diffLines.push(`− rimosso ${old.qty}× ${old.name}`);
        summaryParts.push(`rimosso ${old.qty}× ${old.name}`);
      }
    }

    if (diffLines.length > 0) {
      await neon
        .from("orders")
        .update({ last_modification: summaryParts.join("; ") })
        .eq("id", orderId);
      const clientId = await getOrderClientId(orderId);
      if (clientId) {
        const message = `La lavanderia ha modificato il tuo ordine #${orderId}:\n${diffLines.join("\n")}`;
        await neon.from("order_messages").insert([{ order_id: orderId, sender: "staff", message }]);
        await addNotification(
          clientId,
          `Il tuo ordine #${orderId} è stato modificato dalla lavanderia. Guarda i dettagli.`
        );
      }
    }

    return { ok: true };
  } catch (e) {
    console.error("updateOrderItems error:", e);
    return { ok: false, error: "Errore nel salvare i capi: " + (e.message || String(e)) };
  }
}

// ---------------- Catalogo ----------------

// Listino generale: articolo valido per tutti (client_id vuoto) con peso, prezzo base e note
export async function createCatalogItem({ name, category, weightKg, price, description }) {
  const row = { name, category, weight_kg: Number(weightKg) || 0, client_id: null, price: price === "" || price == null ? null : Number(price), description: description || "" };
  let { data, error } = await neon.from("catalog_items").insert([row]).select();
  if (error && /price|description|schema cache/i.test(error.message || "")) {
    const { price: _p, description: _d, ...old } = row;
    ({ data, error } = await neon.from("catalog_items").insert([old]).select());
  }
  if (error) return { ok: false, error: "Non ho potuto creare l'articolo: " + error.message };
  return { ok: true, id: data && data[0] ? data[0].id : null };
}
export async function updateCatalogItem(itemId, fields) {
  const row = {};
  if (fields.name !== undefined) row.name = fields.name;
  if (fields.category !== undefined) row.category = fields.category;
  if (fields.weightKg !== undefined) row.weight_kg = Number(fields.weightKg) || 0;
  if (fields.price !== undefined) row.price = fields.price === "" || fields.price == null ? null : Number(fields.price);
  if (fields.description !== undefined) row.description = fields.description;
  if (fields.clientId !== undefined) row.client_id = fields.clientId;
  let { error } = await neon.from("catalog_items").update(row).eq("id", itemId);
  if (error && /price|description|schema cache/i.test(error.message || "")) {
    const { price: _p, description: _d, ...old } = row;
    if (!Object.keys(old).length) return { ok: false, error: "Per prezzo base e note va rieseguito il file SQL aggiornato su Neon" };
    ({ error } = await neon.from("catalog_items").update(old).eq("id", itemId));
  }
  if (error) return { ok: false, error: "Non ho potuto salvare: " + error.message };
  return { ok: true };
}

export async function deleteCatalogItem(itemId) {
  try {
    const { error } = await neon.from("catalog_items").delete().eq("id", itemId);
    if (error) return { ok: false, error: "Non ho potuto eliminare la tipologia: " + error.message };
    return { ok: true };
  } catch (e) {
    console.error("deleteCatalogItem error:", e);
    return { ok: false, error: "Errore nell'eliminazione: " + (e.message || String(e)) };
  }
}

export async function updateCatalogItemWeight(itemId, weightKg) {
  try {
    const { error } = await neon.from("catalog_items").update({ weight_kg: weightKg }).eq("id", itemId);
    if (error) return { ok: false, error: "Non ho potuto salvare il peso: " + error.message };
    return { ok: true };
  } catch (e) {
    console.error("updateCatalogItemWeight error:", e);
    return { ok: false, error: "Errore nel salvare il peso: " + (e.message || String(e)) };
  }
}

// ---------------- Clienti (eliminazione) ----------------

// Nel cestino (7 giorni). Se il database non è aggiornato, si cancella come prima.
async function softDelete(table, id) {
  const { error } = await neon.from(table).update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (!error) return { ok: true, soft: true };
  if (/deleted_at|schema cache/i.test(error.message || "")) return { ok: false, missing: true };
  return { ok: false, error: error.message };
}
export async function restoreItem(table, id) {
  const { error } = await neon.from(table).update({ deleted_at: null }).eq("id", id);
  if (error) return { ok: false, error: "Non ho potuto ripristinare: " + error.message };
  return { ok: true };
}
export async function deleteClient(clientId) {
  const soft = await softDelete("clients", clientId);
  if (soft.ok) return soft;
  if (soft.error) return { ok: false, error: "Non ho potuto eliminare il cliente: " + soft.error };
  try {
    const { error } = await neon.from("clients").delete().eq("id", clientId);
    if (error) return { ok: false, error: "Non ho potuto eliminare il cliente: " + error.message };
    return { ok: true };
  } catch (e) {
    console.error("deleteClient error:", e);
    return { ok: false, error: "Errore nell'eliminazione: " + (e.message || String(e)) };
  }
}

// ---------------- Appartamenti/indirizzi ----------------

export async function createAddress(clientId, fields) {
  try {
    if (fields.isDefault) {
      await neon.from("client_addresses").update({ is_default: false }).eq("client_id", clientId);
    }
    const { error } = await neon.from("client_addresses").insert([
      {
        client_id: clientId,
        label: fields.label,
        address: fields.address,
        intercom: fields.intercom || "",
        floor: fields.floor || "",
        unit: fields.unit || "",
        notes: fields.notes || "",
        is_default: !!fields.isDefault,
      },
    ]);
    if (error) return { ok: false, error: "Non ho potuto salvare l'appartamento: " + error.message };
    return { ok: true };
  } catch (e) {
    console.error("createAddress error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

export async function updateAddress(addressId, fields) {
  try {
    if (fields.isDefault) {
      const { data } = await neon.from("client_addresses").select("client_id").eq("id", addressId);
      const clientId = data && data[0] ? data[0].client_id : null;
      if (clientId) {
        await neon.from("client_addresses").update({ is_default: false }).eq("client_id", clientId);
      }
    }
    const { error } = await neon
      .from("client_addresses")
      .update({
        label: fields.label,
        address: fields.address,
        intercom: fields.intercom || "",
        floor: fields.floor || "",
        unit: fields.unit || "",
        notes: fields.notes || "",
        is_default: !!fields.isDefault,
      })
      .eq("id", addressId);
    if (error) return { ok: false, error: "Non ho potuto salvare le modifiche: " + error.message };
    return { ok: true };
  } catch (e) {
    console.error("updateAddress error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

export async function deleteAddress(addressId) {
  const soft = await softDelete("client_addresses", addressId);
  if (soft.ok) return soft;
  if (soft.error) return { ok: false, error: "Non ho potuto eliminare l'appartamento: " + soft.error };
  try {
    const { error } = await neon.from("client_addresses").delete().eq("id", addressId);
    if (error) return { ok: false, error: "Non ho potuto eliminare l'appartamento: " + error.message };
    return { ok: true };
  } catch (e) {
    console.error("deleteAddress error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

// ---------------- Resi ----------------

export async function createReturn({ clientId, orderId, itemName, qty, amount, reason, note }) {
  try {
    const { error } = await neon.from("returns").insert([
      {
        client_id: clientId,
        order_id: orderId || null,
        item_name: itemName,
        qty,
        amount,
        reason,
        note: note || "",
      },
    ]);
    if (error) return { ok: false, error: "Non ho potuto registrare il reso: " + error.message };
    if (orderId) {
      await addNotification(
        clientId,
        `Abbiamo registrato un reso di ${qty}× ${itemName} sul tuo ordine #${orderId} (€${Number(
          amount
        ).toFixed(2)} a tuo credito).`
      );
    }
    return { ok: true };
  } catch (e) {
    console.error("createReturn error:", e);
    return { ok: false, error: "Errore nel registrare il reso: " + (e.message || String(e)) };
  }
}

export async function updateReturn(returnId, { qty, amount, reason, note }) {
  try {
    const { error } = await neon
      .from("returns")
      .update({ qty, amount, reason, note: note || "" })
      .eq("id", returnId);
    if (error) return { ok: false, error: "Non ho potuto salvare le modifiche: " + error.message };
    return { ok: true };
  } catch (e) {
    console.error("updateReturn error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

export async function applyReturnsToOrder(returnIds, orderId) {
  try {
    const { data: returnRows } = await neon.from("returns").select("amount, client_id").in("id", returnIds);
    const totalCredit = (returnRows || []).reduce((s, r) => s + Number(r.amount), 0);
    await neon.from("returns").update({ applied: true, applied_order_id: orderId }).in("id", returnIds);
    const { data: orderRows } = await neon.from("orders").select("total").eq("id", orderId);
    const currentTotal = orderRows && orderRows[0] ? Number(orderRows[0].total) : 0;
    const newTotal = Math.max(0, currentTotal - totalCredit);
    await neon.from("orders").update({ total: newTotal }).eq("id", orderId);
    const clientId = returnRows && returnRows[0] ? returnRows[0].client_id : null;
    if (clientId) {
      await addNotification(
        clientId,
        `Abbiamo applicato un credito di €${totalCredit.toFixed(2)} al tuo ordine #${orderId}.`
      );
    }
    return { ok: true };
  } catch (e) {
    console.error("applyReturnsToOrder error:", e);
    return { ok: false, error: "Errore nell'applicare il credito: " + (e.message || String(e)) };
  }
}

// ---------------- Modifica indirizzo ordine (cliente) ----------------
// Il cliente può cambiare l'indirizzo finché la consegna non è programmata.
// La sicurezza vera è nel database (RLS + trigger): qui c'è solo il controllo "gentile".
const ADDRESS_EDITABLE_STATUSES = ["nuovo", "pronto"];

export async function updateOrderAddress(orderId, fields) {
  try {
    const label = (fields.label || "").trim();
    const address = (fields.address || "").trim();
    if (!label) return { ok: false, error: "Inserisci il nome della struttura." };
    if (address.length < 6) {
      return { ok: false, error: "Inserisci l'indirizzo completo (via, numero civico e città)." };
    }

    const { data: rows, error: readErr } = await neon
      .from("orders")
      .select("id, client_id, status")
      .eq("id", orderId);
    if (readErr) return { ok: false, error: "Non ho potuto leggere l'ordine: " + readErr.message };
    const current = rows && rows[0];
    if (!current) return { ok: false, error: "Ordine non trovato." };
    if (!ADDRESS_EDITABLE_STATUSES.includes(current.status)) {
      return {
        ok: false,
        error:
          "La consegna è già stata programmata: l'indirizzo non è più modificabile. Scrivi alla lavanderia nei messaggi dell'ordine.",
      };
    }

    const { data, error } = await neon
      .from("orders")
      .update({
        address_id: fields.addressId || null,
        address_label: label,
        address_snapshot: address,
        address_intercom: (fields.intercom || "").trim(),
        address_floor: (fields.floor || "").trim(),
        address_unit: (fields.unit || "").trim(),
        address_notes: (fields.notes || "").trim(),
      })
      .eq("id", orderId)
      .in("status", ADDRESS_EDITABLE_STATUSES)
      .select("id");
    if (error) return { ok: false, error: "Non ho potuto salvare l'indirizzo: " + error.message };
    if (!data || data.length === 0) {
      return {
        ok: false,
        error:
          "L'indirizzo non è stato aggiornato (ordine non modificabile o permessi mancanti). Riprova o scrivi alla lavanderia.",
      };
    }

    // Avviso la lavanderia nella chat dell'ordine (così compare come nuovo messaggio del cliente)
    const msg = `📍 Ho modificato l'indirizzo di consegna: ${label} — ${address}`;
    const { error: msgErr } = await neon
      .from("order_messages")
      .insert([{ order_id: orderId, sender: "client", message: msg }]);
    if (msgErr) console.error("updateOrderAddress message error:", msgErr);
    await addNotification(
      current.client_id,
      `Il cliente ha modificato l'indirizzo di consegna dell'ordine #${orderId}: ${label} — ${address}`,
      "staff"
    );

    return { ok: true };
  } catch (e) {
    console.error("updateOrderAddress error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

// ---------------- Modifica data/orario richiesti (cliente) ----------------
// Stessa regola dell'indirizzo: consentito solo finché la consegna non è programmata.
export async function updateOrderSlots(orderId, slots) {
  try {
    const clean = (slots || [])
      .filter((s) => s && s.date && s.time)
      .map((s) => ({ date: s.date, time: s.time.slice(0, 5) }));
    if (clean.length === 0) return { ok: false, error: "Indica almeno una fascia oraria." };

    const { data: rows, error: readErr } = await neon
      .from("orders")
      .select("id, client_id, status")
      .eq("id", orderId);
    if (readErr) return { ok: false, error: "Non ho potuto leggere l'ordine: " + readErr.message };
    const current = rows && rows[0];
    if (!current) return { ok: false, error: "Ordine non trovato." };
    if (!ADDRESS_EDITABLE_STATUSES.includes(current.status)) {
      return { ok: false, error: "La consegna è già stata programmata dalla lavanderia." };
    }

    const { data: oldRows, error: slotsErr } = await neon
      .from("order_slots")
      .select("slot_date, slot_time")
      .eq("order_id", orderId);
    if (slotsErr) return { ok: false, error: "Non ho potuto leggere gli orari: " + slotsErr.message };
    const old = (oldRows || []).map((r) => ({
      date: r.slot_date,
      time: r.slot_time ? r.slot_time.slice(0, 5) : "",
    }));
    const key = (s) => `${s.date}|${s.time}`;
    const oldKeys = new Set(old.map(key));
    const newKeys = new Set(clean.map(key));
    const toAdd = clean.filter((s) => !oldKeys.has(key(s)));
    const toRemove = old.filter((s) => !newKeys.has(key(s)));

    // Prima aggiungo le nuove fasce: se qualcosa va storto, quelle vecchie restano intatte.
    if (toAdd.length > 0) {
      const { error } = await neon
        .from("order_slots")
        .insert(toAdd.map((s) => ({ order_id: orderId, slot_date: s.date, slot_time: s.time })));
      if (error) return { ok: false, error: "Non ho potuto salvare i nuovi orari: " + error.message };
    }
    for (const s of toRemove) {
      const { data, error } = await neon
        .from("order_slots")
        .delete()
        .eq("order_id", orderId)
        .eq("slot_date", s.date)
        .eq("slot_time", s.time)
        .select("order_id");
      if (error || !data || data.length === 0) {
        return {
          ok: false,
          error:
            "I nuovi orari sono stati aggiunti ma non ho potuto rimuovere quelli vecchi" +
            (error ? ": " + error.message : " (permessi mancanti).") +
            " Riprova o scrivi alla lavanderia.",
        };
      }
    }

    if (toAdd.length > 0 || toRemove.length > 0) {
      const list = clean.map((s) => `${formatIT(s.date)} ${s.time}`).join(" / ");
      const { error: msgErr } = await neon
        .from("order_messages")
        .insert([{ order_id: orderId, sender: "client", message: `🕒 Ho modificato data e orario di consegna: ${list}` }]);
      if (msgErr) console.error("updateOrderSlots message error:", msgErr);
      await addNotification(
        current.client_id,
        `Il cliente ha modificato data e orario richiesti per l'ordine #${orderId}: ${list}`,
        "staff"
      );
    }
    return { ok: true };
  } catch (e) {
    console.error("updateOrderSlots error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

// Il cliente chiude l'avviso di variazione: lo ricordo sull'ordine (vale su ogni dispositivo)
export async function dismissScheduleNotice(orderId, key) {
  try {
    const { data, error } = await neon
      .from("orders")
      .update({ schedule_notice_dismissed: key })
      .eq("id", orderId)
      .select("id");
    if (error) {
      console.error("dismissScheduleNotice error:", error);
      return { ok: false, error: error.message };
    }
    if (!data || data.length === 0) return { ok: false, error: "Nessuna riga aggiornata." };
    return { ok: true };
  } catch (e) {
    console.error("dismissScheduleNotice error:", e);
    return { ok: false, error: e.message || String(e) };
  }
}

export async function setOrderNote(orderId, note) {
  await neon.from("orders").update({ note }).eq("id", orderId);
}

// Annulla un "saldato" premuto per errore: l'ordine torna tra quelli da saldare
export async function undoPayment(orderId) {
  try {
    const clientId = await getOrderClientId(orderId);
    const { data, error } = await neon
      .from("orders")
      .update({ payment_status: "da_pagare" })
      .eq("id", orderId)
      .select("id");
    if (error) return { ok: false, error: "Non ho potuto salvare: " + error.message };
    if (!data || data.length === 0) {
      return { ok: false, error: "L'aggiornamento non ha avuto effetto (nessuna riga modificata)." };
    }
    if (clientId) {
      await addNotification(
        clientId,
        `Correzione: l'ordine #${orderId} risulta ancora da saldare (il saldo era stato segnato per errore).`
      );
    }
    return { ok: true };
  } catch (e) {
    console.error("undoPayment error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}

export async function confirmPayment(orderId) {
  try {
    const clientId = await getOrderClientId(orderId);
    const { data, error } = await neon
      .from("orders")
      .update({ payment_status: "saldato" })
      .eq("id", orderId)
      .select();
    if (error) return { ok: false, error: "Non ho potuto salvare: " + error.message };
    if (!data || data.length === 0) {
      return {
        ok: false,
        error:
          "L'aggiornamento non ha avuto effetto (probabile problema di permessi sul database). Nessuna riga modificata.",
      };
    }
    if (clientId) {
      await addNotification(clientId, `Il tuo ordine #${orderId} risulta saldato. Grazie!`);
    }
    return { ok: true };
  } catch (e) {
    console.error("confirmPayment error:", e);
    return { ok: false, error: "Errore: " + (e.message || String(e)) };
  }
}
