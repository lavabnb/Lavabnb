// Collegamento a Neon per Pulizie e Guida ospiti.
// Le tabelle sono create da sql/pulizie-guida-fatture.sql (prefisso pz_).
import { neon } from "../neonClient";

// Il database ha le colonne dell'aggiornamento di dicembre (strutture importate ed esclusioni)?
let schemaV2 = false;
export const hasSchemaV2 = () => schemaV2;
// Aggiornamento "forfait e kit": colonne info (appartamenti), report e guests (pulizie), tabella pz_kit_events
let schemaV3 = false;
export const hasSchemaV3 = () => schemaV3;
// Aggiornamento "pulizie gestite dall'host": pz_services.mode e pz_cleaners.owner_client_id
let schemaV4 = false;
// Aggiornamento "CRM": pz_services.sections
let schemaV5 = false;
// Addette archiviate invece che cancellate (si possono ripristinare)
let schemaArchive = false;
export const canArchive = () => schemaArchive;
const num = (v) => (v != null && v !== "" && !isNaN(Number(v)) ? Number(v) : v);
const time5 = (t) => (t ? String(t).slice(0, 5) : t);

// ---------- Da database a app ----------
const fromDb = {
  cleaners: (r) => ({ id: r.id, userId: r.user_id, name: r.name, email: /@nessuna\.lavabnb$/.test(r.email || "") ? "" : r.email, phone: r.phone || "", tipLinks: r.tip_links || [], ownerClientId: r.owner_client_id || null }),
  apartments: (r) => ({
    id: r.id, clientId: num(r.client_id), name: r.name, address: r.address, icalLinks: r.ical_links || [],
    checkoutTime: time5(r.checkout_time), cleaningFrom: time5(r.cleaning_from), cleaningTo: time5(r.cleaning_to),
    kit: r.kit, autoOrder: r.auto_order, preferredCleanerId: r.preferred_cleaner_id, price: Number(r.price),
    addressId: r.address_id, pulizieOff: !!r.pulizie_off, guidaOff: !!r.guida_off,
    info: r.info || {}, sync: r.sync && Object.keys(r.sync).length ? r.sync : null,
  }),
  cleanings: (r) => ({
    id: r.id, apartmentId: r.apartment_id, date: r.date, time: time5(r.time), source: r.source, note: r.note || "",
    cleanerId: r.cleaner_id, assignedBy: r.assigned_by, helpers: r.helpers || [], status: r.status,
    checklist: r.checklist || {}, startedAt: r.started_at, endedAt: r.ended_at, durationMin: r.duration_min,
    guests: r.guests || null, report: r.report || {}, next: r.next || {},
  }),
  reviews: (r) => ({
    id: r.id, clientId: num(r.client_id), clientName: r.client_name, cleanerId: r.cleaner_id, date: r.date, rating: r.rating,
    guests: r.guests, note: r.note, covered: r.covered, bonus: Number(r.bonus), bonusPaid: r.bonus_paid,
  }),
  hourAdjustments: (r) => ({ id: r.id, cleanerId: r.cleaner_id, date: r.date, minutes: r.minutes, note: r.note }),
  payslips: (r) => ({ id: r.id, cleanerId: r.cleaner_id, month: r.month, fileName: r.file_name, mime: r.mime }),
  notifications: (r) => ({ id: r.id, to: r.recipient, kind: r.kind, text: r.text, ref: r.ref || "", read: r.read, date: r.created_at }),
  requests: (r) => ({ id: r.id, apartmentId: r.apartment_id, type: r.type, text: r.text, status: r.status, createdAt: r.created_at }),
  kitEvents: (r) => ({ id: r.id, apartmentId: r.apartment_id, kind: r.kind, items: r.items || {}, due: r.due, status: r.status || "", by: r.by_name || "", note: r.note || "", at: r.created_at }),
};

