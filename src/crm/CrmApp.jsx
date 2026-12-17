// =====================================================================
// LavaBNB CRM — versione per computer, solo per la lavanderia.
// Usa gli stessi dati e le stesse funzioni dell'app: ogni modifica fatta qui vale subito
// su tutti gli account e i dispositivi collegati (host, addette, guide ospiti, app della lavanderia).
// Ogni modifica finisce nel registro (pz_audit) con il valore di prima, per poterla annullare.
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import * as P from "../pulizie/pulizieStore";
import InvoiceBuilder, { InvoiceHistory } from "../fatture/InvoiceBuilder";
import * as F from "../fatture/fattureStore";
import { printInvoice } from "../fatture/invoicePdf";
import { DeliveryRoute } from "../route/DeliveryRoute";
import { KitEditor, ApartmentSettings, GuidaHostScreen, AssignModeCard } from "../pulizie/PulizieScreens";
import { useAudit, loadAudit, logChange, markAudit } from "./audit";

const iso = (d = 0) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toLocaleDateString("sv-SE"); };
const dm = (s) => (s ? `${String(s).slice(8, 10)}/${String(s).slice(5, 7)}` : "—");
const euro = (n) => (Number(n) || 0).toLocaleString("it-IT", { style: "currency", currency: "EUR" });
const STATUS = { nuovo: ["Nuovo", "bg-blue-50 text-blue-700"], pronto: ["Pronto", "bg-purple-50 text-purple-700"], programmato: ["Programmato", "bg-amber-50 text-amber-800"], consegnato: ["Consegnato", "bg-emerald-50 text-emerald-700"] };
const PST = { assegnata: ["Assegnata", "bg-blue-50 text-blue-700"], da_assegnare: ["Da assegnare", "bg-rose-50 text-rose-700"], da_confermare: ["Data bloccata", "bg-amber-50 text-amber-800"], fatta: ["Fatta", "bg-emerald-50 text-emerald-700"], annullata: ["Annullata", "bg-gray-100 text-gray-500"] };
const SECTIONS = [["biancheria", "Biancheria (ordini)"], ["riepilogo", "Riepilogo spese"], ["pulizie", "Pulizie"], ["guida", "Guida ospiti"]];
const Pill = ({ c, children }) => <span className={`inline-block text-[11px] font-semibold rounded-full px-2 py-0.5 whitespace-nowrap ${c || "bg-gray-100 text-gray-600"}`}>{children}</span>;
const Btn = ({ pri, className = "", ...p }) => <button {...p} className={`rounded-lg px-3 py-1.5 text-sm font-semibold border ${pri ? "bg-gray-900 text-white border-gray-900 hover:bg-gray-700" : "bg-white border-gray-300 text-gray-800 hover:bg-gray-50"} disabled:opacity-40 ${className}`} />;
const Sw = ({ on, onClick, label }) => <button onClick={onClick} aria-label={label} className={`relative w-9 h-5 rounded-full shrink-0 ${on ? "bg-emerald-600" : "bg-gray-300"}`}><span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5"}`} /></button>;
const Th = ({ children, onClick, w }) => <th onClick={onClick} style={w ? { width: w } : undefined} className="text-left font-medium text-gray-500 text-xs px-3 py-2 bg-gray-50 border-b border-gray-200 whitespace-nowrap select-none cursor-pointer">{children}</th>;
const Td = ({ children, className = "", ...p }) => <td {...p} className={`px-3 py-2 border-b border-gray-100 align-middle ${className}`}>{children}</td>;
const Table = ({ children }) => <div className="bg-white border border-gray-200 rounded-xl overflow-hidden"><table className="w-full text-sm border-collapse">{children}</table></div>;
const Card = ({ title, right, children, className = "" }) => (
  <div className={`bg-white border border-gray-200 rounded-xl p-4 ${className}`}>
    {title && <div className="flex items-center justify-between mb-2"><div className="font-bold text-gray-900 text-sm">{title}</div>{right}</div>}
    {children}
  </div>
);
const Field = ({ label, children }) => <label className="grid grid-cols-[130px_1fr] items-center gap-3 mb-2 text-sm"><span className="text-gray-500 text-xs">{label}</span>{children}</label>;
const inp = "border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm w-full bg-white";