// ---------- Da app a database ----------
const toDb = {
  // email facoltativa: nel database serve comunque un valore unico, che nell'app non si vede
  cleaners: (c) => ({ id: c.id, name: c.name, email: (c.email || "").trim().toLowerCase() || `senza-email-${c.id}@nessuna.lavabnb`, phone: c.phone || "", tip_links: c.tipLinks || [], ...(schemaV4 ? { owner_client_id: c.ownerClientId || null } : {}) }),
  apartments: (a) => ({
    id: a.id, client_id: String(a.clientId), name: a.name, address: a.address, ical_links: a.icalLinks,
    checkout_time: a.checkoutTime, cleaning_from: a.cleaningFrom, cleaning_to: a.cleaningTo, kit: a.kit,
    auto_order: a.autoOrder, preferred_cleaner_id: a.preferredCleanerId || null, price: a.price || 0,
    ...(schemaV2 ? { address_id: a.addressId || null, pulizie_off: !!a.pulizieOff, guida_off: !!a.guidaOff } : {}),
    ...(schemaV3 ? { info: a.info || {} } : {}),
  }),
  cleanings: (c) => ({
    id: c.id, apartment_id: c.apartmentId, date: c.date, time: c.time, source: c.source || "", note: c.note || "",
    cleaner_id: c.cleanerId || null, assigned_by: c.assignedBy || null, helpers: c.helpers || [], status: c.status,
    checklist: c.checklist || {}, started_at: c.startedAt || null, ended_at: c.endedAt || null, duration_min: c.durationMin ?? null,
    ...(schemaV3 ? { report: c.report || {} } : {}),
  }),
  reviews: (r) => ({
    id: r.id, client_id: String(r.clientId), client_name: r.clientName || "", cleaner_id: r.cleanerId, date: r.date, rating: r.rating,
    guests: r.guests || "", note: r.note || "", covered: r.covered || 0, bonus: r.bonus || 0, bonus_paid: !!r.bonusPaid,
  }),
  hourAdjustments: (h) => ({ id: h.id, cleaner_id: h.cleanerId, date: h.date, minutes: h.minutes, note: h.note || "" }),
  notifications: (n) => ({ id: n.id, recipient: n.to, kind: n.kind, text: n.text, read: !!n.read, ...(schemaV3 ? { ref: n.ref || "" } : {}) }),
  requests: (r) => ({ id: r.id, apartment_id: r.apartmentId, type: r.type, text: r.text, status: r.status }),
  kitEvents: (k) => ({ id: k.id, apartment_id: k.apartmentId, kind: k.kind, items: k.items || {}, due: k.due || null, status: k.status || "", by_name: k.by || "", note: k.note || "", created_at: k.at }),
};
export const TABLES = {
  cleaners: "pz_cleaners", apartments: "pz_apartments", cleanings: "pz_cleanings", reviews: "pz_reviews",
  hourAdjustments: "pz_hour_adjustments", notifications: "pz_notifications", requests: "pz_requests",
  kitEvents: "pz_kit_events",
};

// ---------- Lettura di tutto quello che l'utente può vedere ----------
export async function loadAll() {
  const sel = (t, cols = "*") => neon.from(t).select(cols);
  const [who, settings, services, cleaners, apartments, cleanings, reviews, hours, payslips, notifs, guides, requests] = await Promise.all([
    neon.rpc("pz_whoami"),
    sel("pz_settings"),
    sel("pz_services"),
    sel("pz_cleaners"),
    sel("pz_apartments"),
    sel("pz_cleanings"),
    sel("pz_reviews"),
    sel("pz_hour_adjustments"),
    sel("pz_payslips", "id, cleaner_id, month, file_name, mime"),
    neon.from("pz_notifications").select("*").order("created_at", { ascending: false }).limit(300),
    sel("pz_guides"),
    neon.from("pz_requests").select("*").order("created_at", { ascending: false }),
  ]);
  const [probe, probe3a, probe3b, kits] = await Promise.all([
    neon.from("pz_apartments").select("address_id").limit(1),
    neon.from("pz_apartments").select("info").limit(1),
    neon.from("pz_cleanings").select("report, guests").limit(1).then((r) => (r.error ? r : neon.from("pz_services").select("kit").limit(1))).then((r) => (r.error ? r : neon.from("pz_notifications").select("ref").limit(1))),
    neon.from("pz_kit_events").select("*").order("created_at"),
  ]);
  schemaV2 = !probe.error;
  schemaV3 = !probe3a.error && !probe3b.error && !kits.error;
  const [p4a, p4b] = await Promise.all([neon.from("pz_services").select("mode").limit(1), neon.from("pz_cleaners").select("owner_client_id").limit(1)]);
  schemaV4 = !p4a.error && !p4b.error;
  schemaV5 = !(await neon.from("pz_services").select("sections").limit(1)).error;
  schemaArchive = !(await neon.from("pz_cleaners").select("archived_at").limit(1)).error;
  const firstError = [who, settings, services, cleaners, apartments, cleanings].find((r) => r.error);
  if (firstError) {
    const msg = firstError.error.message || "";
    const missing = /does not exist|not found|schema cache/i.test(msg);
    return { ok: false, setupNeeded: missing, error: msg };
  }
  // Addette archiviate: fuori dall'app, con le loro valutazioni, ore extra e buste paga (restano nel database)
  const allCleaners = cleaners.data || [];
  const archived = allCleaners.filter((r) => r.archived_at);
  const archivedIds = new Set(archived.map((r) => r.id));
  const active = (rows) => (rows || []).filter((r) => !archivedIds.has(r.cleaner_id));
  const svc = {};
  (services.data || []).forEach((r) => { svc[r.client_id] = { pulizie: r.pulizie, guida: r.guida, kit: r.kit && Object.keys(r.kit).length ? r.kit : null, mode: r.mode || "lavanderia", sections: r.sections && Object.keys(r.sections).length ? r.sections : null }; });
  const gd = {};
  (guides.data || []).forEach((r) => { gd[r.apartment_id] = r.data || {}; });
  return {
    ok: true,
    schemaV2,
    schemaV3,
    schemaV4,
    who: who.data || { role: null },
    data: {
      settings: (settings.data && settings.data[0] && settings.data[0].data) || {},
      services: svc,
      cleaners: allCleaners.filter((r) => !r.archived_at).map(fromDb.cleaners),
      archivedCleaners: archived.map((r) => ({ ...fromDb.cleaners(r), archivedAt: r.archived_at })),
      apartments: (apartments.data || []).map(fromDb.apartments),
      cleanings: (cleanings.data || []).map(fromDb.cleanings),
      reviews: active(reviews.data).map(fromDb.reviews),
      hourAdjustments: active(hours.data).map(fromDb.hourAdjustments),
      payslips: active(payslips.data).map(fromDb.payslips),
      notifications: (notifs.data || []).map(fromDb.notifications),
      guides: gd,
      requests: (requests.data || []).map(fromDb.requests),
      kitEvents: schemaV3 ? (kits.data || []).map(fromDb.kitEvents) : [],
    },
  };
}