export default function CrmApp({ data, actions, renderAs, onExit, userEmail }) {
  const s = P.usePulizie();
  const audit = useAudit();
  const [view, setView] = useState("panoramica");
  const [sel, setSel] = useState(null); // {k, id, tab}
  const [q, setQ] = useState("");
  const [toast, setToast] = useState("");
  const [as, setAs] = useState(null);
  const [invoiceFor, setInvoiceFor] = useState(null);
  const [modal, setModal] = useState(null); // {k:"client"|"cleaner"|"order", ...}
  const [wide, setWide] = useState(typeof window === "undefined" || window.innerWidth >= 1024);
  const [force, setForce] = useState(false);
  useEffect(() => { loadAudit(); F.loadInvoices(); }, []);
  useEffect(() => { const f = () => setWide(window.innerWidth >= 1024); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  useEffect(() => {
    const k = (e) => {
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) { e.preventDefault(); document.getElementById("crm-q")?.focus(); }
      if (e.key === "Escape") setSel(null);
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, []);
  const say = (t) => { setToast(t); clearTimeout(say.t); say.t = setTimeout(() => setToast(""), 2800); };
  const who = userEmail || "Lavanderia";
  // Ogni modifica del CRM: si applica e si registra (con il valore di prima)
  const openAt = (v, sl) => { setView(v); setSel(sl); };
  const record = (entry) => { logChange({ who, ...entry }); say(`${entry.label} · vale subito su tutte le app`); };

  const clients = data.clients || [];
  const orders = data.orders || [];
  const C = (id) => clients.find((c) => String(c.id) === String(id));
  const A = (id) => s.apartments.find((a) => a.id === id);
  const W = (id) => s.cleaners.find((c) => c.id === id);
  const clientOfApt = (a) => C(a?.clientId);
  const sectionsOf = (cid) => ({ biancheria: true, riepilogo: true, pulizie: true, guida: true, ...((s.services[cid] || {}).sections || {}) });

  // ---------- Annullare una modifica dal registro ----------
  const undoOps = {
    "client.profile": (r) => actions.completeProfile(r.entityId, r.before),
    "client.price": (r) => (r.before.price == null ? actions.removeClientItem(r.entityId, r.before.itemId) : actions.setClientPrice(r.entityId, r.before.itemId, r.before.price)),
    service: (r) => P.setService(r.entityId, r.before.key, r.before.value),
    apt: (r) => P.updateApartment(r.entityId, r.before),
    "cleaning.assign": (r) => P.assignCleaner(r.entityId, r.before.cleanerId || ""),
    "order.paid": (r) => actions.undoPayment(Number(r.entityId)),
    "order.schedule": (r) => (r.before.date ? actions.scheduleOrder(Number(r.entityId), r.before.date, r.before.time) : actions.unscheduleOrder(Number(r.entityId))),
    "address.update": (r) => actions.updateAddress(r.entityId, r.before),
    "cleaner.delete": (r) => (r.before && r.before.archived ? P.restoreCleaner(r.entityId, r.before) : { ok: false, error: "Questa addetta è stata cancellata del tutto (prima dell'aggiornamento): non si può ripristinare" }),
  };
  const undo = async (r) => {
    const res = await undoOps[r.op](r);
    if (res && res.ok === false) return say(res.error || "Non sono riuscito ad annullare");
    await markAudit(r.id, { undone: true, seen: true });
    say(r.op === "cleaner.delete" ? `Addetta ripristinata${res && res.reassigned ? `: ${res.reassigned} pulizie tornate a lei` : ""}` : "Modifica annullata");
  };

  // ---------- Azioni ----------
  const setProfile = (c, f, v) => {
    const before = { businessName: c.name, phone: c.account.phone, deliveryAddress: c.account.deliveryAddress, billingName: c.account.billingName, billingVat: c.account.billingVat, billingAddress: c.account.billingAddress, clientType: c.clientType };
    const after = { ...before, [f]: v };
    actions.completeProfile(c.id, after);
    record({ entity: "cliente", entityId: c.id, label: `${c.name}: ${PROFILE_LABELS[f]} → ${v || "vuoto"}`, op: "client.profile", before, after });
  };
  const setPrice = (c, it, v) => {
    const old = c.pricing[it.id];
    if (v === "") actions.removeClientItem(c.id, it.id); else actions.setClientPrice(c.id, it.id, Number(v));
    record({ entity: "cliente", entityId: c.id, label: `${c.name}: listino ${it.name} → ${v === "" ? "tolto" : euro(v)}`, op: "client.price", before: { itemId: it.id, price: old ?? null } });
  };
  const setSvc = (c, key, value, label) => {
    const before = { key, value: (s.services[c.id] || {})[key] ?? null };
    P.setService(c.id, key, value);
    record({ entity: "cliente", entityId: c.id, label: `${c.name}: ${label}`, op: "service", before });
  };
  const setAptField = (a, fields, label) => {
    const before = Object.fromEntries(Object.keys(fields).map((k) => [k, a[k]]));
    P.updateApartment(a.id, fields);
    record({ entity: "appartamento", entityId: a.id, label: `${a.name}: ${label}`, op: "apt", before });
  };
  const assign = (c, wid) => {
    const a = A(c.apartmentId);
    P.assignCleaner(c.id, wid);
    record({ entity: "pulizia", entityId: c.id, label: `${a?.name} ${dm(c.date)}: assegnata a ${wid ? W(wid)?.name : "nessuno"}`, op: "cleaning.assign", before: { cleanerId: c.cleanerId } });
  };
  const deliver = async (ids) => {
    for (const id of ids) await actions.markDelivered(id);
    record({ entity: "ordine", entityId: ids.join(","), label: `${ids.length === 1 ? `Ordine #${ids[0]}` : `${ids.length} ordini`} consegnat${ids.length === 1 ? "o" : "i"}`, op: "order.delivered" });
  };
  const pay = async (ids) => {
    for (const id of ids) { await actions.confirmPayment(id); logChange({ who, entity: "ordine", entityId: id, label: `Ordine #${id} pagato`, op: "order.paid" }); }
    say(`${ids.length} pagament${ids.length === 1 ? "o" : "i"} registrat${ids.length === 1 ? "o" : "i"}`);
  };
  const schedule = (o, date, time) => {
    if (!date) return;
    actions.scheduleOrder(o.id, date, time || o.deliveryTime || "10:00");
    record({ entity: "ordine", entityId: o.id, label: `Ordine #${o.id}: consegna ${dm(date)} ${time || ""}`, op: "order.schedule", before: { date: o.deliveryDate, time: o.deliveryTime } });
  };

  // ---------- Dati calcolati ----------
  const today = iso(0);
  const ordersToday = orders.filter((o) => o.deliveryDate === today && ["programmato", "consegnato"].includes(o.status));
  const cleaningsToday = s.cleanings.filter((c) => c.date === today && c.status !== "annullata");
  const unpaid = orders.filter((o) => o.status === "consegnato" && o.paymentStatus === "da_pagare");
  const dueOf = (cid) => unpaid.filter((o) => String(o.clientId) === String(cid)).reduce((t, o) => t + o.total, 0);
  const monthIn = orders.filter((o) => o.status === "consegnato" && String(o.deliveryDate || "").slice(0, 7) === today.slice(0, 7)).reduce((t, o) => t + o.total, 0);
  const serviceApts = s.apartments.filter((a) => s.services[a.clientId]?.pulizie && !a.pulizieOff && C(a.clientId));

  // Richieste e segnalazioni: avvisi per la lavanderia + richieste degli ospiti + modifiche fatte dagli host
  const inbox = useMemo(() => {
    // Avvisi vecchi senza collegamento: si ritrova la pulizia da "Pulizia da assegnare: App. X, 18/12"
    const refOf = (x) => {
      if (x.ref) return x.ref;
      if (x.kind !== "assegnare") return "";
      const m = /assegnare:\s*(.+?)(?:,\s*(\d{2})\/(\d{2}))?$/.exec(x.text || "");
      const apt = m && s.apartments.find((a) => a.name === m[1].trim());
      if (!apt) return "";
      const list = s.cleanings.filter((c) => c.apartmentId === apt.id && (!m[2] || c.date.slice(5) === `${m[3]}-${m[2]}`)).sort((a, b) => (a.status === "da_assegnare" ? -1 : 1) - (b.status === "da_assegnare" ? -1 : 1) || a.date.localeCompare(b.date));
      return list[0] ? `cleaning:${list[0].id}` : `apt:${apt.id}`;
    };
    const solved = (x, ref) => {
      if (x.kind !== "assegnare") return false;
      const c = ref.startsWith("cleaning:") && s.cleanings.find((k) => k.id === ref.slice(9));
      return !!(c && c.status !== "da_assegnare");
    };
    const n = s.notifications.filter((x) => x.to === "admin" && !x.read && ["conferma", "prenotazione", "info", "fatta", "kit", "assegnare", "calendario", "sollecito"].includes(x.kind))
      .map((x) => ({ ...x, ref: refOf(x) })).filter((x) => !solved(x, x.ref))
      .map((x) => ({ id: `n:${x.id}`, kind: x.kind, type: { conferma: "Data bloccata", prenotazione: "Prenotazione", info: "Domanda", fatta: "Segnalazione", kit: "Kit", assegnare: "Da assegnare", calendario: "Calendario", sollecito: "Pagamento" }[x.kind], text: x.text, at: x.date, ref: x.ref, nid: x.id }));
    const g = s.requests.filter((r) => r.status === "nuova").map((r) => ({ id: `g:${r.id}`, kind: "ospite", type: "Richiesta ospite", text: `${A(r.apartmentId)?.name || ""}: ${r.text}`, at: r.createdAt, rid: r.id, ref: `apt:${r.apartmentId}` }));
    const h = audit.list.filter((r) => r.role === "host" && !r.seen).map((r) => ({ id: `h:${r.id}`, kind: "host", type: "Modifica dell'host", text: `${r.who}: ${r.label}`, at: r.at, audit: r }));
    return [...n, ...g, ...h].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }, [s.notifications, s.requests, audit.list, s.apartments]);

  // Errori e sistema: tutto quello che non funziona o manca, con il pulsante per sistemarlo
  const problems = useMemo(() => {
    const out = [];
    if (s.saveError) out.push({ lv: "err", area: "Salvataggi", text: s.saveError, fix: ["Ho capito", () => P.clearSaveError()] });
    if (s.needsSqlUpdate || s.needsSqlV3 || s.needsSqlV4) out.push({ lv: "warn", area: "Database", text: "Alcune funzioni aspettano l'aggiornamento: riesegui su Neon il file sql/pulizie-guida-fatture.sql e premi Refresh schema cache." });
    serviceApts.forEach((a) => {
      const sync = a.sync || {};
      if (!a.icalLinks.length) out.push({ lv: "warn", area: "Calendari", text: `${a.name}: nessun calendario collegato, le pulizie non si creano da sole`, fix: ["Apri appartamento", () => openAt("pulizie", { k: "apt", id: a.id })] });
      else if (sync.ok === false) out.push({ lv: "err", area: "Calendari", text: `${a.name}: ${sync.error || "calendario non letto"}${sync.at ? ` (${new Date(sync.at).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })})` : ""}`, fix: ["Riprova ora", async () => { say("Leggo il calendario…"); const r = await P.syncIcal(a.id); say(r && r.ok ? `${a.name}: calendario letto` : `${a.name}: ancora non letto`); }] });
      else if (sync.at && Date.now() - Date.parse(sync.at) > 3 * 3600e3) out.push({ lv: "warn", area: "Calendari", text: `${a.name}: ultimo aggiornamento ${new Date(sync.at).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}. L'aggiornamento automatico è fermo?`, fix: ["Riprova ora", () => P.syncIcal(a.id)] });
      if (!P.bedsOf(a)) out.push({ lv: "warn", area: "Dati mancanti", text: `${a.name}: letti non inseriti`, fix: ["Apri appartamento", () => openAt("pulizie", { k: "apt", id: a.id })] });
      if (P.modeOf(s, a.clientId) !== "host" && P.flatMin(a) == null) out.push({ lv: "warn", area: "Dati mancanti", text: `${a.name}: ore a forfait non impostate`, fix: ["Apri appartamento", () => openAt("pulizie", { k: "apt", id: a.id })] });
      if (!P.mapsHref(a)) out.push({ lv: "warn", area: "Dati mancanti", text: `${a.name}: nessuna posizione né indirizzo`, fix: ["Apri appartamento", () => openAt("pulizie", { k: "apt", id: a.id })] });
    });
    s.cleanings.filter((c) => c.status === "da_assegnare" && c.date <= iso(2) && c.date >= today && P.modeOf(s, A(c.apartmentId)?.clientId) !== "host")
      .forEach((c) => out.push({ lv: "err", area: "Pulizie", text: `${A(c.apartmentId)?.name} ${dm(c.date)}: nessuna addetta assegnata`, fix: ["Apri pulizia", () => openAt("pulizie", { k: "cleaning", id: c.id })] }));
    orders.filter((o) => o.status === "nuovo" && o.preferredSlots?.[0]?.date && o.preferredSlots[0].date <= iso(2)).forEach((o) => out.push({ lv: "err", area: "Ordini", text: `Ordine #${o.id} (${C(o.clientId)?.name}): consegna richiesta per il ${dm(o.preferredSlots[0].date)} e non ancora programmata`, fix: ["Apri ordine", () => openAt("ordini", { k: "order", id: o.id })] }));
    if (!audit.available) out.push({ lv: "warn", area: "Registro", text: "Il registro modifiche non si salva: riesegui il file SQL aggiornato." });
    return out;
  }, [s, orders, audit.available]);

  if (!wide && !force) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center bg-gray-50">
        <img src="/logo.png" alt="LavaBNB" className="h-10 mb-4" />
        <div className="font-bold text-gray-900 mb-1">Il CRM è pensato per il computer</div>
        <p className="text-sm text-gray-500 mb-4 max-w-xs">Aprilo da un computer per vedere tutto in una schermata. Dal telefono usa l'app di sempre.</p>
        <div className="flex gap-2"><Btn pri onClick={onExit}>Apri l'app</Btn><Btn onClick={() => setForce(true)}>Apri comunque</Btn></div>
      </div>
    );
  }

  // ---------- Ricerca universale ----------
  const ql = q.trim().toLowerCase();
  const results = ql ? [
    ...clients.filter((c) => `${c.name} ${c.account?.email} ${c.account?.phone}`.toLowerCase().includes(ql)).map((c) => ["Cliente", c.name, () => setSel({ k: "client", id: c.id })]),
    ...s.apartments.filter((a) => `${a.name} ${a.address}`.toLowerCase().includes(ql)).map((a) => ["Appartamento", `${a.name} · ${a.address}`, () => setSel({ k: "apt", id: a.id })]),
    ...orders.filter((o) => `#${o.id} ${C(o.clientId)?.name || ""}`.toLowerCase().includes(ql)).slice(0, 6).map((o) => ["Ordine", `#${o.id} · ${C(o.clientId)?.name || ""}`, () => setSel({ k: "order", id: o.id })]),
    ...s.cleaners.filter((w) => `${w.name} ${w.email}`.toLowerCase().includes(ql)).map((w) => ["Addetta", w.name, () => setSel({ k: "cleaner", id: w.id })]),
  ].slice(0, 12) : [];

  const fsT = F.useFatture();
  const tr = data.trash || {};
  const trashCount = (tr.clients || []).length + (tr.addresses || []).length + (tr.orders || []).length + (s.archivedCleaners || []).length + (fsT.deleted || []).length;
  const NAV = [
    ["Operativo"], ["panoramica", "Panoramica"], ["richieste", "Richieste e segnalazioni", inbox.length, "amber"], ["errori", "Errori e sistema", problems.filter((p) => p.lv === "err").length, "red"],
    ["Gestione"], ["clienti", "Clienti", clients.length], ["listino", "Listino prezzi"], ["ordini", "Ordini", orders.filter((o) => o.status !== "consegnato").length], ["pulizie", "Pulizie", s.cleanings.filter((c) => c.status === "da_assegnare").length, "red"], ["addette", "Addette", s.cleaners.length], ["kit", "Kit e scorte"], ["fatture", "Fatture e incassi"],
    ["Controllo"], ["interfacce", "Interfacce (vedi come)"], ["registro", "Registro modifiche", audit.list.length], ["cestino", "Cestino (7 giorni)", trashCount],
  ];
  const go = (v) => { setView(v); setSel(null); };
  // Porta al "posto" giusto per sistemare: sezione + scheda aperta
  const goTo = (x) => {
    if (x.audit) {
      const c = clients.find((cl) => cl.name === x.audit.who) || C(x.audit.entityId);
      setView("clienti");
      if (c) setSel({ k: "client", id: c.id, tab: x.audit.entity === "struttura" ? "strutture" : "profilo" });
      return;
    }
    const [k, id] = String(x.ref || "").split(":");
    if (k === "cleaning") { setView("pulizie"); setSel({ k: "cleaning", id }); }
    else if (k === "apt") { setView(x.kind === "kit" ? "kit" : "pulizie"); setSel({ k: "apt", id }); }
    else if (k === "order") { setView("ordini"); setSel({ k: "order", id: Number(id) }); }
    else if (k === "client") { setView("clienti"); setSel({ k: "client", id }); }
    else if (k === "invoice") { setView("fatture"); setSel(null); }
  };
  const viewAs = (kind, id) => { setAs({ kind, id }); setView("interfacce"); setSel(null); };
  const pageProps = { who, goTo, setModal, s, data, clients, orders, C, A, W, setSel, sel, go, viewAs, record, say, today, ordersToday, cleaningsToday, unpaid, dueOf, monthIn, serviceApts, inbox, problems, deliver, pay, assign, setSvc, sectionsOf, audit, undo, undoOps, setInvoiceFor, actions, as, setAs, renderAs };

  return (
    <div className="min-h-screen bg-[#f6f6f4] text-gray-900 grid grid-cols-[220px_1fr]">
      <aside className="bg-white border-r border-gray-200 px-3 py-4 sticky top-0 h-screen overflow-y-auto">
        <div className="flex items-center gap-2 px-2 mb-4"><img src="/logo.png" alt="LavaBNB" className="h-7" /><span className="text-[11px] text-gray-400 font-semibold">CRM</span></div>
        {NAV.map((n, i) => n.length === 1 ? (
          <div key={i} className="text-[11px] uppercase tracking-wide text-gray-400 px-2 pt-4 pb-1">{n[0]}</div>
        ) : (
          <button key={n[0]} onClick={() => go(n[0])} className={`w-full flex items-center justify-between text-left px-2.5 py-1.5 rounded-lg text-sm mb-0.5 ${view === n[0] ? "bg-gray-100 font-semibold text-gray-900" : "text-gray-600 hover:bg-gray-50"}`}>
            <span>{n[1]}</span>
            {n[2] ? <span className={`text-[11px] rounded-full px-2 ${n[3] === "red" ? "bg-rose-50 text-rose-700" : n[3] === "amber" ? "bg-amber-50 text-amber-800" : "bg-gray-100 text-gray-500"}`}>{n[2]}</span> : null}
          </button>
        ))}
        <div className="border-t border-gray-100 mt-4 pt-3 px-2 text-[11px] text-gray-400">{who}<br /><button onClick={onExit} className="text-gray-600 font-semibold mt-1">Apri l'app del telefono</button></div>
      </aside>
      <div className="min-w-0 flex flex-col">
        <div className="bg-white border-b border-gray-200 px-5 py-2.5 flex items-center gap-3 sticky top-0 z-20">
          <div className="relative flex-1 max-w-xl">
            <input id="crm-q" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => setTimeout(() => setQ(""), 200)} placeholder="Cerca cliente, ordine, appartamento, addetta…  ( / )" className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm" />
            {ql && (
              <div className="absolute top-10 left-0 right-0 bg-white border border-gray-200 rounded-xl shadow-lg max-h-80 overflow-auto z-30">
                {results.length ? results.map((r, i) => (
                  <button key={i} onMouseDown={() => { r[2](); setQ(""); }} className="w-full flex justify-between px-3 py-2 text-sm hover:bg-gray-50 text-left"><span>{r[1]}</span><span className="text-[11px] text-gray-400">{r[0]}</span></button>
                )) : <div className="px-3 py-2 text-sm text-gray-500">Nessun risultato</div>}
              </div>
            )}
          </div>
          <span className="text-[11px] text-gray-400">Le modifiche valgono subito su tutte le app</span>
        </div>
        <div className="grid grid-cols-[1fr_auto] flex-1">
          <main className="p-5 min-w-0">{(PAGES[view] || (() => null))(pageProps)}</main>
          {sel && <SidePanel {...pageProps} setProfile={setProfile} setPrice={setPrice} setAptField={setAptField} schedule={schedule} />}
        </div>
      </div>
      {invoiceFor && (
        <div className="fixed inset-0 bg-black/40 z-40 flex justify-center items-start overflow-auto py-6" onClick={() => setInvoiceFor(null)}>
          <div className="bg-white w-full max-w-md rounded-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <InvoiceBuilder client={C(invoiceFor)} orders={orders} onBack={() => setInvoiceFor(null)} />
          </div>
        </div>
      )}
      {modal && <Modal {...pageProps} modal={modal} setModal={setModal} record={record} say={say} openAt={openAt} />}
      {toast && <div className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-sm rounded-xl px-4 py-2 z-50">{toast}</div>}
    </div>
  );
}
// Messaggio di invito: la persona attiva l'account con la sua email e sceglie la password
const appUrl = () => (typeof window !== "undefined" && /^https?:/.test(window.location.origin) ? window.location.origin : "https://lavabnb.vercel.app");
const inviteText = (name, email) => `Ciao ${name}, ti ho preparato l'accesso a LavaBNB. Apri ${appUrl()}, premi "Ti ha invitato la lavanderia? Attiva il tuo account", usa l'email ${email} e scegli la tua password.`;
function InviteBox({ name, email, phone, say }) {
  const txt = inviteText(name, email);
  const wa = `https://wa.me/${String(phone || "").replace(/[^0-9]/g, "")}?text=${encodeURIComponent(txt)}`;
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 mb-3">
      <b>Invito in attesa.</b> Puoi già lavorare su questa scheda. Quando la persona attiva l'account con <b>{email}</b> e sceglie la sua password, trova tutto pronto.
      <div className="flex gap-2 mt-2">
        <Btn onClick={() => { try { navigator.clipboard.writeText(txt); say("Messaggio copiato"); } catch (e) { say("Copia non riuscita"); } }}>Copia messaggio</Btn>
        <a href={wa} target="_blank" rel="noreferrer" className="rounded-lg px-3 py-1.5 text-sm font-semibold border border-gray-300 bg-white text-gray-800">Invia su WhatsApp</a>
      </div>
    </div>
  );
}

const PROFILE_LABELS = { businessName: "nome", phone: "telefono", deliveryAddress: "indirizzo di consegna", billingName: "intestazione fattura", billingVat: "partita IVA", billingAddress: "indirizzo di fatturazione" };

// =====================================================================
// Pagine
// =====================================================================
const H = ({ t, sub }) => <div className="mb-4"><h1 className="text-xl font-bold">{t}</h1>{sub && <p className="text-sm text-gray-500">{sub}</p>}</div>;
const Chips = ({ items, value, onChange }) => (
  <div className="flex gap-1.5 flex-wrap mb-3">{items.map(([k, l]) => <button key={k} onClick={() => onChange(k)} className={`rounded-full px-3 py-1 text-xs font-semibold border ${value === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-300 text-gray-700"}`}>{l}</button>)}</div>
);
function useSort(initial) {
  const [sort, setSort] = useState(initial);
  const th = (col, label, w) => <Th w={w} onClick={() => setSort(sort.col === col ? { col, dir: -sort.dir } : { col, dir: 1 })}>{label}{sort.col === col ? (sort.dir > 0 ? " ↑" : " ↓") : ""}</Th>;
  const apply = (rows, cols) => (cols[sort.col] ? [...rows].sort((a, b) => { const x = cols[sort.col](a), y = cols[sort.col](b); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir; }) : rows);
  return { th, apply };
}