// ---------- Scritture ----------
// Righe nuove: insert. Righe esistenti: update (i permessi dell'addetta consentono solo le modifiche)
// Colonne nuove non ancora viste dalla Data API di Neon ("schema cache"): si riprova senza
const staleCache = (e) => e && /schema cache/i.test(e.message || "");
async function retryOld(collection, fn) {
  let res = await fn();
  if (staleCache(res.error) && (collection === "apartments" || collection === "cleanings") && (schemaV2 || schemaV3)) {
    schemaV3 = false;
    if (collection === "apartments") schemaV2 = false;
    res = await fn();
  }
  return res;
}
export async function insertRow(collection, row) {
  const { error } = await retryOld(collection, () => neon.from(TABLES[collection]).insert([toDb[collection](row)]));
  // Riga già creata da un altro dispositivo (es. appartamento importato due volte): va bene così
  if (error && (error.code === "23505" || /duplicate key/i.test(error.message || ""))) return null;
  return error;
}
export async function updateRow(collection, row) {
  const { error } = await retryOld(collection, () => {
    const { id, ...fields } = toDb[collection](row);
    return neon.from(TABLES[collection]).update(fields).eq("id", id);
  });
  return error;
}
export async function upsertRows(collection, rows) {
  const { error } = await neon.from(TABLES[collection]).upsert(rows.map(toDb[collection]), { onConflict: "id" });
  return error;
}
export async function deleteRows(collection, ids) {
  const { error } = await neon.from(TABLES[collection]).delete().in("id", ids);
  return error;
}
export async function saveService(clientId, v) {
  const { error } = await neon.from("pz_services").upsert([{ client_id: String(clientId), pulizie: !!v.pulizie, guida: !!v.guida, ...(schemaV3 ? { kit: v.kit || {} } : {}), ...(schemaV4 ? { mode: v.mode || "lavanderia" } : {}), ...(schemaV5 ? { sections: v.sections || {} } : {}) }], { onConflict: "client_id" });
  return error;
}
export async function saveSettings(settings) {
  const { error } = await neon.from("pz_settings").update({ data: settings }).eq("id", 1);
  return error;
}
export async function saveGuide(apartmentId, data) {
  const { error } = await neon.from("pz_guides").upsert([{ apartment_id: apartmentId, data, updated_at: new Date().toISOString() }], { onConflict: "apartment_id" });
  return error;
}
export async function insertPayslip(row) {
  const { error } = await neon.from("pz_payslips").upsert([{
    id: row.id, cleaner_id: row.cleanerId, month: row.month, file_name: row.fileName, mime: row.mime, file_data: row.fileData,
  }], { onConflict: "cleaner_id,month" });
  return error;
}
export async function payslipFile(id) {
  const { data, error } = await neon.from("pz_payslips").select("file_data, mime").eq("id", id).single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data.file_data, mime: data.mime };
}
export async function claimCleaner() {
  const { data, error } = await neon.rpc("pz_claim_cleaner");
  if (error) return { ok: false, error: error.message };
  return data || { ok: false };
}

// ---------- Funzioni su Vercel (cartella /api) ----------
export async function callApi(path, body) {
  try {
    const res = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json.error || `Errore ${res.status}` };
    return { ok: true, ...json };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

// Archivia o ripristina un'addetta (archived_at)
export async function setCleanerArchived(id, archived) {
  const { error } = await neon.from("pz_cleaners").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
  return error || null;
}