const PAGES = {
  panoramica: (p) => {
    const { s, C, A, W, ordersToday, cleaningsToday, unpaid, monthIn, inbox, problems, go, goTo, deliver, clients, dueOf, serviceApts, setSel } = p;
    const lowKits = serviceApts.map((a) => ({ a, st: P.kitStatus(s, a) })).filter((x) => x.st.ready && x.st.kits != null && x.st.kits <= 1.5);
    return (
      <>
        <H t="Panoramica" sub={new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })} />
        <div className="grid grid-cols-5 gap-3 mb-4">
          {[["Consegne oggi", ordersToday.length, "ordini"], ["Pulizie oggi", cleaningsToday.length, "pulizie"], ["Da incassare", euro(unpaid.reduce((t, o) => t + o.total, 0)), "fatture"], ["Incassato nel mese", euro(monthIn), "fatture"], ["Da sistemare", inbox.length + problems.filter((x) => x.lv === "err").length, "richieste"]].map(([l, v, to]) => (
            <button key={l} onClick={() => go(to)} className="bg-white border border-gray-200 rounded-xl p-3 text-left hover:border-gray-400"><div className="text-xs text-gray-500">{l}</div><div className="text-xl font-bold">{v}</div></button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-3 mb-4">
          <Card title="Consegne di oggi" right={<span className="flex gap-3">{ordersToday.filter((o) => o.status !== "consegnato").length > 1 && <button className="text-xs text-blue-700 font-semibold" onClick={() => p.setModal({ k: "route" })}>Giro ottimizzato</button>}<button className="text-xs text-blue-700 font-semibold" onClick={() => go("ordini")}>Tutte</button></span>}>
            {ordersToday.length ? ordersToday.map((o) => (
              <div key={o.id} className="flex justify-between items-center gap-2 py-1.5 border-t border-gray-100 first:border-0 text-sm">
                <button className="text-left" onClick={() => setSel({ k: "order", id: o.id })}><b>{o.deliveryTime || "—"}</b> {o.addressLabel || C(o.clientId)?.name}<div className="text-[11px] text-gray-400">{C(o.clientId)?.name} · {o.items.reduce((t, i) => t + i.qty, 0)} pezzi</div></button>
                {o.status === "consegnato" ? <Pill c="bg-emerald-50 text-emerald-700">Fatta</Pill> : <Btn onClick={() => deliver([o.id])}>Consegnato</Btn>}
              </div>
            )) : <div className="text-sm text-gray-400">Nessuna consegna oggi</div>}
          </Card>
          <Card title="Pulizie di oggi" right={<button className="text-xs text-blue-700 font-semibold" onClick={() => go("pulizie")}>Tutte</button>}>
            {cleaningsToday.length ? cleaningsToday.map((c) => (
              <button key={c.id} onClick={() => setSel({ k: "cleaning", id: c.id })} className="w-full flex justify-between items-center gap-2 py-1.5 border-t border-gray-100 first:border-0 text-sm text-left">
                <span><b>{A(c.apartmentId)?.name}</b>{c.guests ? ` · ${c.guests} ospiti` : ""}<div className="text-[11px] text-gray-400">{(c.next || {}).arrival ? `arrivo ${c.next.arrival === c.date ? "stesso giorno" : dm(c.next.arrival)}` : ""}</div></span>
                {c.status === "fatta" ? <Pill c={PST.fatta[1]}>Fatta</Pill> : c.cleanerId ? <span className="text-xs">{W(c.cleanerId)?.name.split(" ")[0]}</span> : <Pill c={PST[c.status][1]}>{PST[c.status][0]}</Pill>}
              </button>
            )) : <div className="text-sm text-gray-400">Nessuna pulizia oggi</div>}
          </Card>
          <Card title="Da sistemare" right={<button className="text-xs text-blue-700 font-semibold" onClick={() => go("richieste")}>Tutto</button>}>
            {[...inbox.slice(0, 4).map((x) => ({ t: x.type, text: x.text, open: () => goTo(x), c: "bg-amber-50 text-amber-800" })), ...problems.filter((x) => x.lv === "err").slice(0, 3).map((x) => ({ t: x.area, text: x.text, open: x.fix && x.fix[0].startsWith("Apri") ? x.fix[1] : () => go("errori"), c: "bg-rose-50 text-rose-700" }))].slice(0, 6).map((x, i) => (
              <button key={i} onClick={x.open} className="w-full text-left py-1.5 border-t border-gray-100 first:border-0"><Pill c={x.c}>{x.t}</Pill><div className="text-sm text-gray-800 mt-0.5">{x.text}</div></button>
            ))}
            {!inbox.length && !problems.some((x) => x.lv === "err") && <div className="text-sm text-emerald-700">Tutto a posto</div>}
          </Card>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Card title="Clienti da incassare">
            {clients.filter((c) => dueOf(c.id) > 0).sort((a, b) => dueOf(b.id) - dueOf(a.id)).slice(0, 8).map((c) => (
              <div key={c.id} className="flex justify-between py-1.5 border-t border-gray-100 first:border-0 text-sm"><button onClick={() => setSel({ k: "client", id: c.id, tab: "ordini" })}>{c.name}</button><b>{euro(dueOf(c.id))}</b></div>
            ))}
            {!clients.some((c) => dueOf(c.id) > 0) && <div className="text-sm text-gray-400">Nessun incasso in sospeso</div>}
          </Card>
          <Card title="Kit in esaurimento" right={<button className="text-xs text-blue-700 font-semibold" onClick={() => go("kit")}>Tutti</button>}>
            {lowKits.length ? lowKits.map(({ a, st }) => (
              <button key={a.id} onClick={() => setSel({ k: "apt", id: a.id })} className="w-full flex justify-between py-1.5 border-t border-gray-100 first:border-0 text-sm text-left"><span>{a.name} <span className="text-[11px] text-gray-400">{C(a.clientId)?.name}</span></span><b className={st.kits <= 1 ? "text-rose-600" : "text-amber-700"}>{String(Math.floor(st.kits * 10) / 10).replace(".", ",")} / {st.kit.target || 4}</b></button>
            )) : <div className="text-sm text-gray-400">Nessun kit in esaurimento</div>}
          </Card>
        </div>
      </>
    );
  },

  clienti: (p) => <ClientsPage {...p} />,
  ordini: (p) => <OrdersPage {...p} />,
  pulizie: (p) => <CleaningsPage {...p} />,

  addette: (p) => {
    const { s, C, setSel, viewAs, sel, setModal } = p;
    const month = new Date().toLocaleDateString("sv-SE").slice(0, 7);
    return (
      <>
        <div className="flex items-start justify-between"><H t="Addette" sub="Le tue addette e quelle dei clienti che gestiscono da sé le pulizie" /><Btn pri onClick={() => setModal({ k: "cleaner" })}>+ Nuova addetta</Btn></div>
        <Table>
          <thead><tr><Th>Nome</Th><Th>Di chi</Th><Th>Valutazione</Th><Th>Ore del mese</Th><Th>In programma</Th><Th w={110}> </Th></tr></thead>
          <tbody>
            {s.cleaners.map((w) => {
              const st = P.cleanerStats(s, w.id);
              return (
                <tr key={w.id} onClick={() => setSel({ k: "cleaner", id: w.id })} className={`cursor-pointer hover:bg-gray-50 ${sel?.k === "cleaner" && sel.id === w.id ? "bg-blue-50/50" : ""}`}>
                  <Td><b>{w.name}</b> {!w.userId && <Pill c="bg-amber-50 text-amber-800">invito in attesa</Pill>}<div className="text-[11px] text-gray-400">{w.email}</div></Td>
                  <Td>{w.ownerClientId ? <Pill c="bg-blue-50 text-blue-700">{C(w.ownerClientId)?.name || "Cliente"}</Pill> : "Lavanderia"}</Td>
                  <Td>{st.count ? `${String(Math.round(st.avg * 10) / 10).replace(".", ",")} ★ (${st.count})` : "—"}</Td>
                  <Td>{w.ownerClientId ? "—" : P.hm(P.hoursFor(s, w.id, month).totalMin)}</Td>
                  <Td>{s.cleanings.filter((c) => c.cleanerId === w.id && !["fatta", "annullata"].includes(c.status)).length}</Td>
                  <Td onClick={(e) => e.stopPropagation()}><button className="text-xs text-blue-700 font-semibold" onClick={() => viewAs("addetta", w.id)}>Vedi come</button></Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        {(s.archivedCleaners || []).length > 0 && (
          <div className="mt-6">
            <div className="text-sm font-bold text-gray-700 mb-2">Eliminate · si possono ripristinare con tutto il loro storico</div>
            <Table>
              <thead><tr><Th>Nome</Th><Th>Eliminata il</Th><Th w={130}> </Th></tr></thead>
              <tbody>{s.archivedCleaners.map((w) => {
                const log = p.audit.list.find((r) => r.op === "cleaner.delete" && String(r.entityId) === String(w.id) && !r.undone);
                return (
                  <tr key={w.id}><Td><b className="text-gray-500">{w.name}</b><div className="text-[11px] text-gray-400">{w.email}</div></Td><Td className="text-xs">{w.archivedAt ? new Date(w.archivedAt).toLocaleDateString("it-IT") : "—"}</Td>
                    <Td><Btn onClick={async () => {
                      const res = log ? null : await P.restoreCleaner(w.id, {});
                      if (log) await p.undo(log); else if (res && !res.ok) p.say(res.error); else p.say(`${w.name} ripristinata`);
                    }}>Ripristina</Btn></Td></tr>
                );
              })}</tbody>
            </Table>
          </div>
        )}
      </>
    );
  },

  kit: (p) => {
    const { s, C, serviceApts, setSel, say } = p;
    return (
      <>
        <H t="Kit e scorte" sub="Kit puliti in casa di ogni cliente e consegne da fare" />
        <Table>
          <thead><tr><Th>Appartamento</Th><Th>Cliente</Th><Th>Letti</Th><Th>Kit in casa</Th><Th>Copre</Th><Th>Consegna</Th></tr></thead>
          <tbody>
            {serviceApts.map((a) => {
              const st = P.kitStatus(s, a);
              const b = P.bedsOf(a);
              return (
                <tr key={a.id} onClick={() => setSel({ k: "apt", id: a.id })} className="cursor-pointer hover:bg-gray-50">
                  <Td><b>{a.name}</b></Td><Td>{C(a.clientId)?.name}</Td>
                  <Td>{b ? `${b.double} matr. + ${b.single} sing.` : <Pill c="bg-amber-50 text-amber-800">mancano</Pill>}</Td>
                  <Td>{!st.ready ? <span className="text-xs text-gray-400">{st.missingKit ? "kit non impostato" : "—"}</span> : st.kits == null ? <Pill>da contare</Pill> : <b className={st.kits <= 1 ? "text-rose-600" : st.kits <= 1.5 ? "text-amber-700" : "text-emerald-700"}>{String(Math.max(0, Math.floor(st.kits * 10) / 10)).replace(".", ",")} / {st.kit.target || 4}</b>}</Td>
                  <Td>{st.ready && st.known ? `${st.covered} di ${st.forecast.length} pulizie` : "—"}</Td>
                  <Td onClick={(e) => e.stopPropagation()}>{st.request ? <span className="flex items-center gap-2"><Pill c="bg-blue-50 text-blue-700">{Object.values(st.request.items).reduce((t, x) => t + x, 0)} pezzi {st.request.due ? `entro ${dm(st.request.due)}` : ""}</Pill><Btn onClick={() => { P.markKitDelivered(st.request.id); say(`${a.name}: kit consegnati`); }}>Consegnato</Btn></span> : "—"}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </>
    );
  },

  fatture: (p) => <InvoicesPage {...p} />,

  richieste: (p) => {
    const { inbox, undo, undoOps, say, goTo } = p;
    const color = { "Data bloccata": "bg-amber-50 text-amber-800", Segnalazione: "bg-rose-50 text-rose-700", Domanda: "bg-blue-50 text-blue-700", Prenotazione: "bg-blue-50 text-blue-700", Kit: "bg-blue-50 text-blue-700", "Richiesta ospite": "bg-purple-50 text-purple-700", "Modifica dell'host": "bg-gray-100 text-gray-700", "Da assegnare": "bg-rose-50 text-rose-700", Calendario: "bg-rose-50 text-rose-700", Pagamento: "bg-amber-50 text-amber-800" };
    return (
      <>
        <H t="Richieste e segnalazioni" sub="Quello che chiedono o cambiano host, addette e ospiti, e gli avvisi delle pulizie: tutto qui" />
        {!inbox.length && <Card><div className="text-sm text-emerald-700">Niente in sospeso.</div></Card>}
        {inbox.map((x) => {
          const cid = x.kind === "conferma" && String(x.ref).startsWith("cleaning:") ? x.ref.split(":")[1] : null;
          return (
            <div key={x.id} onClick={() => goTo(x)} title="Apri dove si sistema" className="bg-white border border-gray-200 rounded-xl px-4 py-3 mb-2 flex items-center gap-3 cursor-pointer hover:border-gray-400" data-inbox>
              <span className="w-36 shrink-0"><Pill c={color[x.type]}>{x.type}</Pill></span>
              <div className="flex-1 min-w-0"><div className="text-sm text-gray-900">{x.text}</div><div className="text-[11px] text-gray-400">{x.at ? new Date(x.at).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""} · <span className="text-blue-700 font-semibold">Apri e sistema →</span></div></div>
              <span className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
              {cid && <><Btn pri onClick={() => { P.confirmBlocked(cid, true); say("Pulizia confermata e assegnata"); }}>Sì, va fatta</Btn><Btn onClick={() => { P.confirmBlocked(cid, false); say("Pulizia non necessaria"); }}>Non serve</Btn></>}
              {x.kind === "ospite" && <Btn onClick={() => { P.setRequestStatus(x.rid, "letta"); say("Segnata come letta"); }}>Letta</Btn>}
              {x.kind === "host" && <>{undoOps[x.audit.op] && !x.audit.undone && <Btn onClick={() => undo(x.audit)}>Annulla modifica</Btn>}<Btn pri onClick={() => markAudit(x.audit.id, { seen: true })}>Ok</Btn></>}
              {x.nid && !cid && <Btn onClick={() => P.markNotificationRead(x.nid)}>Fatto</Btn>}
              </span>
            </div>
          );
        })}
      </>
    );
  },

  errori: (p) => {
    const { problems } = p;
    const lv = { err: ["Errore", "bg-rose-50 text-rose-700"], warn: ["Attenzione", "bg-amber-50 text-amber-800"] };
    return (
      <>
        <H t="Errori e sistema" sub="Cosa non funziona o manca nelle app, con il pulsante per sistemarlo" />
        {!problems.length ? <Card><div className="text-sm text-emerald-700">Nessun problema trovato.</div></Card> : (
          <Table>
            <thead><tr><Th w={110}>Stato</Th><Th w={150}>Area</Th><Th>Cosa succede</Th><Th w={170}> </Th></tr></thead>
            <tbody>{problems.map((x, i) => <tr key={i} onClick={() => x.fix && x.fix[0].startsWith("Apri") && x.fix[1]()} className={x.fix && x.fix[0].startsWith("Apri") ? "cursor-pointer hover:bg-gray-50" : ""}><Td><Pill c={lv[x.lv][1]}>{lv[x.lv][0]}</Pill></Td><Td>{x.area}</Td><Td>{x.text}</Td><Td onClick={(e) => e.stopPropagation()}>{x.fix && <Btn onClick={x.fix[1]}>{x.fix[0]}</Btn>}</Td></tr>)}</tbody>
          </Table>
        )}
      </>
    );
  },

  interfacce: (p) => <InterfacesPage {...p} />,
  cestino: (p) => <TrashPage {...p} />,
  listino: (p) => <CatalogPage {...p} />,

  registro: (p) => {
    const { audit, undo, undoOps } = p;
    return (
      <>
        <H t="Registro modifiche" sub="Ogni modifica fatta dal CRM o dagli host ai loro dati, con chi l'ha fatta: le principali si possono annullare" />
        {!audit.list.length ? <Card><div className="text-sm text-gray-500">Ancora nessuna modifica registrata.</div></Card> : (
          <Table>
            <thead><tr><Th w={120}>Quando</Th><Th w={200}>Chi</Th><Th>Modifica</Th><Th w={130}> </Th></tr></thead>
            <tbody>{audit.list.map((r) => (
              <tr key={r.id}><Td className="text-xs text-gray-500">{new Date(r.at).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</Td><Td className="text-xs">{r.who}{r.role === "host" ? <Pill c="bg-blue-50 text-blue-700">host</Pill> : null}</Td><Td>{r.label}</Td>
                <Td>{r.undone ? <span className="text-xs text-gray-400">annullata</span> : undoOps[r.op] ? <Btn onClick={() => undo(r)}>Annulla</Btn> : null}</Td></tr>
            ))}</tbody>
          </Table>
        )}
      </>
    );
  },
};

function ClientsPage({ s, clients, dueOf, setSel, sel, data, orders, setModal, sectionsOf }) {
  // Servizio attivo davvero: acceso e visibile nella sua app (la biancheria serve anche il listino)
  const has = (c, k) => {
    const sec = sectionsOf(c.id);
    const sv = s.services[c.id] || {};
    if (k === "biancheria") return sec.biancheria !== false && Object.keys(c.pricing).length > 0;
    return !!sv[k] && sec[k] !== false;
  };
  const [f, setF] = useState("");
  const [svc, setSvc] = useState("tutti");
  const { th, apply } = useSort({ col: "name", dir: 1 });
  const last = (c) => orders.filter((o) => String(o.clientId) === String(c.id)).map((o) => o.createdDate || "").sort().pop() || "";
  let rows = clients.filter((c) => (!f || `${c.name} ${c.account?.email} ${c.account?.phone}`.toLowerCase().includes(f.toLowerCase())));
  if (svc !== "tutti") rows = rows.filter((c) => has(c, svc));
  rows = apply(rows, { name: (c) => c.name.toLowerCase(), due: (c) => dueOf(c.id), last });
  return (
    <>
      <H t="Clienti" sub="Clicca un cliente per vedere e modificare tutto: dati, listino, strutture, servizi e cosa vede nella sua app" />
      <div className="flex gap-3 items-center mb-3">
        <input value={f} onChange={(e) => setF(e.target.value)} placeholder={`Filtra tra ${clients.length} clienti`} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-64" />
        <Chips value={svc} onChange={setSvc} items={[["tutti", "Tutti"], ["biancheria", "Biancheria"], ["pulizie", "Pulizie"], ["guida", "Guida"]]} />
        <Btn pri className="ml-auto" onClick={() => setModal({ k: "client" })}>+ Nuovo cliente</Btn>
      </div>
      <Table>
        <thead><tr>{th("name", "Cliente")}<Th>Servizi</Th><Th>Pulizie gestite da</Th><Th>Telefono</Th>{th("last", "Ultimo ordine")}{th("due", "Da saldare")}<Th>Strutture</Th></tr></thead>
        <tbody>
          {rows.map((c) => {
            const sv = s.services[c.id] || {};
            return (
              <tr key={c.id} onClick={() => setSel({ k: "client", id: c.id })} className={`cursor-pointer hover:bg-gray-50 ${sel?.k === "client" && String(sel.id) === String(c.id) ? "bg-blue-50/50" : ""}`}>
                <Td><b>{c.name}</b> {!c.userId && <Pill c="bg-amber-50 text-amber-800">invito in attesa</Pill>}<div className="text-[11px] text-gray-400">{c.account?.email}</div></Td>
                <Td><span className="flex gap-1 flex-wrap">{has(c, "biancheria") && <Pill>biancheria</Pill>}{has(c, "pulizie") && <Pill>pulizie</Pill>}{has(c, "guida") && <Pill>guida</Pill>}{!has(c, "biancheria") && !has(c, "pulizie") && !has(c, "guida") && <span className="text-xs text-gray-400">nessuno</span>}</span></Td>
                <Td>{has(c, "pulizie") ? (P.modeOf(s, c.id) === "host" ? <Pill c="bg-blue-50 text-blue-700">Host</Pill> : "Lavanderia") : "—"}</Td>
                <Td className="text-xs">{c.account?.phone || "—"}</Td>
                <Td className="text-xs">{dm(last(c))}</Td>
                <Td>{dueOf(c.id) ? <b>{euro(dueOf(c.id))}</b> : "—"}</Td>
                <Td>{(data.addresses || []).filter((a) => String(a.clientId) === String(c.id)).length}</Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </>
  );
}

function OrdersPage({ orders, C, setSel, sel, deliver, pay, setModal }) {
  const [st, setSt] = useState("aperti");
  const [checked, setChecked] = useState(new Set());
  const { th, apply } = useSort({ col: "date", dir: 1 });
  let rows = orders.filter((o) => st === "tutti" || (st === "aperti" ? o.status !== "consegnato" : st === "da_pagare" ? o.status === "consegnato" && o.paymentStatus === "da_pagare" : o.status === st));
  rows = apply(rows, { id: (o) => o.id, client: (o) => C(o.clientId)?.name || "", date: (o) => o.deliveryDate || o.preferredSlots?.[0]?.date || "9999", total: (o) => o.total });
  const tog = (id, v) => { const n = new Set(checked); v ? n.add(id) : n.delete(id); setChecked(n); };
  return (
    <>
      <div className="flex items-start justify-between"><H t="Ordini" sub="Seleziona più righe per segnare consegne o pagamenti insieme" /><Btn pri onClick={() => setModal({ k: "order" })}>+ Nuovo ordine</Btn></div>
      <Chips value={st} onChange={(k) => { setSt(k); setChecked(new Set()); }} items={[["aperti", "Aperti"], ["nuovo", "Nuovi"], ["pronto", "Pronti"], ["programmato", "Programmati"], ["consegnato", "Consegnati"], ["da_pagare", "Da pagare"], ["tutti", "Tutti"]]} />
      {checked.size > 0 && (
        <div className="bg-gray-900 text-white rounded-xl px-4 py-2 mb-3 flex items-center gap-3 text-sm">
          {checked.size} selezionati
          <Btn onClick={() => { deliver([...checked].filter((id) => orders.find((o) => o.id === id)?.status !== "consegnato")); setChecked(new Set()); }}>Segna consegnati</Btn>
          <Btn onClick={() => { pay([...checked].filter((id) => orders.find((o) => o.id === id)?.paymentStatus === "da_pagare")); setChecked(new Set()); }}>Segna pagati</Btn>
          <Btn onClick={() => setChecked(new Set())}>Annulla</Btn>
        </div>
      )}
      <Table>
        <thead><tr><Th w={34}><input type="checkbox" checked={rows.length > 0 && rows.every((o) => checked.has(o.id))} onChange={(e) => setChecked(e.target.checked ? new Set(rows.map((o) => o.id)) : new Set())} aria-label="Seleziona tutti" /></Th>{th("id", "N.")}{th("client", "Cliente")}<Th>Struttura</Th><Th>Stato</Th>{th("date", "Consegna")}<Th>Pezzi</Th>{th("total", "Importo")}<Th>Pagamento</Th></tr></thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id} onClick={() => setSel({ k: "order", id: o.id })} className={`cursor-pointer hover:bg-gray-50 ${sel?.k === "order" && sel.id === o.id ? "bg-blue-50/50" : ""}`}>
              <Td onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={checked.has(o.id)} onChange={(e) => tog(o.id, e.target.checked)} aria-label={`Seleziona ordine ${o.id}`} /></Td>
              <Td>#{o.id}</Td><Td>{C(o.clientId)?.name}</Td><Td className="text-xs">{o.addressLabel || "—"}</Td>
              <Td><Pill c={STATUS[o.status]?.[1]}>{STATUS[o.status]?.[0] || o.status}</Pill></Td>
              <Td className="text-xs">{o.deliveryDate ? `${dm(o.deliveryDate)} ${o.deliveryTime || ""}` : o.preferredSlots?.[0]?.date ? <span className="text-gray-400">richiesta {dm(o.preferredSlots[0].date)}</span> : "—"}</Td>
              <Td>{o.items.reduce((t, i) => t + i.qty, 0)}</Td><Td>{euro(o.total)}</Td>
              <Td>{o.status === "consegnato" ? (o.paymentStatus === "da_pagare" ? <Pill c="bg-amber-50 text-amber-800">Da pagare</Pill> : <Pill c="bg-emerald-50 text-emerald-700">Pagato</Pill>) : "—"}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}

function CleaningsPage({ s, A, C, W, setSel, sel, assign }) {
  const [st, setSt] = useState("prossime");
  const [apt, setApt] = useState("");
  // Arrivando da una richiesta: la riga della pulizia si vede subito
  useEffect(() => {
    if (sel?.k !== "cleaning") return;
    const c = s.cleanings.find((x) => x.id === sel.id);
    if (c && c.date < iso(-1) && st === "prossime") setSt("tutte");
    setTimeout(() => document.querySelector(`[data-row="${sel.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel?.id]);
  let rows = s.cleanings.filter((c) => st === "tutte" || (st === "prossime" ? !["fatta", "annullata"].includes(c.status) && c.date >= iso(-1) : c.status === st));
  if (apt) rows = rows.filter((c) => c.apartmentId === apt);
  rows = [...rows].sort((a, b) => (st === "fatta" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <H t="Pulizie" sub="Assegna direttamente dalla tabella. Le pulizie dei clienti che le gestiscono da sé le vedi, ma le assegna l'host." />
        <details className="relative"><summary className="text-sm font-semibold border border-gray-300 rounded-lg px-3 py-1.5 bg-white cursor-pointer list-none">Assegnazione automatica ▾</summary><div className="absolute right-0 top-10 z-20 w-80 bg-white rounded-2xl shadow-lg"><AssignModeCard /></div></details>
      </div>
      <div className="flex gap-3 items-center mb-1 flex-wrap">
        <Chips value={st} onChange={setSt} items={[["prossime", "Prossime"], ["da_assegnare", "Da assegnare"], ["da_confermare", "Date bloccate"], ["fatta", "Fatte"], ["tutte", "Tutte"]]} />
        <select value={apt} onChange={(e) => setApt(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1 text-sm mb-3"><option value="">Tutti gli appartamenti</option>{s.apartments.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      </div>
      <Table>
        <thead><tr><Th w={70}>Data</Th><Th>Appartamento</Th><Th>Cliente</Th><Th>Prossimo arrivo</Th><Th>Stato</Th><Th w={190}>Addetta</Th></tr></thead>
        <tbody>
          {rows.map((c) => {
            const a = A(c.apartmentId);
            const host = P.modeOf(s, a?.clientId) === "host";
            const n = c.next || {};
            const r = c.report || {};
            return (
              <tr key={c.id} data-row={c.id} onClick={() => setSel({ k: "cleaning", id: c.id })} className={`cursor-pointer hover:bg-gray-50 ${sel?.k === "cleaning" && sel.id === c.id ? "bg-blue-50/50" : ""}`}>
                <Td>{dm(c.date)}</Td><Td><b>{a?.name}</b></Td>
                <Td>{C(a?.clientId)?.name}{host && <> <Pill c="bg-blue-50 text-blue-700">host</Pill></>}</Td>
                <Td className="text-xs">{n.set ? (n.arrival ? `${n.arrival === c.date ? "stesso giorno" : dm(n.arrival)} · ${n.blocked || !n.guests ? "data bloccata?" : `${n.guests} ospiti · ${n.nights} notti`}` : "nessuno") : c.guests ? `${c.guests} ospiti` : "—"}</Td>
                <Td><span className="flex gap-1 flex-wrap"><Pill c={PST[c.status]?.[1]}>{PST[c.status]?.[0]}</Pill>{r.extraMin ? <Pill c="bg-amber-50 text-amber-800">extra</Pill> : null}{r.damages || (r.issues || []).length ? <Pill c="bg-rose-50 text-rose-700">segnalazioni</Pill> : null}</span></Td>
                <Td onClick={(e) => e.stopPropagation()}>
                  {["fatta", "annullata", "da_confermare"].includes(c.status) ? (c.cleanerId ? W(c.cleanerId)?.name : r.doneBy || "—") : (
                    <select value={c.cleanerId || ""} disabled={host} title={host ? "Le assegna l'host" : undefined} onChange={(e) => assign(c, e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1 text-sm w-full bg-white disabled:bg-gray-50">
                      <option value="">— scegli —</option>
                      {P.cleanersFor(s, a?.clientId).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </select>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </>
  );
}

// "Vedi come": le schermate vere dell'app, come le vede quella persona, più i comandi per cambiare cosa vede
function InterfacesPage({ s, clients, C, as, setAs, renderAs, sectionsOf, setSvc }) {
  const opts = [
    ...clients.filter((c) => Object.keys(c.pricing).length || s.services[c.id]).map((c) => [`host:${c.id}`, `Host · ${c.name}`]),
    ...s.cleaners.map((w) => [`addetta:${w.id}`, `Addetta · ${w.name}`]),
    ...s.apartments.filter((a) => s.services[a.clientId]?.guida && !a.guidaOff).map((a) => [`ospite:${a.id}`, `Ospite · guida ${a.name}`]),
    ["lavanderia:0", "Lavanderia · app del telefono"],
  ];
  const cur = as ? `${as.kind}:${as.id}` : opts[0]?.[0];
  const [kind, id] = String(cur || "").split(":");
  const c = kind === "host" ? C(id) : null;
  const sec = c ? sectionsOf(c.id) : null;
  return (
    <>
      <H t="Interfacce (vedi come)" sub="Le schermate vere dell'app, come le vede ognuno. Le modifiche fatte qui dentro sono reali e valgono subito." />
      <div className="grid grid-cols-[400px_1fr] gap-6 items-start">
        <div>
          <select value={cur} onChange={(e) => { const [k, i] = e.target.value.split(":"); setAs({ kind: k, id: i }); }} className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm w-full mb-3 bg-white">
            {opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <div className="border-[10px] border-gray-900 rounded-[2.2rem] bg-white overflow-hidden h-[760px] flex flex-col" style={{ transform: "translateZ(0)" }}>
            <div className="bg-amber-50 text-amber-900 text-[11px] text-center py-1 shrink-0">Stai vedendo l'app come questa persona</div>
            <div className="flex-1 overflow-hidden flex flex-col" key={cur}>{renderAs(kind, id)}</div>
          </div>
        </div>
        <div className="space-y-3">
          {c && (
            <Card title={`Servizi di ${c.name}`}>
              <ServicesEditor c={c} s={s} setSvc={setSvc} sec={sec} />
            </Card>
          )}
          <Card title="Come funziona">
            <p className="text-sm text-gray-600">A sinistra c'è l'app vera, con i dati veri: puoi navigare e controllare cosa vede la persona. Se premi un pulsante lì dentro, la modifica è reale, come se la facesse lei.</p>
          </Card>
        </div>
      </div>
    </>
  );
}

// =====================================================================
// Pannello laterale di dettaglio (modificabile)
// =====================================================================
function SidePanel(p) {
  const { sel, setSel, s, C, A, W, data, orders, viewAs, setProfile, setPrice, setSvc, sectionsOf, setAptField, schedule, deliver, pay, assign, say, setModal, actions, record } = p;
  const [addr, setAddr] = useState(null); // nuova struttura in compilazione
  const [tab, setTab] = useState(sel.tab || "profilo");
  useEffect(() => setTab(sel.tab || "profilo"), [sel.k, sel.id, sel.tab]);
  // tornando indietro si ritrova la stessa scheda (es. Strutture)
  const openFromClient = (next) => setSel({ ...next, from: { ...sel, tab } });
  // Navigazione dentro il pannello: si può sempre tornare alla scheda di prima
  const open = (next) => setSel({ ...next, from: sel });
  const backLabel = (f) => (f.k === "client" ? C(f.id)?.name : f.k === "apt" ? A(f.id)?.name : f.k === "order" ? `Ordine #${f.id}` : f.k === "cleaner" ? W(f.id)?.name : f.k === "cleaning" ? "Pulizia" : "indietro");
  const close = (
    <div className="flex justify-between items-center mb-2 -mt-1">
      {sel.from ? <button onClick={() => setSel(sel.from)} className="text-sm font-semibold text-blue-700" data-back>‹ {backLabel(sel.from)}</button> : <span />}
      <button onClick={() => setSel(null)} className="text-sm text-gray-500" aria-label="Chiudi">Chiudi ✕</button>
    </div>
  );
  const wrap = (children) => <aside className="w-[420px] bg-white border-l border-gray-200 p-5 sticky top-[53px] overflow-y-auto" style={{ height: "calc(100vh - 53px)" }}>{close}{children}</aside>;

  if (sel.k === "client") {
    const c = C(sel.id);
    if (!c) return null;
    const sv = s.services[c.id] || {};
    const addrs = (data.addresses || []).filter((a) => String(a.clientId) === String(c.id));
    const sec = sectionsOf(c.id);
    const T = [["profilo", "Profilo"], ["servizi", "Servizi"], ["strutture", "Strutture"], ["listino", "Listino"], ["kit", "Kit"], ["ordini", "Ordini"]];
    const delClient = async () => {
      if (!window.confirm(`Eliminare ${c.name}? Non potrà più entrare nell'app. Resta nel Cestino 7 giorni con strutture, listino e ordini: puoi ripristinarlo da lì.`)) return;
      const r = await actions.deleteClient(c.id);
      if (r && r.ok === false) say(r.error); else { logChange({ who: p.who || "Lavanderia", entity: "cliente", entityId: c.id, label: `Cliente eliminato: ${c.name}`, op: "client.delete" }); say(`${c.name} eliminato`); setSel(null); }
    };
    const saveAddr = async () => {
      if (!addr.label?.trim() || !addr.address?.trim()) return say("Scrivi nome e indirizzo della struttura");
      const r = await actions.createAddress(c.id, { ...addr, isDefault: !addrs.length });
      if (r && r.ok === false) return say(r.error);
      record({ entity: "struttura", entityId: c.id, label: `${c.name}: nuova struttura ${addr.label}`, op: "address.create" });
      setAddr(null);
    };
    const delAddr = async (ad) => {
      if (!window.confirm(`Eliminare la struttura "${ad.label || ad.address}"? Resta nel Cestino 7 giorni.`)) return;
      const r = await actions.deleteAddress(ad.id);
      if (r && r.ok === false) return say(r.error);
      record({ entity: "struttura", entityId: ad.id, label: `${c.name}: struttura ${ad.label || ad.address} eliminata`, op: "address.delete" });
    };
    const prof = [["businessName", "Nome attività", c.name], ["phone", "Telefono", c.account.phone], ["deliveryAddress", "Indirizzo consegna", c.account.deliveryAddress], ["billingName", "Intestazione fattura", c.account.billingName], ["billingVat", "Partita IVA", c.account.billingVat], ["billingAddress", "Indirizzo fatturazione", c.account.billingAddress]];
    return wrap(
      <>
        <h2 className="text-lg font-bold">{c.name}</h2>
        <div className="text-xs text-gray-500">{c.account.email}</div>
        <div className="flex gap-1 border-b border-gray-200 my-3">{T.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`px-2.5 py-1.5 text-sm border-b-2 -mb-px ${tab === k ? "border-gray-900 font-semibold" : "border-transparent text-gray-500"}`}>{l}</button>)}</div>
        {tab === "profilo" && <>
          {!c.userId && <InviteBox name={c.name} email={c.account.email} phone={c.account.phone} say={say} />}
          {prof.map(([f, l, v]) => <Field key={f} label={l}><input defaultValue={v || ""} onBlur={(e) => e.target.value !== (v || "") && setProfile(c, f, e.target.value)} className={inp} /></Field>)}
          <Field label="Email (accesso)"><span className="text-sm text-gray-600">{c.account.email}</span></Field>
          <div className="flex gap-2 mt-2 flex-wrap"><Btn onClick={() => viewAs("host", c.id)}>Vedi l'app come {c.name}</Btn><Btn onClick={() => setModal({ k: "order", clientId: c.id })}>+ Nuovo ordine</Btn></div>
          <button onClick={() => setModal({ k: "full", clientId: c.id })} className="w-full mt-3 text-left border border-gray-200 rounded-xl px-3 py-2.5 hover:border-gray-400">
            <span className="block text-sm font-semibold">Tutte le impostazioni del cliente</span>
            <span className="block text-[11px] text-gray-500">Pagamento, consegna, credito, listino con nuovi capi, servizi: tolte dal telefono, ora sono qui</span>
          </button>
          <button onClick={delClient} className="mt-6 text-sm font-semibold text-rose-600">Elimina cliente</button>
        </>}
        {tab === "kit" && <KitEditor client={c} catalog={data.catalog || []} />}
        {tab === "servizi" && <ServicesEditor c={c} s={s} setSvc={setSvc} sec={sec} />}
        {tab === "strutture" && (
          <>
            {addrs.map((ad) => {
              const apt = s.apartments.find((a) => String(a.addressId) === String(ad.id) && String(a.clientId) === String(c.id));
              return (
                <div key={ad.id} className="border border-gray-200 rounded-xl p-3 mb-2 text-sm">
                  <div className="flex justify-between gap-2"><b>{ad.label || "Struttura"}</b><button onClick={() => delAddr(ad)} className="text-xs text-rose-600 font-semibold">Elimina</button></div><div className="text-xs text-gray-500">{ad.address}</div>
                  {apt ? (
                    <span className="flex gap-3 mt-1">
                      <button className="text-xs text-blue-700 font-semibold" onClick={() => setModal({ k: "apt", id: apt.id })}>Apri la struttura (calendari, letti, accesso…)</button>
                      <button className="text-xs text-gray-600 font-semibold" onClick={() => openFromClient({ k: "apt", id: apt.id })}>Riepilogo</button>
                    </span>
                  ) : (sv.pulizie || sv.guida) ? (
                    <button className="text-xs text-blue-700 font-semibold mt-1" onClick={() => {
                      const id = P.addApartment(c.id, ad.label || ad.address, ad.address);
                      P.updateApartment(id, { addressId: ad.id });
                      record({ entity: "appartamento", entityId: id, label: `${c.name}: attivata la struttura ${ad.label || ad.address} per pulizie/guida`, op: "apt.create" });
                      setModal({ k: "apt", id });
                    }}>Attiva pulizie e guida per questa struttura</button>
                  ) : <span className="block text-[11px] text-gray-400 mt-1">Pulizie e guida non attive per questo cliente (scheda Servizi)</span>}
                </div>
              );
            })}
            {s.apartments.filter((a) => String(a.clientId) === String(c.id) && !a.addressId).map((a) => <button key={a.id} onClick={() => openFromClient({ k: "apt", id: a.id })} className="w-full text-left border border-gray-200 rounded-xl p-3 mb-2 text-sm"><b>{a.name}</b><div className="text-xs text-gray-500">{a.address || "senza indirizzo"} · solo pulizie/guida</div></button>)}
            {!addrs.length && <div className="text-sm text-gray-400 mb-2">Nessuna struttura</div>}
            {addr ? (
              <div className="border border-gray-900 rounded-xl p-3 mt-2">
                {[["label", "Nome (es. App. Mestre)"], ["address", "Indirizzo"], ["intercom", "Citofono"], ["floor", "Piano"], ["unit", "Interno"], ["notes", "Note per la consegna"]].map(([k, l]) => (
                  <input key={k} placeholder={l} value={addr[k] || ""} onChange={(e) => setAddr({ ...addr, [k]: e.target.value })} className={`${inp} mb-2`} aria-label={l} />
                ))}
                <div className="flex gap-2"><Btn onClick={() => setAddr(null)}>Annulla</Btn><Btn pri onClick={saveAddr}>Salva struttura</Btn></div>
              </div>
            ) : <Btn onClick={() => setAddr({})} className="mt-1">+ Aggiungi struttura</Btn>}
          </>
        )}
        {tab === "listino" && <ClientListino c={c} catalog={data.catalog || []} setPrice={setPrice} go={p.go} />}
        {tab === "ordini" && <Btn pri className="mb-2" onClick={() => setModal({ k: "order", clientId: c.id })}>+ Nuovo ordine</Btn>}
        {tab === "ordini" && orders.filter((o) => String(o.clientId) === String(c.id)).sort((a, b) => b.id - a.id).slice(0, 30).map((o) => (
          <button key={o.id} onClick={() => openFromClient({ k: "order", id: o.id })} className="w-full flex justify-between py-2 border-t border-gray-100 text-sm text-left"><span>#{o.id} · {dm(o.deliveryDate || o.createdDate)} <Pill c={STATUS[o.status]?.[1]}>{STATUS[o.status]?.[0]}</Pill></span><span>{euro(o.total)}{o.status === "consegnato" && o.paymentStatus === "da_pagare" ? " · da pagare" : ""}</span></button>
        ))}
      </>
    );
  }

  if (sel.k === "order") {
    const o = orders.find((x) => x.id === sel.id);
    if (!o) return null;
    return wrap(
      <>
        <h2 className="text-lg font-bold">Ordine #{o.id}</h2>
        <div className="text-xs text-gray-500 mb-3">{C(o.clientId)?.name}{o.addressLabel ? ` · ${o.addressLabel}` : ""}</div>
        <Field label="Stato"><Pill c={STATUS[o.status]?.[1]}>{STATUS[o.status]?.[0]}</Pill></Field>
        <Field label="Consegna"><span className="flex gap-2"><input type="date" defaultValue={o.deliveryDate || o.preferredSlots?.[0]?.date || ""} id={`d${o.id}`} className={inp} /><input type="time" defaultValue={o.deliveryTime || o.preferredSlots?.[0]?.time || "10:00"} id={`t${o.id}`} className={inp} /></span></Field>
        <div className="flex gap-2 mb-3"><Btn onClick={() => schedule(o, document.getElementById(`d${o.id}`).value, document.getElementById(`t${o.id}`).value)}>Programma consegna</Btn>{o.status !== "consegnato" && <Btn onClick={() => deliver([o.id])}>Segna consegnato</Btn>}{o.status === "consegnato" && o.paymentStatus === "da_pagare" && <Btn onClick={() => pay([o.id])}>Segna pagato</Btn>}</div>
        {o.addressSnapshot && <Field label="Indirizzo"><span className="text-sm">{o.addressSnapshot}</span></Field>}
        <div className="bg-gray-50 rounded-xl p-3 text-sm">{o.items.map((it, i) => <div key={i} className="flex justify-between py-0.5"><span>{it.name}</span><b>×{it.qty}</b></div>)}<div className="flex justify-between border-t border-gray-200 mt-2 pt-2"><span>Totale</span><b>{euro(o.total)}</b></div></div>
        {o.note && <p className="text-sm text-gray-600 mt-3">Nota: {o.note}</p>}
      </>
    );
  }

  if (sel.k === "cleaning") {
    const c = s.cleanings.find((x) => x.id === sel.id);
    if (!c) return null;
    const a = A(c.apartmentId);
    const n = c.next || {};
    const r = c.report || {};
    const host = P.modeOf(s, a?.clientId) === "host";
    return wrap(
      <>
        <h2 className="text-lg font-bold">{a?.name} · {dm(c.date)}</h2>
        <div className="text-xs text-gray-500 mb-3">{C(a?.clientId)?.name} · da {c.source}</div>
        {c.status === "da_confermare" && <div className="bg-amber-50 text-amber-900 rounded-xl p-3 mb-3 text-sm">Data bloccata nel calendario: la pulizia va fatta?<div className="flex gap-2 mt-2"><Btn pri onClick={() => { P.confirmBlocked(c.id, true); say("Pulizia confermata"); }}>Sì, va fatta</Btn><Btn onClick={() => { P.confirmBlocked(c.id, false); say("Pulizia non necessaria"); }}>Non serve</Btn></div></div>}
        {c.status === "da_assegnare" && !host && (
          <div className="border-2 border-gray-900 rounded-xl p-3 mb-3" data-assign>
            <div className="text-sm font-bold mb-0.5">Chi fa questa pulizia?</div>
            <div className="text-[11px] text-gray-500 mb-2">{dm(c.date)}{c.time ? ` dalle ${c.time}` : ""} · l'addetta riceve subito l'avviso</div>
            <div className="space-y-1.5">
              {P.cleanersFor(s, a?.clientId).map((w) => {
                const same = s.cleanings.filter((x) => x.cleanerId === w.id && x.date === c.date && x.status !== "annullata").length;
                const pref = a?.preferredCleanerId === w.id;
                return (
                  <button key={w.id} onClick={() => assign(c, w.id)} className="w-full flex items-center justify-between border border-gray-300 rounded-lg px-3 py-2 text-sm hover:border-gray-900 text-left">
                    <span><b>{w.name}</b>{pref && <span className="text-[11px] text-emerald-700"> · preferita</span>}</span>
                    <span className={`text-[11px] ${same ? "text-amber-700" : "text-gray-400"}`}>{same ? `${same} ${same === 1 ? "pulizia" : "pulizie"} quel giorno` : "libera quel giorno"}</span>
                  </button>
                );
              })}
              {!P.cleanersFor(s, a?.clientId).length && <div className="text-xs text-rose-600">Nessuna addetta: aggiungila in Addette.</div>}
            </div>
          </div>
        )}
        <Field label="Stato"><Pill c={PST[c.status]?.[1]}>{PST[c.status]?.[0]}</Pill></Field>
        <Field label="Prossimo arrivo"><span className="text-sm">{n.set ? (n.arrival ? `${n.arrival === c.date ? "stesso giorno" : dm(n.arrival)} · ${n.nights} notti` : "nessuno") : "—"}</span></Field>
        <Field label="Ospiti da preparare"><span className="text-sm">{c.guests || "non indicati"}</span></Field>
        <Field label="Addetta">{["fatta", "annullata", "da_confermare"].includes(c.status) ? <span className="text-sm">{c.cleanerId ? W(c.cleanerId)?.name : r.doneBy || "—"}</span> : <select value={c.cleanerId || ""} disabled={host} onChange={(e) => assign(c, e.target.value)} className={inp}><option value="">— scegli —</option>{P.cleanersFor(s, a?.clientId).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>}</Field>
        {r.extraMin ? <Field label="Straordinario"><span className="text-sm">{P.hm(r.extraMin)} · {r.extraNote}</span></Field> : null}
        {r.damages ? <Field label="Danni"><span className="text-sm text-rose-700">{r.damages}</span></Field> : null}
        {(r.issues || []).map((i) => <Field key={i.id} label={i.type}><span className="text-sm text-rose-700">{i.text}</span></Field>)}
        {(r.notes || []).length > 0 && <div className="mt-3"><div className="text-xs font-bold text-gray-500 mb-1">Appunti</div>{r.notes.map((x) => <div key={x.id} className="text-sm py-1 border-t border-gray-100">{x.ask ? <b>Domanda: </b> : null}{x.text}<div className="text-[11px] text-gray-400">{x.by}</div></div>)}</div>}
        <div className="flex gap-2 mt-3"><Btn onClick={() => open({ k: "apt", id: a.id })}>Apri appartamento</Btn></div>
      </>
    );
  }

  if (sel.k === "cleaner") {
    const w = W(sel.id);
    if (!w) return null;
    const month = new Date().toLocaleDateString("sv-SE").slice(0, 7);
    const h = w.ownerClientId ? null : P.hoursFor(s, w.id, month);
    return wrap(
      <>
        <h2 className="text-lg font-bold">{w.name}</h2>
        <div className="text-xs text-gray-500 mb-3">{w.email}{w.phone ? ` · ${w.phone}` : ""}</div>
        {!w.userId && <InviteBox name={w.name.split(" ")[0]} email={w.email} phone={w.phone} say={say} />}
        <Field label="Di chi"><span className="text-sm">{w.ownerClientId ? C(w.ownerClientId)?.name : "Lavanderia"}</span></Field>
        {h && <Field label="Ore del mese"><span className="text-sm">{P.hm(h.totalMin)} ({h.count} pulizie, straordinari {P.hm(h.extraMin)})</span></Field>}
        <div className="text-xs font-bold text-gray-500 mt-3 mb-1">Prossimi turni</div>
        {s.cleanings.filter((c) => c.cleanerId === w.id && !["fatta", "annullata"].includes(c.status)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 10).map((c) => <button key={c.id} onClick={() => open({ k: "cleaning", id: c.id })} className="w-full flex justify-between py-1.5 border-t border-gray-100 text-sm text-left"><span>{dm(c.date)} · {A(c.apartmentId)?.name}</span><span className="text-xs text-gray-400">{c.guests ? `${c.guests} ospiti` : ""}</span></button>)}
        <div className="flex gap-2 mt-3"><Btn onClick={() => viewAs("addetta", w.id)}>Vedi l'app come lei</Btn></div>
        <button className="mt-6 text-sm font-semibold text-rose-600" onClick={() => {
          const n = s.cleanings.filter((c) => c.cleanerId === w.id && !["fatta", "annullata"].includes(c.status)).length;
          if (!window.confirm(`Eliminare ${w.name}?${n ? ` Le sue ${n} pulizie in programma tornano da assegnare.` : ""} Non potrà più entrare nell'app. Resta nel Cestino 7 giorni: puoi ripristinarla da lì.`)) return;
          const snap = P.deleteCleaner(w.id);
          logChange({ who: p.who || "Lavanderia", entity: "addetta", entityId: w.id, label: `Addetta eliminata: ${w.name}`, op: "cleaner.delete", before: snap ? { ...snap, cleaner: undefined, name: w.name } : null });
          say(`${w.name} eliminata`); setSel(null);
        }}>Elimina addetta</button>
      </>
    );
  }

  if (sel.k === "apt") {
    const a = A(sel.id);
    if (!a) return null;
    const b = P.bedsOf(a) || { double: 0, single: 0 };
    const sync = a.sync || {};
    return wrap(
      <>
        <h2 className="text-lg font-bold">{a.name}</h2>
        <div className="text-xs text-gray-500 mb-3">{C(a.clientId)?.name}</div>
        <Field label="Nome"><input defaultValue={a.name} onBlur={(e) => e.target.value !== a.name && setAptField(a, { name: e.target.value }, `nome → ${e.target.value}`)} className={inp} /></Field>
        <Field label="Indirizzo"><input defaultValue={a.address} onBlur={(e) => e.target.value !== a.address && setAptField(a, { address: e.target.value }, `indirizzo → ${e.target.value}`)} className={inp} /></Field>
        <Field label="Letti"><span className="flex gap-2 items-center text-sm"><input type="number" min="0" defaultValue={b.double} onBlur={(e) => Number(e.target.value) !== b.double && setAptField(a, { info: { ...(a.info || {}), beds: { ...b, double: Number(e.target.value) || 0, confirmed: true } } }, `letti matrimoniali → ${e.target.value}`)} className={`${inp} w-16`} /> matr. <input type="number" min="0" defaultValue={b.single} onBlur={(e) => Number(e.target.value) !== b.single && setAptField(a, { info: { ...(a.info || {}), beds: { ...b, single: Number(e.target.value) || 0, confirmed: true } } }, `letti singoli → ${e.target.value}`)} className={`${inp} w-16`} /> sing.</span></Field>
        <Field label="Ore a forfait"><input type="number" step="0.25" min="0" defaultValue={a.info?.hoursFlat ?? ""} onBlur={(e) => setAptField(a, { info: { ...(a.info || {}), hoursFlat: e.target.value === "" ? null : Number(e.target.value) } }, `ore a forfait → ${e.target.value || "nessuna"}`)} className={inp} /></Field>
        <Field label="Prezzo pulizia (€)"><input type="number" min="0" defaultValue={a.price} onBlur={(e) => Number(e.target.value) !== a.price && setAptField(a, { price: Number(e.target.value) || 0 }, `prezzo pulizia → ${euro(e.target.value)}`)} className={inp} /></Field>
        <Field label="Orari pulizia"><span className="flex gap-1 items-center"><input type="time" defaultValue={a.cleaningFrom} onBlur={(e) => e.target.value !== a.cleaningFrom && setAptField(a, { cleaningFrom: e.target.value }, `pulizia dalle ${e.target.value}`)} className={inp} />–<input type="time" defaultValue={a.cleaningTo} onBlur={(e) => e.target.value !== a.cleaningTo && setAptField(a, { cleaningTo: e.target.value }, `pulizia fino alle ${e.target.value}`)} className={inp} /></span></Field>
        <Field label="Posizione">{P.mapsHref(a) ? <a href={P.mapsHref(a)} target="_blank" rel="noreferrer" className="text-sm text-blue-700">Apri in Google Maps</a> : <span className="text-sm text-rose-600">mancante</span>}</Field>
        <Field label="Calendari"><span className="text-sm">{a.icalLinks.length ? a.icalLinks.map((l) => l.platform).join(", ") : <span className="text-rose-600">nessuno</span>}{sync.at ? <div className={`text-[11px] ${sync.ok === false ? "text-rose-600" : "text-gray-400"}`}>{sync.ok === false ? sync.error : "letto"} · {new Date(sync.at).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</div> : null}</span></Field>
        <div className="flex gap-2 mt-3 flex-wrap">
          <Btn onClick={async () => { say("Leggo il calendario…"); const r = await P.syncIcal(a.id); say(r && r.ok ? `Calendario letto: ${r.created || 0} nuove pulizie` : `Non letto: ${(r && r.error) || "riprova"}`); }}>Aggiorna calendario</Btn>
          <Btn pri onClick={() => setModal({ k: "apt", id: a.id })}>Tutte le impostazioni</Btn>
          {s.services[a.clientId]?.guida && <Btn onClick={() => setModal({ k: "guida", clientId: a.clientId })}>Modifica la guida</Btn>}
          {s.services[a.clientId]?.guida && <Btn onClick={() => viewAs("ospite", a.id)}>Vedi la guida</Btn>}
        </div>
      </>
    );
  }
  return null;
}

// =====================================================================
// Finestre: nuovo cliente, nuova addetta, nuovo ordine
// =====================================================================
function Frame({ title, sub, children, err, close }) {
  return (
    <div className="fixed inset-0 bg-black/40 z-40 flex justify-center items-start overflow-auto py-8" onClick={close}>
      <div className="bg-white w-full max-w-lg rounded-2xl p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="flex justify-between items-start mb-1"><h2 className="text-lg font-bold">{title}</h2><button onClick={close} className="text-sm text-gray-500">Chiudi ✕</button></div>
        {sub && <p className="text-xs text-gray-500 mb-3">{sub}</p>}
        {err && <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-lg px-3 py-2 mb-3">{err}</div>}
        {children}
      </div>
    </div>
  );
}
function Modal({ modal, setModal, actions, clients, C, s, say, record, openAt, renderAs, ordersToday, deliver }) {
  const [f, setF] = useState({ clientType: "privato", owner: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => setModal(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const emailOk = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((e || "").trim());


  if (modal.k === "order") {
    return (
      <div className="fixed inset-0 bg-black/40 z-40 flex justify-center items-start overflow-auto py-6" onClick={close}>
        <div className="bg-white w-full max-w-md rounded-2xl overflow-hidden h-[86vh] flex flex-col" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Nuovo ordine">
          {renderAs("nuovo-ordine", modal.clientId, { onDone: (ok) => { close(); if (ok) say("Ordine creato · lo vede subito anche il cliente"); } })}
        </div>
      </div>
    );
  }

  if (modal.k === "apt" || modal.k === "guida") {
    const apt = modal.k === "apt" ? s.apartments.find((x) => x.id === modal.id) : null;
    const client = C(modal.k === "apt" ? apt?.clientId : modal.clientId);
    return (
      <div className="fixed inset-0 bg-black/40 z-40 flex justify-center items-start overflow-auto py-6" onClick={close}>
        <div className="bg-white w-full max-w-md rounded-2xl overflow-hidden h-[88vh] flex flex-col" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={modal.k === "apt" ? "Impostazioni struttura" : "Guida ospiti"}>
          <div className="flex justify-between items-center px-4 py-2 border-b border-gray-100 text-xs text-gray-500"><span>{client?.name} · stesse schermate dell'app: le modifiche valgono subito</span><button onClick={close} className="font-semibold">Chiudi ✕</button></div>
          <div className="flex-1 overflow-y-auto">
            {modal.k === "apt" && apt && <ApartmentSettings apt={apt} cleaners={s.cleaners} admin clientName={client?.name} onBack={close} />}
            {modal.k === "guida" && client && <GuidaHostScreen client={client} admin />}
          </div>
        </div>
      </div>
    );
  }
  if (modal.k === "full") {
    return (
      <div className="fixed inset-0 bg-black/40 z-40 flex justify-center items-start overflow-auto py-6" onClick={close}>
        <div className="bg-white w-full max-w-md rounded-2xl overflow-hidden h-[88vh] flex flex-col" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Impostazioni cliente">
          {renderAs("cliente-completo", modal.clientId, { onDone: () => close() })}
        </div>
      </div>
    );
  }
  if (modal.k === "route") return <RouteModal close={close} orders={ordersToday} apartments={s.apartments} C={C} deliver={deliver} />;

  if (modal.k === "client") {
    const save = async () => {
      setErr("");
      if (!f.businessName?.trim()) return setErr("Scrivi il nome del cliente");
      if (!emailOk(f.email)) return setErr("Scrivi un'email valida: servirà al cliente per attivare l'account");
      setBusy(true);
      const r = await actions.createInvitedClient({ ...f, email: f.email.trim().toLowerCase() });
      setBusy(false);
      if (!r.ok) return setErr(r.error);
      record({ entity: "cliente", entityId: r.id || "", label: `Nuovo cliente: ${f.businessName} (invito a ${f.email.trim().toLowerCase()})`, op: "client.create" });
      close();
      if (r.id) openAt("clienti", { k: "client", id: r.id, tab: "profilo" });
    };
    return (
      <Frame err={err} close={close} title="Nuovo cliente" sub="Crei la scheda e ci lavori subito (strutture, listino, ordini). Il cliente attiva l'account con questa email e sceglie lui la password.">
        <Field label="Nome attività *"><input value={f.businessName || ""} onChange={set("businessName")} className={inp} aria-label="Nome attività" /></Field>
        <Field label="Email *"><input type="email" value={f.email || ""} onChange={set("email")} className={inp} aria-label="Email" /></Field>
        <Field label="Telefono"><input value={f.phone || ""} onChange={set("phone")} className={inp} aria-label="Telefono" /></Field>
        <Field label="Tipo"><select value={f.clientType} onChange={set("clientType")} className={inp}><option value="privato">Privato</option><option value="azienda">Azienda</option></select></Field>
        <Field label="Indirizzo consegna"><input value={f.deliveryAddress || ""} onChange={set("deliveryAddress")} className={inp} aria-label="Indirizzo consegna" /></Field>
        {f.clientType === "azienda" && <>
          <Field label="Ragione sociale"><input value={f.billingName || ""} onChange={set("billingName")} className={inp} /></Field>
          <Field label="Partita IVA"><input value={f.billingVat || ""} onChange={set("billingVat")} className={inp} /></Field>
          <Field label="Indirizzo fatturazione"><input value={f.billingAddress || ""} onChange={set("billingAddress")} className={inp} placeholder="uguale alla consegna se vuoto" /></Field>
        </>}
        <div className="flex justify-end gap-2 mt-3"><Btn onClick={close}>Annulla</Btn><Btn pri disabled={busy} onClick={save}>{busy ? "Creo…" : "Crea cliente"}</Btn></div>
      </Frame>
    );
  }

  if (modal.k === "cleaner") {
    const save = () => {
      setErr("");
      if (!f.name?.trim()) return setErr("Scrivi nome e cognome");
      if (!emailOk(f.email)) return setErr("Scrivi un'email valida: servirà all'addetta per attivare l'account");
      const email = f.email.trim().toLowerCase();
      if (s.cleaners.some((w) => (w.email || "").toLowerCase() === email)) return setErr("Esiste già un'addetta con questa email");
      P.addCleaner({ name: f.name, email, phone: f.phone, ownerClientId: f.owner || null });
      record({ entity: "addetta", entityId: email, label: `Nuova addetta: ${f.name.trim()} (invito a ${email})`, op: "cleaner.create" });
      close();
    };
    return (
      <Frame err={err} close={close} title="Nuova addetta" sub="L'addetta attiva l'account con questa email e sceglie lei la password. Intanto puoi già assegnarle le pulizie.">
        <Field label="Nome e cognome *"><input value={f.name || ""} onChange={set("name")} className={inp} aria-label="Nome e cognome" /></Field>
        <Field label="Email *"><input type="email" value={f.email || ""} onChange={set("email")} className={inp} aria-label="Email addetta" /></Field>
        <Field label="Telefono"><input value={f.phone || ""} onChange={set("phone")} className={inp} aria-label="Telefono addetta" /></Field>
        <Field label="Lavora per"><select value={f.owner} onChange={set("owner")} className={inp}><option value="">La lavanderia</option>{clients.filter((c) => P.modeOf(s, c.id) === "host" && s.services[c.id]?.pulizie).map((c) => <option key={c.id} value={c.id}>{c.name} (gestisce da sé)</option>)}</select></Field>
        <div className="flex justify-end gap-2 mt-3"><Btn onClick={close}>Annulla</Btn><Btn pri onClick={save}>Crea addetta</Btn></div>
      </Frame>
    );
  }
  return null;
}

// =====================================================================
// Fatture: bozze di fine mese, emesse (cronologia con PDF), solleciti, per cliente
// =====================================================================
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const monthOf = (k) => `${MESI[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`;
const prevMonth = (k, n = -1) => { const d = new Date(Number(k.slice(0, 4)), Number(k.slice(5)) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
function InvoicesPage({ s, clients, orders, dueOf, setInvoiceFor, setSel, say, today, actions }) {
  const fs = F.useFatture();
  useEffect(() => { F.loadInvoices(); }, []);
  const [tab, setTab] = useState("bozze");
  const [month, setMonth] = useState(prevMonth(today.slice(0, 7)));
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState("");
  const drafts = F.monthDrafts({ month, clients, orders, cleanings: s.cleanings, apartments: s.apartments, services: s.services }, fs);
  const due = F.dueSoon(fs, today);
  const companyOk = /^\d{11}$/.test(fs.company.partitaIva || "");
  const emit = async (d) => {
    setBusy(String(d.client.id));
    const r = await F.createInvoice({ client: d.client, buyer: d.buyer, lines: d.lines, orderIds: d.orders.map((o) => o.id), cleaningIds: d.cleanings.map((c) => c.id) });
    setBusy("");
    if (!r.ok) return say(r.error);
    logChange({ who: "Lavanderia", entity: "fattura", entityId: r.invoice.id, label: `Fattura ${r.invoice.numero} emessa a ${d.client.name} (${euro(r.invoice.totale)})`, op: "invoice.create" });
    say(`Fattura ${r.invoice.numero} emessa`);
  };
  const remindText = (inv) => `Buongiorno, vi ricordo la fattura n. ${inv.numero} di ${euro(inv.totale)} ${inv.late ? "scaduta il" : "in scadenza il"} ${dm(inv.scad)}/${inv.scad.slice(0, 4)}.${fs.company.iban ? ` Potete saldarla con bonifico a IBAN ${fs.company.iban}.` : ""} Grazie, ${fs.company.denominazione || "LavaBNB"}`;
  const T = [["bozze", `Fine mese${drafts.length ? ` · ${drafts.length}` : ""}`], ["emesse", `Emesse · ${fs.invoices.length}`], ["solleciti", `Solleciti${due.length ? ` · ${due.length}` : ""}`], ["clienti", "Per cliente"]];
  return (
    <>
      <H t="Fatture e incassi" sub="Bozze pronte a fine mese, cronologia con PDF, solleciti dei pagamenti" />
      <Chips value={tab} onChange={setTab} items={T} />
      {!companyOk && <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2 mb-3 text-sm text-amber-900">Completa i dati della tua azienda (P.IVA, indirizzo, IBAN, logo): apri una fattura di un cliente → "Dati della tua azienda".</div>}

      {tab === "bozze" && (
        <>
          <div className="flex items-center gap-2 mb-3">
            <Btn onClick={() => setMonth(prevMonth(month))}>‹</Btn>
            <span className="font-semibold capitalize w-40 text-center">{monthOf(month)}</span>
            <Btn onClick={() => setMonth(prevMonth(month, 1))} disabled={month >= today.slice(0, 7)}>›</Btn>
            {drafts.length > 1 && <Btn pri className="ml-auto" disabled={!!busy} onClick={async () => { for (const d of drafts) if (!d.missing.length) await emit(d); }}>Emetti tutte quelle complete</Btn>}
          </div>
          {!drafts.length && <Card><div className="text-sm text-gray-500">Niente da fatturare per {monthOf(month)}: tutto già fatturato o nessuna consegna.</div></Card>}
          {drafts.length > 0 && (
            <Table>
              <thead><tr><Th>Cliente</Th><Th>Biancheria</Th><Th>Pulizie</Th><Th>Imponibile</Th><Th>Totale</Th><Th w={250}> </Th></tr></thead>
              <tbody>{drafts.map((d) => (
                <React.Fragment key={d.client.id}>
                  <tr className="hover:bg-gray-50">
                    <Td><b>{d.client.name}</b>{d.missing.length > 0 && <div className="text-[11px] text-amber-700">Mancano: {d.missing.join(", ")}</div>}</Td>
                    <Td>{d.orders.length ? `${d.orders.length} ordini` : "—"}</Td>
                    <Td>{d.cleanings.length ? `${d.cleanings.length} pulizie` : "—"}</Td>
                    <Td>{euro(d.imponibile)}</Td><Td><b>{euro(d.totale)}</b></Td>
                    <Td><span className="flex gap-2">
                      <Btn onClick={() => setOpen(open === d.client.id ? null : d.client.id)}>{open === d.client.id ? "Chiudi" : "Controlla"}</Btn>
                      <Btn onClick={() => printInvoice({ numero: "BOZZA", data: today, seller: fs.company, buyer: d.buyer, lines: d.lines, imponibile: d.imponibile, iva: d.iva, totale: d.totale }, fs.company)}>Anteprima PDF</Btn>
                      <Btn pri disabled={busy === String(d.client.id)} onClick={() => (d.missing.length ? setInvoiceFor(d.client.id) : emit(d))}>{d.missing.length ? "Completa" : "Emetti"}</Btn>
                    </span></Td>
                  </tr>
                  {open === d.client.id && (
                    <tr><td colSpan={6} className="bg-gray-50 px-4 py-3">
                      {d.lines.map((l, i) => <div key={i} className="flex justify-between text-xs py-0.5"><span>{l.descrizione}{l.quantita > 1 ? ` × ${l.quantita}` : ""}</span><span>{euro(l.totale)}</span></div>)}
                      <div className="text-[11px] text-gray-500 mt-2">Per togliere una riga o cambiare i dati del cliente usa <button className="underline" onClick={() => setInvoiceFor(d.client.id)}>Modifica nella fattura del cliente</button>.</div>
                    </td></tr>
                  )}
                </React.Fragment>
              ))}</tbody>
            </Table>
          )}
          <p className="text-xs text-gray-500 mt-3">Le bozze si preparano da sole con quello che è stato consegnato e pulito nel mese. Il numero si assegna solo quando premi Emetti.</p>
        </>
      )}

      {tab === "emesse" && (
        <Card><InvoiceHistory invoices={fs.invoices} onOpen={(inv) => setInvoiceFor(inv.clientId)} /></Card>
      )}

      {tab === "solleciti" && (
        <>
          {!due.length && <Card><div className="text-sm text-emerald-700">Nessuna fattura in scadenza nei prossimi 10 giorni.</div></Card>}
          {due.length > 0 && (
            <Table>
              <thead><tr><Th>Fattura</Th><Th>Cliente</Th><Th>Scadenza</Th><Th>Importo</Th><Th>Promemoria</Th><Th w={280}> </Th></tr></thead>
              <tbody>{due.map((inv) => {
                const c = clients.find((x) => String(x.id) === String(inv.clientId));
                const txt = remindText(inv);
                const phone = String(c?.account?.phone || "").replace(/[^0-9]/g, "");
                return (
                  <tr key={inv.id}>
                    <Td><b>{inv.numero}</b></Td><Td>{inv.buyer?.denominazione || c?.name}</Td>
                    <Td><Pill c={inv.late ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}>{inv.late ? `scaduta da ${-inv.days} gg` : inv.days === 0 ? "scade oggi" : `tra ${inv.days} gg`}</Pill></Td>
                    <Td><b>{euro(inv.totale)}</b></Td>
                    <Td className="text-xs">{inv.remindedAt ? `inviato ${new Date(inv.remindedAt).toLocaleDateString("it-IT")}` : "—"}</Td>
                    <Td><span className="flex gap-2 flex-wrap">
                      <a href={`https://wa.me/${phone}?text=${encodeURIComponent(txt)}`} target="_blank" rel="noreferrer" onClick={() => F.setInvoiceReminded(inv.id)} className="rounded-lg px-3 py-1.5 text-sm font-semibold border border-gray-300 bg-white">WhatsApp</a>
                      <a href={`mailto:${c?.account?.email || ""}?subject=${encodeURIComponent(`Promemoria fattura ${inv.numero}`)}&body=${encodeURIComponent(txt)}`} onClick={() => F.setInvoiceReminded(inv.id)} className="rounded-lg px-3 py-1.5 text-sm font-semibold border border-gray-300 bg-white">Email</a>
                      <Btn onClick={() => F.setInvoicePaid(inv.id, true)}>Pagata</Btn>
                    </span></Td>
                  </tr>
                );
              })}</tbody>
            </Table>
          )}
          <p className="text-xs text-gray-500 mt-3">{fs.company.promemoria !== false ? "10 giorni prima della scadenza il cliente riceve da solo un promemoria nell'app. Qui puoi mandargli anche un messaggio già scritto." : "Il promemoria automatico è spento (Dati della tua azienda)."}</p>
        </>
      )}

      {tab === "clienti" && (() => {
        const rows = clients.map((c) => ({ c, inv: fs.invoices.filter((i) => String(i.clientId) === String(c.id)), due: dueOf(c.id) })).filter((r) => r.inv.length || r.due);
        return (
          <Table>
            <thead><tr><Th>Cliente</Th><Th>Fatture</Th><Th>Da pagare (fatture)</Th><Th>Ordini consegnati non pagati</Th><Th w={140}> </Th></tr></thead>
            <tbody>{rows.map(({ c, inv, due: d }) => (
              <tr key={c.id} onClick={() => setSel({ k: "client", id: c.id, tab: "ordini" })} className="cursor-pointer hover:bg-gray-50">
                <Td><b>{c.name}</b></Td><Td>{inv.length}</Td>
                <Td>{euro(inv.filter((i) => !i.paidAt).reduce((t, i) => t + i.totale, 0))}</Td>
                <Td>{d ? <b>{euro(d)}</b> : "—"}</Td>
                <Td onClick={(e) => e.stopPropagation()}><Btn pri onClick={() => setInvoiceFor(c.id)}>Nuova fattura</Btn></Td>
              </tr>
            ))}</tbody>
          </Table>
        );
      })()}
    </>
  );
}

function RouteModal({ close, orders, apartments, C, deliver }) {
  const fs = F.useFatture();
  const co = fs.company || {};
  const start = [co.indirizzo, [co.cap, co.comune].filter(Boolean).join(" "), co.provincia].filter(Boolean).join(", ");
  return (
    <div className="fixed inset-0 bg-black/40 z-40 flex justify-center items-start overflow-auto py-8" onClick={close}>
      <div className="bg-white w-full max-w-md rounded-2xl p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Giro consegne">
        <div className="flex justify-between items-center mb-3"><h2 className="text-lg font-bold">Giro di oggi</h2><button onClick={close} className="text-sm text-gray-500">Chiudi ✕</button></div>
        <DeliveryRoute orders={orders} apartments={apartments} start={start || null} startLabel={start || "Lavanderia"} clientName={(id) => C(id)?.name || ""} onDelivered={(id) => deliver([id])} />
      </div>
    </div>
  );
}

// =====================================================================
// Cestino: quello che è stato eliminato resta 7 giorni e si può ripristinare
// =====================================================================
function TrashPage({ data, s, C, actions, say, audit, undo }) {
  const fs = F.useFatture();
  const tr = data.trash || {};
  const left = (at) => { const d = 7 - Math.floor((Date.now() - Date.parse(at)) / 864e5); return d <= 0 ? "si cancella oggi" : d === 1 ? "ancora 1 giorno" : `ancora ${d} giorni`; };
  const rows = [
    ...(tr.clients || []).map((c) => ({ id: `c${c.id}`, type: "Cliente", name: c.name, at: c.deletedAt, restore: () => actions.restoreItem("clients", c.id) })),
    ...(tr.addresses || []).map((a) => ({ id: `a${a.id}`, type: "Struttura", name: `${a.label || a.address} · ${C(a.clientId)?.name || ""}`, at: a.deletedAt, restore: () => actions.restoreItem("client_addresses", a.id) })),
    ...(tr.orders || []).map((o) => ({ id: `o${o.id}`, type: "Ordine", name: `#${o.id} · ${C(o.clientId)?.name || ""} · ${euro(o.total)}`, at: o.deletedAt, restore: () => actions.restoreItem("orders", o.id) })),
    ...(s.archivedCleaners || []).map((w) => ({ id: `w${w.id}`, type: "Addetta", name: w.name, at: w.archivedAt, restore: () => { const log = audit.list.find((r) => r.op === "cleaner.delete" && String(r.entityId) === String(w.id) && !r.undone); return log ? undo(log) : P.restoreCleaner(w.id, {}); } })),
    ...(fs.deleted || []).map((i) => ({ id: `f${i.id}`, type: "Fattura", name: `N. ${i.numero} · ${i.buyer?.denominazione || ""} · ${euro(i.totale)}`, at: i.deletedAt, restore: () => F.restoreInvoice(i.id) })),
  ].filter((r) => r.at).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return (
    <>
      <H t="Cestino" sub="Clienti, strutture, ordini, addette e fatture eliminate: restano qui 7 giorni, poi si cancellano per sempre" />
      {!rows.length ? <Card><div className="text-sm text-gray-500">Il cestino è vuoto.</div></Card> : (
        <Table>
          <thead><tr><Th w={110}>Tipo</Th><Th>Cosa</Th><Th w={130}>Eliminato il</Th><Th w={150}>Si cancella</Th><Th w={130}> </Th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><Td><Pill>{r.type}</Pill></Td><Td>{r.name}</Td><Td className="text-xs">{new Date(r.at).toLocaleDateString("it-IT")}</Td><Td className="text-xs text-gray-500">{left(r.at)}</Td>
              <Td><Btn onClick={async () => { const res = await r.restore(); if (res && res.ok === false) say(res.error); else say(`${r.type} ripristinato`); }}>Ripristina</Btn></Td></tr>
          ))}</tbody>
        </Table>
      )}
    </>
  );
}

// Servizi del cliente in una sola lista: accendi o spegni, e la sua app si aggiorna subito
function ServicesEditor({ c, s, setSvc, sec }) {
  const sv = s.services[c.id] || {};
  const hasListino = Object.keys(c.pricing || {}).length > 0;
  const rows = [
    ["biancheria", "Biancheria", "Ordini di biancheria dal suo listino", sec.biancheria !== false, () => setSvc(c, "sections", { ...sec, biancheria: sec.biancheria === false }, `biancheria ${sec.biancheria === false ? "attivata" : "disattivata"}`)],
    ["riepilogo", "Riepilogo spese", "Totali del mese e ordini da pagare", sec.riepilogo !== false, () => setSvc(c, "sections", { ...sec, riepilogo: sec.riepilogo === false }, `riepilogo spese ${sec.riepilogo === false ? "attivato" : "disattivato"}`)],
    ["pulizie", "Pulizie", "Calendario pulizie dalle prenotazioni", !!sv.pulizie && sec.pulizie !== false, () => { const on = !(sv.pulizie && sec.pulizie !== false); P.setService(c.id, "sections", { ...sec, pulizie: on }); setSvc(c, "pulizie", on, `pulizie ${on ? "attivate" : "disattivate"}`); }],
    ["guida", "Guida ospiti", "Pagina per gli ospiti con QR code", !!sv.guida && sec.guida !== false, () => { const on = !(sv.guida && sec.guida !== false); P.setService(c.id, "sections", { ...sec, guida: on }); setSvc(c, "guida", on, `guida ospiti ${on ? "attivata" : "disattivata"}`); }],
  ];
  return (
    <div>
      {rows.map(([k, l, d, on, toggle]) => (
        <div key={k} className="flex justify-between items-center gap-3 py-2.5 border-t border-gray-100 first:border-0" data-service={k}>
          <span><span className="block text-sm font-semibold text-gray-900">{l}</span><span className="block text-[11px] text-gray-500">{d}{k === "biancheria" && on && !hasListino ? " · manca il listino" : ""}</span></span>
          <Sw on={on} label={l} onClick={toggle} />
        </div>
      ))}
      {(() => {
        const kit = P.kitOf(s, c.id);
        const n = (kit && kit.target) || 4;
        const setN = (v) => { const t = Math.max(1, Math.min(20, v)); P.setKitSettings(c.id, { ...(kit || {}), target: t }); };
        return (
          <div className="flex justify-between items-center gap-3 py-2.5 border-t border-gray-100" data-service="kit">
            <span><span className="block text-sm font-semibold text-gray-900">Kit da tenere in casa</span><span className="block text-[11px] text-gray-500">Numero massimo di cambi completi dal cliente{kit && Object.keys(kit.comp || {}).length ? "" : " · composizione nella scheda Kit"}</span></span>
            <span className="flex items-center gap-1.5">
              <button onClick={() => setN(n - 1)} className="w-7 h-7 rounded-full border border-gray-300 text-sm" aria-label="Un kit in meno">−</button>
              <b className="w-6 text-center" data-kit-target>{n}</b>
              <button onClick={() => setN(n + 1)} className="w-7 h-7 rounded-full border border-gray-300 text-sm" aria-label="Un kit in più">+</button>
            </span>
          </div>
        );
      })()}
      {sv.pulizie && sec.pulizie !== false && (
        <div className="flex justify-between items-center py-2.5 border-t border-gray-100 text-sm">
          <span><span className="block font-semibold text-gray-900">Pulizie gestite da</span><span className="block text-[11px] text-gray-500">Host: assegna lui le sue addette</span></span>
          <select value={P.modeOf(s, c.id)} onChange={(e) => setSvc(c, "mode", e.target.value, `pulizie gestite da ${e.target.value === "host" ? "host" : "lavanderia"}`)} className="border border-gray-300 rounded-lg px-2 py-1 text-sm bg-white"><option value="lavanderia">Lavanderia</option><option value="host">Host</option></select>
        </div>
      )}
    </div>
  );
}

// =====================================================================
// Listino del cliente: solo quello che ha, senza doppioni né righe vuote
// =====================================================================
const byCat = (a, b) => String(a.category || "").localeCompare(String(b.category || "")) || a.name.localeCompare(b.name);
function ClientListino({ c, catalog, setPrice, go }) {
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState("");
  const [price, setPriceIn] = useState("");
  const mine = catalog.filter((it) => c.pricing[it.id] !== undefined).sort(byCat);
  const names = new Set(mine.map((it) => it.name.trim().toLowerCase()));
  // articoli che si possono aggiungere: generali (o creati per lui), un nome una volta sola
  const seen = new Set();
  const avail = catalog
    .filter((it) => (!it.clientId || String(it.clientId) === String(c.id)) && c.pricing[it.id] === undefined)
    .sort((a, b) => (a.clientId ? 1 : 0) - (b.clientId ? 1 : 0) || byCat(a, b))
    .filter((it) => { const k = it.name.trim().toLowerCase(); if (names.has(k) || seen.has(k)) return false; seen.add(k); return true; })
    .sort(byCat);
  const it = avail.find((x) => String(x.id) === pick);
  return (
    <div>
      {!mine.length && <p className="text-sm text-gray-500 mb-2">Nessun articolo nel listino di {c.name}.</p>}
      {mine.map((x) => (
        <div key={x.id} className="flex items-center gap-2 py-2 border-t border-gray-100 first:border-0" data-listino-row>
          <span className="flex-1 min-w-0"><span className="block text-sm font-semibold text-gray-900 truncate">{x.name}</span><span className="block text-[11px] text-gray-400">{x.category}{x.weightKg ? ` · ${String(x.weightKg).replace(".", ",")} kg` : ""}</span></span>
          <span className="flex items-center gap-1"><input type="number" step="0.01" min="0" defaultValue={c.pricing[x.id]} onBlur={(e) => { const v = e.target.value; if (v === "" || Number(v) === c.pricing[x.id]) return; setPrice(c, x, v); }} className="border border-gray-300 rounded-lg px-2 py-1 text-sm w-20 text-right" aria-label={`Prezzo ${x.name}`} /><span className="text-xs text-gray-500">€</span></span>
          <button onClick={() => window.confirm(`Togliere ${x.name} dal listino di ${c.name}?`) && setPrice(c, x, "")} className="w-7 h-7 rounded-full border border-gray-200 text-gray-500 text-sm" aria-label={`Togli ${x.name}`}>×</button>
        </div>
      ))}
      {adding ? (
        <div className="border border-gray-900 rounded-xl p-3 mt-3">
          <div className="text-sm font-bold mb-2">Aggiungi al listino</div>
          <select value={pick} onChange={(e) => { setPick(e.target.value); const x = avail.find((a) => String(a.id) === e.target.value); setPriceIn(x && x.price != null ? String(x.price) : ""); }} className={`${inp} mb-2`} aria-label="Articolo da aggiungere">
            <option value="">Scegli dal listino generale…</option>
            {avail.map((x) => <option key={x.id} value={x.id}>{x.category ? `${x.category} · ` : ""}{x.name}{x.price != null ? ` (${euro(x.price)})` : ""}</option>)}
          </select>
          {it && <div className="flex items-center gap-2 mb-2"><span className="text-xs text-gray-500 flex-1">Prezzo per {c.name}</span><input type="number" step="0.01" min="0" value={price} onChange={(e) => setPriceIn(e.target.value)} className="border border-gray-300 rounded-lg px-2 py-1 text-sm w-24 text-right" aria-label="Prezzo per il cliente" /><span className="text-xs">€</span></div>}
          <div className="flex gap-2"><Btn onClick={() => { setAdding(false); setPick(""); }}>Annulla</Btn><Btn pri disabled={!it || price === ""} onClick={() => { setPrice(c, it, price); setAdding(false); setPick(""); }}>Aggiungi</Btn></div>
          <button onClick={() => go("listino")} className="text-[11px] text-blue-700 font-semibold mt-2">Manca un articolo? Crealo nel Listino prezzi</button>
        </div>
      ) : <Btn pri className="mt-3" onClick={() => setAdding(true)} disabled={!avail.length}>+ Aggiungi al listino</Btn>}
      {!avail.length && !adding && <p className="text-[11px] text-gray-400 mt-1">Ha già tutti gli articoli del listino generale.</p>}
    </div>
  );
}

// =====================================================================
// Listino prezzi generale: tutto quello che offri, con peso, prezzo base e note
// =====================================================================
function CatalogPage({ data, clients, actions, say, record }) {
  const catalog = data.catalog || [];
  const general = catalog.filter((it) => !it.clientId).sort(byCat);
  const custom = catalog.filter((it) => it.clientId).sort(byCat);
  const cats = [...new Set(catalog.map((it) => it.category).filter(Boolean))].sort();
  const [form, setForm] = useState(null);
  const [assign, setAssign] = useState(null); // {id, sel:{clientId:price}}
  const [q, setQ] = useState("");
  const usedBy = (it) => clients.filter((c) => c.pricing[it.id] !== undefined);
  const upd = async (it, fields, label) => {
    const r = await actions.updateCatalogItem(it.id, fields);
    if (r && r.ok === false) return say(r.error);
    record({ entity: "listino", entityId: it.id, label: `Listino: ${it.name} · ${label}`, op: "catalog.update" });
  };
  const create = async () => {
    if (!form.name?.trim() || !form.category?.trim()) return say("Scrivi nome e categoria");
    const r = await actions.createCatalogItem(form);
    if (r && r.ok === false) return say(r.error);
    record({ entity: "listino", entityId: r.id || "", label: `Listino: nuovo articolo ${form.name}`, op: "catalog.create" });
    setForm(null);
  };
  const del = async (it) => {
    const n = usedBy(it).length;
    if (!window.confirm(`Eliminare "${it.name}" dal listino?${n ? ` È nel listino di ${n} clienti: verrà tolto anche a loro.` : ""}`)) return;
    const r = await actions.deleteCatalogItem(it.id);
    if (r && r.ok === false) say(r.ok === false && /foreign|violates/i.test(r.error) ? "È già stato usato in ordini: non si può eliminare." : r.error);
  };
  const shown = general.filter((it) => !q || `${it.name} ${it.category}`.toLowerCase().includes(q.toLowerCase()));
  const groups = [...new Set(shown.map((it) => it.category || "Altro"))];
  const cell = "border border-transparent hover:border-gray-300 focus:border-gray-400 rounded-md px-1.5 py-1 text-sm bg-transparent";
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <H t="Listino prezzi" sub="Tutto quello che offri: peso, prezzo base e note. Il prezzo base è solo il punto di partenza: ogni cliente ha il suo prezzo, e cambiarlo qui non tocca quelli già dati." />
        <Btn pri onClick={() => setForm({ category: cats[0] || "", weightKg: "", price: "" })}>+ Nuovo articolo</Btn>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Cerca tra ${general.length} articoli`} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-72 mb-3" />
      {form && (
        <div className="bg-white border border-gray-900 rounded-xl p-4 mb-4 grid grid-cols-[2fr_1.4fr_0.8fr_0.8fr_2fr_auto] gap-2 items-end" data-new-item>
          <label className="text-xs text-gray-500">Nome *<input value={form.name || ""} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inp} aria-label="Nome articolo" /></label>
          <label className="text-xs text-gray-500">Categoria *<input list="cats" value={form.category || ""} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inp} aria-label="Categoria" /><datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></label>
          <label className="text-xs text-gray-500">Peso kg<input type="number" step="0.01" min="0" value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} className={inp} aria-label="Peso" /></label>
          <label className="text-xs text-gray-500">Prezzo base €<input type="number" step="0.01" min="0" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className={inp} aria-label="Prezzo base" /></label>
          <label className="text-xs text-gray-500">Note<input value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="es. 240×280, cotone" className={inp} aria-label="Note" /></label>
          <span className="flex gap-2"><Btn onClick={() => setForm(null)}>Annulla</Btn><Btn pri onClick={create}>Salva</Btn></span>
        </div>
      )}
      <Table>
        <thead><tr><Th>Articolo</Th><Th w={90}>Peso kg</Th><Th w={110}>Prezzo base</Th><Th>Note</Th><Th w={110}>Clienti</Th><Th w={230}> </Th></tr></thead>
        <tbody>{groups.map((g) => (
          <React.Fragment key={g}>
            <tr><td colSpan={6} className="bg-gray-50 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-500">{g}</td></tr>
            {shown.filter((it) => (it.category || "Altro") === g).map((it) => {
              const users = usedBy(it);
              return (
                <React.Fragment key={it.id}>
                  <tr data-catalog-row>
                    <Td><input defaultValue={it.name} onBlur={(e) => e.target.value.trim() && e.target.value !== it.name && upd(it, { name: e.target.value.trim() }, `nome → ${e.target.value}`)} className={`${cell} font-semibold w-full`} aria-label={`Nome ${it.name}`} /></Td>
                    <Td><input type="number" step="0.01" min="0" defaultValue={it.weightKg || ""} onBlur={(e) => Number(e.target.value) !== it.weightKg && upd(it, { weightKg: e.target.value }, `peso → ${e.target.value} kg`)} className={`${cell} w-20`} aria-label={`Peso ${it.name}`} /></Td>
                    <Td><input type="number" step="0.01" min="0" defaultValue={it.price ?? ""} placeholder="—" onBlur={(e) => String(e.target.value) !== String(it.price ?? "") && upd(it, { price: e.target.value }, `prezzo base → ${e.target.value ? euro(e.target.value) : "nessuno"}`)} className={`${cell} w-24`} aria-label={`Prezzo base ${it.name}`} /></Td>
                    <Td><input defaultValue={it.description || ""} placeholder="—" onBlur={(e) => e.target.value !== (it.description || "") && upd(it, { description: e.target.value }, "note")} className={`${cell} w-full`} aria-label={`Note ${it.name}`} /></Td>
                    <Td className="text-xs">{users.length ? `${users.length} ${users.length === 1 ? "cliente" : "clienti"}` : <span className="text-gray-400">nessuno</span>}</Td>
                    <Td><span className="flex gap-2 items-center whitespace-nowrap"><Btn onClick={() => setAssign(assign && assign.id === it.id ? null : { id: it.id, sel: {} })}>Prezzi clienti</Btn><button onClick={() => del(it)} className="text-xs text-rose-600 font-semibold">Elimina</button></span></Td>
                  </tr>
                  {assign && assign.id === it.id && (
                    <tr><td colSpan={6} className="bg-gray-50 px-4 py-3">
                      <div className="text-xs font-bold text-gray-600 mb-1">"{it.name}": prezzo di ogni cliente</div>
                      <div className="text-[11px] text-gray-500 mb-2">Spunta i clienti a cui aggiungerlo. Per chi lo ha già puoi cambiare il suo prezzo. Il prezzo base non cambia i prezzi dei clienti.</div>
                      <div className="grid grid-cols-3 gap-2">
                        {clients.map((c) => {
                          const has = c.pricing[it.id] !== undefined;
                          const on = assign.sel[c.id] !== undefined;
                          return (
                            <label key={c.id} className={`flex items-center gap-2 border rounded-lg px-2 py-1.5 text-sm bg-white ${has ? "opacity-60" : ""}`}>
                              <input type="checkbox" disabled={has} checked={has || on} onChange={(e) => { const sel = { ...assign.sel }; if (e.target.checked) sel[c.id] = it.price ?? ""; else delete sel[c.id]; setAssign({ ...assign, sel }); }} aria-label={`Aggiungi a ${c.name}`} />
                              <span className="flex-1 truncate">{c.name}</span>
                              {has ? <span className="flex items-center gap-1"><input type="number" step="0.01" min="0" defaultValue={c.pricing[it.id]} onBlur={async (e) => { const v = e.target.value; if (v === "" || Number(v) === c.pricing[it.id]) return; await actions.setClientPrice(c.id, it.id, Number(v)); record({ entity: "cliente", entityId: c.id, label: `${c.name}: ${it.name} → ${euro(v)}`, op: "client.price", before: { itemId: it.id, price: c.pricing[it.id] } }); }} className="border border-gray-300 rounded px-1 py-0.5 text-xs w-16 text-right" aria-label={`Prezzo di ${c.name}`} /><span className="text-xs">€</span></span> : on && <input type="number" step="0.01" min="0" value={assign.sel[c.id]} onChange={(e) => setAssign({ ...assign, sel: { ...assign.sel, [c.id]: e.target.value } })} className="border border-gray-300 rounded px-1 py-0.5 text-xs w-16 text-right" aria-label={`Prezzo per ${c.name}`} />}
                            </label>
                          );
                        })}
                      </div>
                      <div className="flex gap-2 mt-3">
                        <Btn onClick={() => setAssign(null)}>Annulla</Btn>
                        <Btn pri disabled={!Object.keys(assign.sel).length || Object.values(assign.sel).some((v) => v === "")} onClick={async () => {
                          for (const [cid, pr] of Object.entries(assign.sel)) await actions.setClientPrice(clients.find((c) => String(c.id) === String(cid)).id, it.id, Number(pr));
                          record({ entity: "listino", entityId: it.id, label: `${it.name} aggiunto al listino di ${Object.keys(assign.sel).length} clienti`, op: "catalog.assign" });
                          setAssign(null); say("Aggiunto ai clienti scelti");
                        }}>Aggiungi ai clienti scelti</Btn>
                      </div>
                    </td></tr>
                  )}
                </React.Fragment>
              );
            })}
          </React.Fragment>
        ))}</tbody>
      </Table>
      {custom.length > 0 && (
        <div className="mt-6">
          <div className="text-sm font-bold text-gray-700 mb-1">Articoli creati per un solo cliente</div>
          <p className="text-xs text-gray-500 mb-2">Se ti serve per altri clienti, rendilo generale: resta anche nel listino di chi lo ha già.</p>
          <Table>
            <thead><tr><Th>Articolo</Th><Th>Cliente</Th><Th w={90}>Peso kg</Th><Th w={260}> </Th></tr></thead>
            <tbody>{custom.map((it) => {
              const dup = general.find((g) => g.name.trim().toLowerCase() === it.name.trim().toLowerCase());
              return (
                <tr key={it.id}><Td><b>{it.name}</b> <span className="text-[11px] text-gray-400">{it.category}</span>{dup && <div className="text-[11px] text-amber-700">Esiste già uguale nel listino generale</div>}</Td><Td>{clients.find((c) => String(c.id) === String(it.clientId))?.name || "—"}</Td><Td>{it.weightKg || "—"}</Td>
                  <Td><Btn onClick={() => upd(it, { clientId: null }, "reso generale")}>Rendi generale</Btn></Td></tr>
              );
            })}</tbody>
          </Table>
        </div>
      )}
    </>
  );
}
