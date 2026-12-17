import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft, ChevronRight, Star, Sparkles, BookOpen, Camera, Clock, Check, Plus, X, Trash2,
  Pencil, RefreshCw, KeyRound, Wifi, Thermometer, Car, Utensils, Phone, Search, QrCode, Heart,
  MapPin, ExternalLink, Lock, LogOut, User, CalendarDays, Gift, Info, Send, Link, Shirt, Bell, FileText,
  AlertTriangle, LocateFixed, Package, Minus, MessageSquare,
} from "lucide-react";
import * as P from "./pulizieStore";
import { logChange } from "../crm/audit";
import { Coach } from "../help/Onboarding";
import { qrSvg } from "./qr";

// ---------- helper ----------
const GIORNI = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
function dayLabel(iso) {
  const t = P.todayISO();
  const d = new Date(iso + "T00:00:00");
  const diff = Math.round((d - new Date(t + "T00:00:00")) / 864e5);
  if (diff === 0) return "Oggi";
  if (diff === 1) return "Domani";
  if (diff === -1) return "Ieri";
  return `${GIORNI[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
}
const fmtAvg = (n) => n.toFixed(1).replace(".", ",");
function initials(name) {
  return name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
}
export function guestUrl(apartmentId) {
  const origin = typeof window !== "undefined" && window.location.protocol.startsWith("http") ? window.location.origin : "https://lavabnb.vercel.app";
  return `${origin}/?guida=${apartmentId}`;
}
export function tipsUrl(apartmentId) {
  return `${guestUrl(apartmentId)}&pagina=mance`;
}
function openGuest(apartmentId, page) {
  if (window.__lavabnbOpenGuest) return window.__lavabnbOpenGuest(apartmentId, page);
  window.open(page ? tipsUrl(apartmentId) : guestUrl(apartmentId), "_blank");
}

function Header({ title, subtitle, onBack, right }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        {onBack ? (
          <button onClick={onBack} className="flex items-center gap-2 text-gray-900 mb-1">
            <ChevronLeft size={22} />
            <span className="text-2xl font-bold">{title}</span>
          </button>
        ) : (
          <h2 className="text-2xl font-bold text-gray-900">{title}</h2>
        )}
        {subtitle && <p className="text-gray-500 text-sm mt-1">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}
function Tabs({ items, active, onChange }) {
  return (
    <div className="flex gap-2 mb-4 overflow-x-auto no-scrollbar">
      {items.map((t) => (
        <button
          key={t.key}
          onClick={() => onChange(t.key)}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold border ${
            active === t.key ? "bg-gray-900 text-white border-gray-900" : "border-gray-200 text-gray-600"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
function Toggle({ on, onChange }) {
  return (
    <button
      onClick={() => onChange(!on)}
      className={`w-11 h-6 rounded-full relative transition-colors shrink-0 ${on ? "bg-gray-900" : "bg-gray-300"}`}
      aria-pressed={on}
    >
      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}
function Stars({ value, onChange, size = 30 }) {
  return (
    <div className="flex justify-center gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} onClick={() => onChange && onChange(n)} aria-label={`${n} stelle`} disabled={!onChange}>
          <Star size={size} className={n <= value ? "text-amber-400 fill-amber-400" : "text-gray-300"} />
        </button>
      ))}
    </div>
  );
}
function Avatar({ name, size = "w-10 h-10 text-sm" }) {
  return (
    <div className={`${size} rounded-full bg-emerald-50 text-emerald-700 font-bold flex items-center justify-center shrink-0`}>
      {initials(name)}
    </div>
  );
}
const STATUS_BADGE = {
  da_assegnare: { label: "Da assegnare", cls: "bg-rose-50 text-rose-700" },
  da_confermare: { label: "Data bloccata: da confermare", cls: "bg-amber-50 text-amber-800" },
  assegnata: { label: "Assegnata", cls: "bg-blue-50 text-blue-700" },
  fatta: { label: "Fatta", cls: "bg-gray-100 text-gray-600" },
  annullata: { label: "Annullata", cls: "bg-gray-100 text-gray-500 line-through" },
  da_valutare: { label: "Da valutare", cls: "bg-amber-50 text-amber-700" },
};
function Badge({ kind }) {
  const b = STATUS_BADGE[kind];
  return <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${b.cls}`}>{b.label}</span>;
}
function badgeKind(c) {
  return c.status;
}
function Input(props) {
  return <input {...props} className={`w-full border border-gray-300 rounded-lg px-3 py-2 text-sm ${props.className || ""}`} />;
}
function TextArea(props) {
  return <textarea {...props} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm min-h-[80px]" />;
}
function Card({ children, className = "", onClick }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={`w-full text-left border border-gray-200 rounded-2xl p-4 mb-3 ${className}`}>
      {children}
    </Tag>
  );
}
function QrBox({ url, title, subtitle }) {
  const svg = useMemo(() => qrSvg(url, 168), [url]);
  const download = () => {
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/\s+/g, "-").toLowerCase()}.svg`;
    a.click();
  };
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-3 text-center">
      <div className="font-bold text-gray-900">{title}</div>
      <p className="text-xs text-gray-500 mb-3">{subtitle}</p>
      <div className="flex justify-center" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="text-[11px] text-gray-400 break-all mt-2">{url}</p>
      <button onClick={download} className="mt-3 text-xs font-semibold border border-gray-300 rounded-full px-4 py-1.5">
        Scarica per la stampa
      </button>
    </div>
  );
}

// =====================================================================
// LAVANDERIA: sblocco servizi per il singolo cliente
// =====================================================================

// =====================================================================
// Ospiti, kit, posizione, resoconto dell'addetta (usati in tutte le interfacce)
// =====================================================================
const nameOf = (kit, id) => (kit?.comp?.[id]?.name) || `Capo ${id}`;
// Riga breve per i calendari: ospiti e letti da preparare
function guestsKitsText(c, apt, kit) {
  const r = c.report || {};
  const n = c.next || {};
  if (n.set && c.status !== "fatta") {
    if (!n.arrival) return "Nessun arrivo dopo (per ora)";
    const when = n.arrival === c.date ? "arrivo stesso giorno" : `arrivo ${dayShort(n.arrival)}`;
    if (n.blocked || !n.guests) return `${when} · data bloccata?`;
    return `Prepara ${n.guests} ospiti · ${when} · ${n.nights} nott${n.nights === 1 ? "e" : "i"}`;
  }
  const b = r.beds || P.bedsFor(c.guests, P.bedsOf(apt), kit ? kit.oddExtra : true);
  if (!c.guests && !r.beds) return "Ospiti non indicati";
  const letti = b ? [b.d ? `${b.d} matr.` : "", b.s ? `${b.s} sing.` : ""].filter(Boolean).join(" + ") : "";
  return [c.guests ? `${c.guests} ospiti` : "", letti ? `letti: ${letti}` : ""].filter(Boolean).join(" · ");
}
// Ospiti, letti da preparare e pezzi di biancheria (scheda pulizia, in tutte le interfacce)
function BedsBox({ c, apt }) {
  const s = P.usePulizie();
  const kit = P.kitOf(s, apt.clientId);
  const beds = P.bedsOf(apt);
  const r = c.report || {};
  const b = r.beds || P.bedsFor(c.guests, beds, kit ? kit.oddExtra : true);
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-3">
      <div className="flex items-center gap-4">
        {!(c.next || {}).set && <div className="flex-1"><div className="text-[11px] text-gray-500">Ospiti da preparare</div><div className="text-xl font-bold text-gray-900">{c.guests || "—"}</div></div>}
        <div className="flex-[2]">
          <div className="text-[11px] text-gray-500">{c.status === "fatta" && r.beds ? "Letti preparati" : "Letti da preparare"}</div>
          <div className="text-base font-bold text-gray-900">{b ? [b.d ? `${b.d} matrimoniale${b.d > 1 ? "i" : ""}` : "", b.s ? `${b.s} singol${b.s > 1 ? "i" : "o"}` : ""].filter(Boolean).join(" + ") || "—" : "—"}</div>
        </div>
      </div>
      {!beds && <p className="text-[11px] text-amber-700 mt-2">Letti dell'appartamento non ancora inseriti dall'host.</p>}
      {beds && c.guests % 2 === 1 && (kit ? kit.oddExtra !== false : true) && !r.beds && <p className="text-[11px] text-amber-700 mt-2">{c.guests} ospiti (numero dispari): si prepara anche un letto in più, per sicurezza.</p>}
      {b?.over && <p className="text-[11px] text-rose-700 mt-2">Più ospiti ({c.guests}) dei posti letto ({b.cap}): verifica con l'host (divano letto?).</p>}
      {!c.guests && !r.beds && <p className="text-[11px] text-gray-500 mt-2">Ospiti della prossima prenotazione non indicati: l'addetta indica i letti preparati alla fine.</p>}
    </div>
  );
}
function MapLink({ apt }) {
  const href = P.mapsHref(apt);
  if (!href) {
    return (
      <div className="border border-dashed border-gray-300 rounded-2xl p-4 mb-3 flex items-center gap-3 text-sm text-gray-500">
        <MapPin size={18} /> Posizione non inserita: va aggiunta nelle impostazioni dell'appartamento.
      </div>
    );
  }
  const gps = apt.info && apt.info.lat != null && apt.info.lat !== "";
  return (
    <a href={href} target="_blank" rel="noreferrer" className="border border-gray-200 rounded-2xl p-4 mb-3 flex items-center gap-3">
      <MapPin size={18} className="text-gray-700" />
      <div className="flex-1 min-w-0">
        <div className="text-sm text-gray-800 truncate">{apt.address || "Apri la posizione"}</div>
        <div className="text-[11px] text-gray-500">{gps ? "Punto esatto sulla mappa" : apt.info?.mapUrl ? "Link di Google Maps" : "Posizione dall'indirizzo"}</div>
      </div>
      <ExternalLink size={15} className="text-gray-400" />
    </a>
  );
}
// Resoconto a fine pulizia: ore a forfait + straordinario motivato + danni
function ReportBox({ c, apt, forHost }) {
  const s = P.usePulizie();
  if (c.status !== "fatta") return null;
  const r = c.report || {};
  const flat = P.flatMin(apt);
  const who = s.cleaners.find((x) => x.id === (r.by || c.cleanerId))?.name || "L'addetta";
  return (
    <div className={`rounded-2xl p-4 mb-3 border ${r.extraMin || r.damages ? "border-amber-300 bg-amber-50" : "border-gray-200"}`}>
      <div className="text-sm font-bold text-gray-900 mb-1 flex items-center gap-2"><Check size={15} className="text-emerald-600" /> Pulizia completata</div>
      {!forHost && <div className="text-sm text-gray-700">Ore: <b>{flat != null ? P.hm(flat) : "forfait non impostato"}</b>{r.extraMin ? <> + <b>{P.hm(r.extraMin)} extra</b></> : null}</div>}
      {r.extraMin ? <div className="text-sm text-gray-800 mt-1"><b>Straordinario:</b> {r.extraNote || "—"}{forHost ? ` (${P.hm(r.extraMin)})` : ""}</div> : null}
      {r.damages ? <div className="text-sm text-rose-800 mt-1 flex gap-1.5"><AlertTriangle size={15} className="shrink-0 mt-0.5" /><span><b>Danni/problemi:</b> {r.damages}</span></div> : null}
      <div className="text-[11px] text-gray-500 mt-1">{r.manual ? `Segnata fatta dalla lavanderia · ${r.doneBy || who}` : `Segnalato da ${who}`}</div>
      {forHost && (r.extraMin || r.damages) ? <p className="text-[11px] text-amber-800 mt-2">Se vuoi, puoi addebitare questi costi all'ospite.</p> : null}
    </div>
  );
}
// Inventario pezzo per pezzo di quello che c'è in casa
function InventorySheet({ apt, byName, onClose }) {
  const s = P.usePulizie();
  const st = P.kitStatus(s, apt);
  const kit = P.kitOf(s, apt.clientId);
  const ids = Object.keys(st.full || {});
  const [f, setF] = useState(() => Object.fromEntries(ids.map((id) => [id, ""])));
  const [err, setErr] = useState("");
  const save = () => {
    if (ids.some((id) => f[id] === "")) return setErr("Inserisci tutti i numeri (anche 0).");
    P.saveInventory(apt.id, Object.fromEntries(ids.map((id) => [id, Number(f[id]) || 0])), byName);
    onClose();
  };
  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-end justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-md rounded-t-3xl p-5 max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="text-lg font-bold text-gray-900">Inventario biancheria</div>
        <p className="text-xs text-gray-500 mb-3">{apt.name} · conta i pezzi puliti presenti in casa (non quelli sporchi da ritirare).</p>
        {ids.map((id) => (
          <div key={id} className="flex items-center gap-3 py-2 border-t border-gray-100">
            <div className="flex-1 text-sm text-gray-900">{nameOf(kit, id)}<div className="text-[11px] text-gray-400">servono {(kit.target || 4) * st.full[id]} per {kit.target || 4} kit</div></div>
            <input type="number" min="0" inputMode="numeric" value={f[id]} onChange={(e) => { setF({ ...f, [id]: e.target.value }); setErr(""); }} className="w-20 text-center text-lg font-bold border border-gray-300 rounded-lg py-1.5" aria-label={nameOf(kit, id)} />
          </div>
        ))}
        {err && <p className="text-sm text-rose-600 mt-2">{err}</p>}
        <p className="text-[11px] text-gray-500 mt-2">Quello che manca per arrivare a {kit.target || 4} kit viene preparato dalla lavanderia e consegnato al prossimo check-out.</p>
        <div className="flex gap-2 mt-4">
          <button onClick={onClose} className="flex-1 border border-gray-300 rounded-xl py-3 text-sm font-semibold">Annulla</button>
          <button onClick={save} className="flex-1 bg-gray-900 text-white rounded-xl py-3 text-sm font-bold">Salva inventario</button>
        </div>
      </div>
    </div>
  );
}
// Kit in casa del cliente: scorta, previsione, inventario e consegna programmata
function KitPanel({ apt, byName, admin, onCreateOrder }) {
  const s = P.usePulizie();
  const [inv, setInv] = useState(false);
  const [showPieces, setShowPieces] = useState(false);
  if (s.needsSqlV3) return null;
  const st = P.kitStatus(s, apt);
  const kit = P.kitOf(s, apt.clientId);
  if (!st.ready) {
    return (
      <div className="border border-dashed border-gray-300 rounded-2xl p-4 mb-3 text-sm text-gray-500 flex gap-2">
        <Package size={16} className="shrink-0 mt-0.5" />
        <span>Kit in casa: {st.missingBeds ? "mancano i letti dell'appartamento" : "la lavanderia deve impostare il kit del cliente"}.</span>
      </div>
    );
  }
  const k = st.kits;
  const req = st.request;
  const reqPieces = req ? Object.values(req.items || {}).reduce((t, x) => t + x, 0) : 0;
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-3">
      <div className="flex items-center justify-between">
        <div className="text-sm font-bold text-gray-900 flex items-center gap-2"><Package size={15} /> Kit puliti in casa</div>
        <div className={`text-xl font-bold ${k != null && k <= 1 ? "text-rose-600" : "text-gray-900"}`}>{k == null ? "—" : `${Math.max(0, Math.floor(k * 10) / 10).toString().replace(".", ",")} / ${kit.target || 4}`}</div>
      </div>
      <p className="text-[11px] text-gray-500 mt-1">
        {st.inventory ? `Ultimo inventario il ${new Date(st.inventory.at).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" })} (${st.inventory.by})` : "Nessun inventario: il primo va fatto alla prossima pulizia."}
        {st.known && st.forecast.length ? ` · copre ${st.covered} delle prossime ${st.forecast.length} pulizie` : ""}
      </p>
      {st.lowAt && !req && <p className="text-[11px] text-amber-800 mt-1">Inventario richiesto alla pulizia di {dayLabel(st.lowAt.date).toLowerCase()}.</p>}
      {st.unknown > 0 && <p className="text-[11px] text-amber-700 mt-1">{st.unknown} pulizie senza letti indicati: il conto può essere sfasato fino al prossimo inventario.</p>}
      {req && (
        <div className="mt-3 border border-blue-200 bg-blue-50 rounded-xl p-3">
          <div className="text-sm font-bold text-blue-900">Consegna da fare{req.due ? ` entro ${dayLabel(req.due)}` : ""} · {reqPieces} pezzi</div>
          <div className="text-xs text-blue-900 mt-1">{Object.entries(req.items).map(([id, n]) => `${n} ${nameOf(kit, id)}`).join(", ")}</div>
          {admin && (
            <div className="flex gap-2 mt-2">
              {onCreateOrder && <button onClick={() => onCreateOrder({ clientId: apt.clientId, addressId: apt.addressId, items: req.items, date: req.due, note: `Kit pulizie ${apt.name}` })} className="flex-1 bg-gray-900 text-white rounded-lg py-2 text-xs font-bold">Crea ordine biancheria</button>}
              <button onClick={() => P.markKitDelivered(req.id)} className="flex-1 border border-gray-300 bg-white rounded-lg py-2 text-xs font-bold text-gray-800">Segna consegnato</button>
            </div>
          )}
        </div>
      )}
      {admin && st.known && (
        <button onClick={() => setShowPieces(!showPieces)} className="text-xs font-semibold text-gray-600 mt-3">{showPieces ? "Nascondi pezzi" : "Vedi pezzo per pezzo"}</button>
      )}
      {showPieces && (
        <div className="mt-2 space-y-1">
          {Object.keys(st.full).map((id) => (
            <div key={id} className="text-xs flex justify-between text-gray-700"><span>{nameOf(kit, id)}</span><span><b className={st.stock[id] < st.full[id] ? "text-rose-600" : ""}>{Math.max(0, st.stock[id])}</b> / {(kit.target || 4) * st.full[id]}</span></div>
          ))}
        </div>
      )}
      <button onClick={() => setInv(true)} className="w-full mt-3 border border-gray-300 rounded-xl py-2 text-sm font-semibold text-gray-800">Fai inventario pezzo per pezzo</button>
      {inv && <InventorySheet apt={apt} byName={byName} onClose={() => setInv(false)} />}
    </div>
  );
}
// Promemoria per l'addetta scritti dall'host: compaiono nella checklist di ogni pulizia di questo appartamento
const TASK_IDEAS = ["Lasciare 2 capsule caffè per ospite", "Controllare la lavastoviglie vuota", "Chiudere le finestre e abbassare le tapparelle", "Rimettere le chiavi nella cassetta", "Foto del bagno finito nel gruppo"];
function HostTasksEditor({ apt }) {
  const tasks = (apt.info && apt.info.tasks) || [];
  const [txt, setTxt] = useState("");
  const save = (list) => P.updateApartment(apt.id, { info: { ...(apt.info || {}), tasks: list } });
  const add = (t) => { const v = String(t || "").trim(); if (!v || tasks.includes(v)) return; save([...tasks, v]); setTxt(""); };
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-4" data-tour="tasks">
      <div className="text-sm font-bold text-gray-900">Promemoria per l'addetta</div>
      <p className="text-xs text-gray-500 mb-2">Cose da non dimenticare in questo appartamento: l'addetta le spunta prima di chiudere la pulizia.</p>
      {tasks.map((t, i) => (
        <div key={i} className="flex items-center justify-between gap-2 py-1.5 border-t border-gray-100 first:border-0">
          <span className="text-sm text-gray-800">{t}</span>
          <button onClick={() => save(tasks.filter((_, k) => k !== i))} className="w-7 h-7 rounded-full border border-gray-200 flex items-center justify-center shrink-0" aria-label={`Togli ${t}`}><X size={13} /></button>
        </div>
      ))}
      <div className="flex gap-2 mt-2">
        <input value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add(txt)} placeholder="Es. lasciare 2 capsule caffè" className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm" aria-label="Nuovo promemoria" />
        <button onClick={() => add(txt)} className="bg-gray-900 text-white rounded-lg px-3 text-sm font-bold">Aggiungi</button>
      </div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        {TASK_IDEAS.filter((t) => !tasks.includes(t)).slice(0, 4).map((t) => (
          <button key={t} onClick={() => add(t)} className="text-[11px] border border-dashed border-gray-300 rounded-full px-2.5 py-1 text-gray-600">+ {t}</button>
        ))}
      </div>
    </div>
  );
}
// Letti dell'appartamento (li inserisce l'host, servono per calcolare la biancheria)
function BedsEditor({ apt, compact }) {
  const b = P.bedsOf(apt) || { double: 0, single: 0 };
  const set = (k, v) => P.setBeds(apt.id, { ...(apt.info?.beds || {}), ...b, [k]: Math.max(0, v), ...(compact ? {} : { confirmed: true }) });
  const Row = ({ k, label }) => (
    <div className="flex items-center justify-between py-1">
      <span className="text-sm text-gray-800">{label}</span>
      <span className="flex items-center gap-2">
        <button onClick={() => set(k, b[k] - 1)} className="w-8 h-8 rounded-full border border-gray-300 flex items-center justify-center" aria-label={`Meno ${label}`}><Minus size={14} /></button>
        <span className="w-6 text-center font-bold">{b[k]}</span>
        <button onClick={() => set(k, b[k] + 1)} className="w-8 h-8 rounded-full border border-gray-300 flex items-center justify-center" aria-label={`Più ${label}`}><Plus size={14} /></button>
      </span>
    </div>
  );
  return (
    <div className={compact ? "" : "border border-gray-200 rounded-2xl p-4 mb-4"}>
      {!compact && <div className="text-sm font-bold text-gray-900 mb-1">Letti nell'appartamento</div>}
      <Row k="double" label="Letti matrimoniali" />
      <Row k="single" label="Letti singoli" />
      <p className="text-[11px] text-gray-500 mt-1">Posti letto: {b.double * 2 + b.single}. In base agli ospiti l'app indica quali letti preparare e quanta biancheria serve.</p>
    </div>
  );
}
// L'host deve inserire i letti di ogni appartamento (anche se è già registrato)
function BedsPrompt({ apts }) {
  const list = apts.filter((a) => !(a.info?.beds?.confirmed));
  if (!list.length) return null;
  const a = list[0];
  const b = P.bedsOf(a);
  return (
    <div className="border-2 border-gray-900 rounded-2xl p-4 mb-4">
      <div className="text-sm font-bold text-gray-900">Quanti letti ci sono in {a.name}?</div>
      <p className="text-xs text-gray-500 mb-2">Serve per sapere quali letti preparare e quanta biancheria portare.{list.length > 1 ? ` (${list.length} appartamenti da completare)` : ""}</p>
      <BedsEditor apt={a} compact />
      <button disabled={!b || b.double + b.single === 0} onClick={() => P.setBeds(a.id, { ...b, confirmed: true })} className="w-full mt-2 bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-2.5 text-sm font-bold">Conferma</button>
    </div>
  );
}
// Fine pulizia dell'addetta: letti preparati e set bagno + lavoro straordinario motivato + danni
function CompleteSheet({ cleaning: c, cleanerId, onClose }) {
  const s = P.usePulizie();
  const apt = s.apartments.find((a) => a.id === c.apartmentId);
  const kit = P.kitOf(s, apt.clientId);
  const calc = P.bedsFor(c.guests, P.bedsOf(apt), kit ? kit.oddExtra : true);
  const [d, setD] = useState(calc ? calc.d : 0);
  const [sg, setSg] = useState(calc ? calc.s : 0);
  const [towels, setTowels] = useState(c.guests || 0);
  const [extra, setExtra] = useState(0);
  const [why, setWhy] = useState("");
  const [damages, setDamages] = useState("");
  const [err, setErr] = useState("");
  const flat = P.flatMin(apt);
  const confirm = () => {
    if (extra > 0 && !why.trim()) return setErr("Scrivi il motivo del tempo extra: arriva all'host.");
    P.completeCleaning(c.id, { beds: { d, s: sg }, towels, extraMin: extra, extraNote: why, damages, by: cleanerId });
    onClose();
  };
  const Step = ({ value, onChange, label, step = 1, show }) => (
    <div className="flex items-center justify-between py-1.5">
      <span className="text-sm text-gray-800">{label}</span>
      <span className="flex items-center gap-2">
        <button onClick={() => onChange(Math.max(0, value - step))} className="w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center" aria-label={`Meno ${label}`}><Minus size={15} /></button>
        <span className="min-w-[64px] text-center font-bold text-gray-900">{show ? show(value) : value}</span>
        <button onClick={() => onChange(value + step)} className="w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center" aria-label={`Più ${label}`}><Plus size={15} /></button>
      </span>
    </div>
  );
  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-end justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-md rounded-t-3xl p-5 max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="text-lg font-bold text-gray-900">Fine pulizia</div>
        <p className="text-xs text-gray-500 mb-3">{apt.name} · {flat != null ? `${P.hm(flat)} a forfait` : "ore a forfait non ancora impostate dalla lavanderia"}</p>
        <div className="text-sm font-bold text-gray-900">Biancheria usata</div>
        <Step label="Letti matrimoniali" value={d} onChange={setD} />
        <Step label="Letti singoli" value={sg} onChange={setSg} />
        <Step label="Set bagno (ospiti)" value={towels} onChange={setTowels} />
        <p className="text-[11px] text-gray-500 mb-3">{calc ? "Già calcolati dagli ospiti: correggi solo se hai preparato diversamente." : "Indica cosa hai preparato: serve per contare la biancheria in casa."}</p>
        <div className="text-sm font-bold text-gray-900 mt-1">Tempo extra (straordinario)</div>
        <p className="text-[11px] text-gray-500">Solo se hai trovato una situazione fuori dal normale (molto sporco, danni da sistemare…).</p>
        <Step label="Tempo in più" value={extra} onChange={setExtra} step={15} show={(v) => (v ? P.hm(v) : "Nessuno")} />
        {extra > 0 && <TextArea rows={2} placeholder="Cosa hai dovuto fare in più? (es. forno da sgrassare)" value={why} onChange={(e) => { setWhy(e.target.value); setErr(""); }} />}
        <div className="text-sm font-bold text-gray-900 mb-1 mt-3">Altri danni o problemi per l'host</div>
        <TextArea rows={2} placeholder="Es. bicchiere rotto, macchia sul divano (lascia vuoto se tutto ok)" value={damages} onChange={(e) => setDamages(e.target.value)} />
        <p className="text-[11px] text-gray-500 mt-1">Tempo extra e danni arrivano all'host, che può addebitarli all'ospite.</p>
        {err && <p className="text-sm text-rose-600 mt-3">{err}</p>}
        <div className="flex gap-2 mt-4">
          <button onClick={onClose} className="flex-1 border border-gray-300 rounded-xl py-3 text-sm font-semibold">Annulla</button>
          <button onClick={confirm} className="flex-1 bg-gray-900 text-white rounded-xl py-3 text-sm font-bold">Conferma pulizia fatta</button>
        </div>
      </div>
    </div>
  );
}
// Avvisi brevi con "Vai" (apre la pulizia o l'appartamento) e "Togli" (non compare più)
function NewsList({ to, kinds, onOpen }) {
  const s = P.usePulizie();
  const list = P.unread(s, to, kinds);
  if (!list.length) return null;
  return (
    <div className="mb-4 space-y-2">
      {list.slice(0, 5).map((n) => (
        <div key={n.id} className={`border rounded-xl px-3 py-2 flex items-center gap-2 ${["kit", "prenotazione", "info"].includes(n.kind) ? "border-blue-200 bg-blue-50" : "border-amber-300 bg-amber-50"}`}>
          {n.kind === "kit" ? <Package size={15} className="text-blue-700 shrink-0" /> : n.kind === "prenotazione" ? <CalendarDays size={15} className="text-blue-700 shrink-0" /> : n.kind === "info" ? <MessageSquare size={15} className="text-blue-700 shrink-0" /> : <AlertTriangle size={15} className="text-amber-700 shrink-0" />}
          <div className="flex-1 min-w-0 text-sm text-gray-900 leading-snug">{n.text}</div>
          {n.ref && onOpen && <button onClick={() => { P.markNotificationRead(n.id); onOpen(n.ref); }} className="text-xs font-bold bg-gray-900 text-white rounded-full px-3 py-1 shrink-0">Vai</button>}
          <button onClick={() => P.markNotificationRead(n.id)} className="w-7 h-7 rounded-full border border-gray-300 bg-white flex items-center justify-center shrink-0" aria-label="Togli avviso"><X size={13} /></button>
        </div>
      ))}
      {list.length > 5 && <button onClick={() => P.markRead(to, kinds)} className="text-[11px] font-semibold text-gray-600">Togli tutti ({list.length})</button>}
    </div>
  );
}
// Data bloccata (non prenotazione): si chiede se la pulizia va fatta
function BlockedConfirm({ c }) {
  if (c.status !== "da_confermare") return null;
  return (
    <div className="border-2 border-amber-400 bg-amber-50 rounded-2xl p-4 mb-3">
      <div className="text-sm font-bold text-amber-900 flex items-center gap-2"><AlertTriangle size={15} /> Data bloccata, non è una prenotazione</div>
      <p className="text-xs text-amber-900 mt-1">Le date sono state bloccate nel calendario (manutenzione, uso personale…). La pulizia non è stata assegnata: serve farla?</p>
      <div className="flex gap-2 mt-3">
        <button onClick={() => P.confirmBlocked(c.id, false)} className="flex-1 border border-amber-400 bg-white rounded-xl py-2.5 text-sm font-semibold text-amber-900">Non serve</button>
        <button onClick={() => P.confirmBlocked(c.id, true)} className="flex-1 bg-gray-900 text-white rounded-xl py-2.5 text-sm font-bold">Sì, va fatta</button>
      </div>
    </div>
  );
}
// Pulizia passata non chiusa: la lavanderia la segna fatta scegliendo l'addetta o scrivendo il nome
function AdminMarkDone({ c }) {
  const s = P.usePulizie();
  const [who, setWho] = useState(c.cleanerId || "");
  const [name, setName] = useState("");
  if (c.status === "fatta" || c.status === "annullata" || c.status === "da_confermare" || c.date > P.todayISO()) return null;
  const ok = who === "altro" ? name.trim() : who;
  return (
    <div className="border border-gray-900 rounded-2xl p-4 mb-3">
      <div className="text-sm font-bold text-gray-900">Pulizia passata non chiusa</div>
      <p className="text-xs text-gray-500 mb-2">Se è stata fatta, segnala tu: scegli chi l'ha fatta o scrivi il nome.</p>
      <select value={who} onChange={(e) => setWho(e.target.value)} className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-sm bg-white mb-2">
        <option value="">Chi l'ha fatta?</option>
        {s.cleaners.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        <option value="altro">Altra persona (scrivi il nome)</option>
      </select>
      {who === "altro" && <Input placeholder="Nome e cognome" value={name} onChange={(e) => setName(e.target.value)} />}
      <button disabled={!ok} onClick={() => P.markDoneByAdmin(c.id, who === "altro" ? { name } : { cleanerId: who })} className="w-full mt-2 bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-2.5 text-sm font-bold">Segna come fatta</button>
      {who === "altro" && <p className="text-[11px] text-gray-500 mt-1">Con un nome scritto a mano le ore non vanno nel conteggio di nessuna addetta.</p>}
    </div>
  );
}
// Segnalazione dell'addetta: tipo + descrizione, poi le foto nel gruppo WhatsApp con appartamento e data già scritti
const ISSUE_TYPES = ["Danno", "Problema", "Manca qualcosa", "Altro"];
function IssueSheet({ cleaning: c, byName, onClose }) {
  const s = P.usePulizie();
  const [type, setType] = useState("Danno");
  const [text, setText] = useState("");
  const [sent, setSent] = useState(null);
  const [copied, setCopied] = useState(false);
  const group = (s.settings.waGroupUrl || "").trim();
  const save = () => {
    if (!text.trim()) return;
    const issue = { type, text: text.trim(), by: byName };
    P.addIssue(c.id, issue);
    setSent(issue);
  };
  const msg = sent ? P.issueMessage(s, c, sent) : "";
  const openGroup = async () => {
    try { await navigator.clipboard.writeText(msg); setCopied(true); } catch { setCopied(false); }
    window.open(group, "_blank");
  };
  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-end justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-md rounded-t-3xl p-5 max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        {!sent ? (
          <>
            <div className="text-lg font-bold text-gray-900">Segnala un problema</div>
            <p className="text-xs text-gray-500 mb-3">Arriva subito alla lavanderia e all'host. Dopo puoi mandare le foto su WhatsApp.</p>
            <div className="grid grid-cols-2 gap-2 mb-3">
              {ISSUE_TYPES.map((t) => (
                <button key={t} onClick={() => setType(t)} className={`rounded-xl border px-2 py-2.5 text-sm font-semibold ${type === t ? "bg-gray-900 border-gray-900 text-white" : "border-gray-300 text-gray-800"}`}>{t}</button>
              ))}
            </div>
            <TextArea rows={3} placeholder="Cosa è successo? (es. lampada del comodino rotta, perdita sotto il lavandino)" value={text} onChange={(e) => setText(e.target.value)} />
            <div className="flex gap-2 mt-4">
              <button onClick={onClose} className="flex-1 border border-gray-300 rounded-xl py-3 text-sm font-semibold">Annulla</button>
              <button disabled={!text.trim()} onClick={save} className="flex-1 bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-3 text-sm font-bold">Invia segnalazione</button>
            </div>
          </>
        ) : (
          <>
            <div className="text-lg font-bold text-gray-900 flex items-center gap-2"><Check size={18} className="text-emerald-600" /> Segnalazione inviata</div>
            <p className="text-xs text-gray-500 mb-3">Ora manda le foto nel gruppo WhatsApp delle segnalazioni: il messaggio con appartamento e data è già pronto.</p>
            <pre className="whitespace-pre-wrap text-xs bg-gray-50 border border-gray-200 rounded-xl p-3 mb-3 font-sans text-gray-800">{msg}</pre>
            <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="w-full bg-[#25D366] text-white rounded-xl py-3 text-sm font-bold flex items-center justify-center gap-2 mb-2"><Camera size={16} /> Invia su WhatsApp (scegli il gruppo)</a>
            {group && <button onClick={openGroup} className="w-full border border-gray-300 rounded-xl py-3 text-sm font-semibold text-gray-800 flex items-center justify-center gap-2 mb-1"><Link size={15} /> Apri il gruppo Segnalazioni</button>}
            {group && <p className="text-[11px] text-gray-500 mb-2">{copied ? "Messaggio copiato: nel gruppo tieni premuto e incolla, poi allega le foto." : "Dal link del gruppo WhatsApp non può scrivere il messaggio da solo: lo copia, tu incollalo e allega le foto."}</p>}
            {!group && <p className="text-[11px] text-gray-500 mb-2">Si apre WhatsApp con il messaggio scritto: scegli il gruppo Segnalazioni, poi allega le foto.</p>}
            <button onClick={onClose} className="w-full text-sm font-semibold text-gray-600 py-2">Chiudi</button>
          </>
        )}
      </div>
    </div>
  );
}
// Segnalazioni fatte durante la pulizia (visibili a lavanderia e host)
function IssuesBox({ c }) {
  const list = (c.report || {}).issues || [];
  if (!list.length) return null;
  return (
    <div className="border border-rose-200 bg-rose-50 rounded-2xl p-4 mb-3">
      <div className="text-sm font-bold text-rose-900 mb-1 flex items-center gap-2"><AlertTriangle size={15} /> Segnalazioni ({list.length})</div>
      {list.map((i) => (
        <div key={i.id} className="text-sm text-rose-900 py-1 border-t border-rose-100 first:border-0">
          <b>{i.type}:</b> {i.text}
          <div className="text-[11px] text-rose-700">{i.by} · {new Date(i.at).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · foto nel gruppo WhatsApp</div>
        </div>
      ))}
    </div>
  );
}
// Prossimo arrivo dopo la pulizia: per quanti ospiti preparare, quando arrivano, quante notti
const dayShort = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short", day: "2-digit", month: "2-digit" });
function NextStayBox({ c }) {
  const n = c.next || {};
  if (!n.set || c.status === "annullata") return null;
  if (!n.arrival) {
    return <div className="border border-gray-200 rounded-2xl p-4 mb-3 text-sm text-gray-600">Prossimo arrivo: <b>nessuna prenotazione dopo questa pulizia</b> (per ora). Prepara come al solito.</div>;
  }
  const warn = n.blocked || !n.guests;
  return (
    <div className={`rounded-2xl p-4 mb-3 border ${warn ? "border-amber-300 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`}>
      <div className="text-[11px] font-semibold text-gray-600">Prossimo arrivo</div>
      <div className="flex items-end justify-between gap-3">
        <div className="text-base font-bold text-gray-900">{n.arrival === c.date ? "Stesso giorno" : dayShort(n.arrival)}{n.nights ? ` · ${n.nights} nott${n.nights === 1 ? "e" : "i"}` : ""}</div>
        {!warn && <div className="text-right"><div className="text-2xl font-bold text-gray-900 leading-none">{n.guests}</div><div className="text-[11px] text-gray-600">ospiti da preparare</div></div>}
      </div>
      {warn && (
        <p className="text-xs text-amber-900 mt-1 flex gap-1.5"><AlertTriangle size={14} className="shrink-0 mt-0.5" />
          {n.blocked ? "Il calendario la segna come data bloccata: forse non arriva nessuno. Chiedi all'host o lascia un appunto." : "Ospiti non indicati: potrebbe essere una data bloccata. Chiedi all'host o lascia un appunto."}
        </p>
      )}
    </div>
  );
}
// Appunti e richieste di informazioni (lavanderia ↔ host); l'addetta li legge
function NotesBox({ c, from, by, readOnly }) {
  const [t, setT] = useState("");
  const notes = (c.report || {}).notes || [];
  if (readOnly && !notes.length) return null;
  const send = (ask) => { if (!t.trim()) return; P.addNote(c.id, { text: t, by, from, ask }); setT(""); };
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-3">
      <div className="text-sm font-bold text-gray-900 mb-1 flex items-center gap-2"><MessageSquare size={15} /> Appunti</div>
      {notes.map((x) => (
        <div key={x.id} className={`text-sm py-1.5 border-t border-gray-100 first:border-0 ${x.ask ? "text-blue-900" : "text-gray-800"}`}>
          {x.ask && <b>Domanda: </b>}{x.text}
          <div className="text-[11px] text-gray-500">{x.by} · {new Date(x.at).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</div>
        </div>
      ))}
      {!readOnly && (
        <>
          <TextArea rows={2} placeholder={from === "admin" ? "Es. arrivano 2 o 3 ospiti? La data è un blocco?" : "Es. il 25 è un blocco, prepara solo il matrimoniale"} value={t} onChange={(e) => setT(e.target.value)} />
          <div className="flex gap-2 mt-2">
            <button disabled={!t.trim()} onClick={() => send(false)} className="flex-1 border border-gray-300 disabled:text-gray-300 rounded-xl py-2 text-sm font-semibold text-gray-800">Salva appunto</button>
            <button disabled={!t.trim()} onClick={() => send(true)} className="flex-1 bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-2 text-sm font-bold">{from === "admin" ? "Chiedi all'host" : "Chiedi alla lavanderia"}</button>
          </div>
        </>
      )}
    </div>
  );
}
// Pulizie gestite dall'host: le sue addette (si registrano nell'app come "Addetta" con la stessa email)
function HostCleaners({ client, startOpen = false }) {
  const s = P.usePulizie();
  const mine = s.cleaners.filter((c) => c.ownerClientId != null && String(c.ownerClientId) === String(client.id));
  const [f, setF] = useState({ name: "", email: "", phone: "" });
  const [open, setOpen] = useState(startOpen || mine.length === 0);
  const [err, setErr] = useState("");
  const month = monthOf();
  const add = () => {
    if (!f.name.trim()) return setErr("Scrivi il nome.");
    const email = f.email.trim().toLowerCase();
    if (email && !/.+@.+\..+/.test(email)) return setErr("L'email non sembra giusta (puoi anche lasciarla vuota).");
    if (email && s.cleaners.some((c) => c.email === email)) return setErr("Questa email è già registrata come addetta.");
    P.addCleaner({ ...f, email, ownerClientId: client.id });
    // se è l'unica addetta, prende tutte le pulizie ancora senza addetta
    setTimeout(() => P.autoAssignSingle(client.id), 0);
    setF({ name: "", email: "", phone: "" }); setOpen(false); setErr("");
  };
  return (
    <>
      <p className="text-xs text-gray-500 mb-3">Basta il nome. Se scrivi anche la sua email, potrà entrare nell'app ("Ti ha invitato…? Attiva il tuo account") e vedere solo le pulizie che le assegni. Con una sola addetta, le pulizie vanno tutte a lei in automatico.</p>
      {mine.length === 0 && <p className="text-sm text-gray-500 py-3 text-center">Nessuna addetta: aggiungi la persona che fa le tue pulizie.</p>}
      {mine.map((cl) => {
        const pay = P.hostPayFor(s, cl.id, month);
        const upcoming = s.cleanings.filter((c) => c.cleanerId === cl.id && !["fatta", "annullata"].includes(c.status)).length;
        return (
          <div key={cl.id} className="border border-gray-200 rounded-2xl p-4 mb-2">
            <div className="flex items-center gap-3">
              <Avatar name={cl.name} />
              <div className="flex-1 min-w-0">
                <div className="font-bold text-gray-900">{cl.name}</div>
                <div className="text-xs text-gray-500 truncate">{[cl.email, cl.phone].filter(Boolean).join(" · ") || "Senza email: non usa l'app"}</div>
              </div>
              {cl.phone && <a href={`tel:${cl.phone}`} className="w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center" aria-label="Chiama"><Phone size={15} /></a>}
            </div>
            <div className="flex gap-2 mt-3 text-xs">
              <span className="flex-1 bg-gray-50 rounded-lg px-2.5 py-1.5 text-gray-700">In programma: <b>{upcoming}</b></span>
              <span className="flex-1 bg-gray-50 rounded-lg px-2.5 py-1.5 text-gray-700">{monthName(month).split(" ")[0]}: <b>{pay.rows.length} pulizie · {pay.total} €</b></span>
            </div>
            {pay.missing > 0 && <p className="text-[11px] text-amber-700 mt-1">Manca il compenso su qualche appartamento (Impostazioni → appartamento).</p>}
            <button onClick={() => { if (window.confirm(`Togliere ${cl.name}? Le sue pulizie in programma tornano da assegnare.`)) P.removeOwnCleaner(cl.id); }} className="text-xs font-semibold text-rose-600 mt-2">Togli addetta</button>
          </div>
        );
      })}
      {open ? (
        <div className="border border-gray-300 rounded-2xl p-4 space-y-2">
          <Input placeholder="Nome e cognome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <Input placeholder="Email (facoltativa, per usare l'app)" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Input placeholder="Telefono (facoltativo)" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          {err && <p className="text-sm text-rose-600">{err}</p>}
          <div className="flex gap-2">
            <button onClick={() => setOpen(false)} className="flex-1 border border-gray-300 rounded-xl py-2.5 text-sm font-semibold">Annulla</button>
            <button onClick={add} className="flex-1 bg-gray-900 text-white rounded-xl py-2.5 text-sm font-bold">Aggiungi</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="w-full border border-gray-300 rounded-xl py-2.5 text-sm font-semibold text-gray-800 flex items-center justify-center gap-2"><Plus size={15} /> Aggiungi addetta</button>
      )}
    </>
  );
}
// Assegnazione della pulizia dall'host (pulizie gestite dall'host)
function HostAssignBox({ c, apt, onAddCleaner }) {
  const s = P.usePulizie();
  if (P.modeOf(s, apt.clientId) !== "host" || ["fatta", "annullata", "da_confermare"].includes(c.status)) return null;
  const list = P.cleanersFor(s, apt.clientId);
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-3">
      <div className="text-sm font-bold text-gray-900 mb-2">Chi fa questa pulizia</div>
      {list.length === 0 ? (
        <>
          <p className="text-xs text-gray-500 mb-2">Non hai ancora un'addetta: aggiungila e le pulizie le vengono assegnate.</p>
          {onAddCleaner && <button onClick={onAddCleaner} className="w-full bg-gray-900 text-white rounded-xl py-2.5 text-sm font-bold flex items-center justify-center gap-2"><Plus size={15} /> Aggiungi la tua addetta</button>}
        </>
      ) : (
        <select value={c.cleanerId || ""} onChange={(e) => P.assignCleaner(c.id, e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm bg-white">
          <option value="">— Scegli addetta —</option>
          {list.map((cl) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
        </select>
      )}
      {P.cleanerPayOf(apt) != null && <p className="text-[11px] text-gray-500 mt-2">Compenso concordato: {P.cleanerPayOf(apt)} € a pulizia</p>}
    </div>
  );
}
// Addetta di un host: compenso concordato con l'host per ogni pulizia fatta
function HostPayPanel({ cleanerId }) {
  const s = P.usePulizie();
  const [month, setMonth] = useState(monthOf());
  const shift = (d) => { const [y, m] = month.split("-").map(Number); setMonth(monthOf(new Date(y, m - 1 + d, 1))); };
  const pay = P.hostPayFor(s, cleanerId, month);
  return (
    <div className="px-6 pt-5 pb-8">
      <Header title="Compensi" subtitle="Concordati con l'host per ogni pulizia" />
      <div className="flex items-center justify-between border border-gray-200 rounded-2xl px-2 py-2 mb-4">
        <button onClick={() => shift(-1)} className="w-10 h-10 flex items-center justify-center" aria-label="Mese precedente"><ChevronLeft size={18} /></button>
        <div className="font-bold text-gray-900 capitalize">{monthName(month)}</div>
        <button onClick={() => shift(1)} className="w-10 h-10 flex items-center justify-center" aria-label="Mese successivo"><ChevronRight size={18} /></button>
      </div>
      <div className="grid grid-cols-2 gap-2 mb-4">
        <div className="border border-gray-200 rounded-2xl p-3"><div className="text-[11px] text-gray-600">Pulizie</div><div className="text-lg font-bold text-gray-900">{pay.rows.length}</div></div>
        <div className="border border-gray-200 rounded-2xl p-3"><div className="text-[11px] text-gray-600">Totale</div><div className="text-lg font-bold text-gray-900">{pay.total} €</div></div>
      </div>
      {pay.rows.map((r) => (
        <div key={r.id} className="flex justify-between py-2 border-b border-gray-100 text-sm"><span>{dayLabel(r.date)} · {r.label}</span><b>{r.pay != null ? `${r.pay} €` : "da concordare"}</b></div>
      ))}
      {!pay.rows.length && <p className="text-sm text-gray-500 text-center py-6">Nessuna pulizia fatta in questo mese.</p>}
    </div>
  );
}
// Eliminazione definitiva di un'addetta (con conferma e spiegazione di cosa si perde)
function DeleteCleaner({ cleaner, onDone }) {
  const s = P.usePulizie();
  const [ask, setAsk] = useState(false);
  const upcoming = s.cleanings.filter((c) => c.cleanerId === cleaner.id && !["fatta", "annullata"].includes(c.status)).length;
  const reviews = s.reviews.filter((r) => r.cleanerId === cleaner.id).length;
  if (!ask) return <button onClick={() => setAsk(true)} className="w-full text-rose-600 text-sm font-semibold py-3 mt-4 flex items-center justify-center gap-2"><Trash2 size={15} /> Elimina addetta</button>;
  return (
    <div className="border-2 border-rose-300 bg-rose-50 rounded-2xl p-4 mt-4">
      <div className="text-sm font-bold text-rose-900">Eliminare {cleaner.name}?</div>
      <ul className="text-xs text-rose-900 mt-2 space-y-1 list-disc pl-4">
        <li>Non potrà più entrare nell'app come addetta.</li>
        {upcoming > 0 && <li>{upcoming} pulizie in programma tornano "da assegnare".</li>}
        <li>Le pulizie già fatte restano, con il suo nome scritto.</li>
        <li>Valutazioni{reviews ? ` (${reviews})` : ""}, ore extra e buste paga restano salvate.</li>
      </ul>
      <p className="text-[11px] text-rose-800 mt-2">Resta nel Cestino del CRM per 7 giorni: da lì si può ripristinare.</p>
      <div className="flex gap-2 mt-3">
        <button onClick={() => setAsk(false)} className="flex-1 border border-gray-300 bg-white rounded-xl py-2.5 text-sm font-semibold">Annulla</button>
        <button onClick={() => { const snap = P.deleteCleaner(cleaner.id); logChange({ who: "Lavanderia (app)", entity: "addetta", entityId: cleaner.id, label: `Addetta eliminata: ${cleaner.name}`, op: "cleaner.delete", before: snap ? { ...snap, cleaner: undefined, name: cleaner.name } : null }); onDone(); }} className="flex-1 bg-rose-600 text-white rounded-xl py-2.5 text-sm font-bold">Elimina</button>
      </div>
    </div>
  );
}
function SqlV3Banner() {
  const s = P.usePulizie();
  if (!s.needsSqlV3 || s.demo) return null;
  return <div className="border border-amber-300 bg-amber-50 rounded-2xl p-3 mb-3 text-xs text-amber-900">Ore a forfait, posizione GPS, letti, kit e resoconti si attivano dopo aver rieseguito su Neon il file aggiornato <b>sql/pulizie-guida-fatture.sql</b> (poi Data API → Refresh schema cache).</div>;
}
// Come si assegnano le nuove pulizie (con una sola addetta si assegna sempre a lei)
export function AssignModeCard() {
  const s = P.usePulizie();
  const mode = P.assignModeOf(s);
  const n = s.cleaners.filter((c) => !c.ownerClientId).length;
  const opts = [
    ["auto", "Automatica", "La preferita dell'appartamento; se è già impegnata, la più libera quel giorno."],
    ["preferita", "Solo la preferita", "Va alla preferita dell'appartamento; se non c'è o è impegnata, scegli tu."],
    ["manuale", "Scelgo io", "Ogni nuova pulizia arriva da assegnare e ti avvisa."],
  ];
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-3">
      <div className="text-sm font-bold text-gray-900">Chi fa le nuove pulizie</div>
      <p className="text-xs text-gray-500 mb-2">{n <= 1 ? "Hai una sola addetta: le nuove pulizie vanno sempre a lei." : `Hai ${n} addette: scegli come assegnare le nuove pulizie.`}</p>
      <div className="space-y-1.5">
        {opts.map(([k, t, d]) => (
          <button key={k} onClick={() => P.setSetting("assignMode", k)} disabled={n <= 1} className={`w-full text-left border rounded-xl px-3 py-2 ${mode === k ? "border-gray-900 bg-gray-50" : "border-gray-200"} disabled:opacity-50`}>
            <span className="text-sm font-semibold text-gray-900">{mode === k ? "● " : "○ "}{t}</span>
            <span className="block text-[11px] text-gray-500">{d}</span>
          </button>
        ))}
      </div>
      <p className="text-[11px] text-gray-500 mt-2">L'addetta preferita si imposta in ogni appartamento (Appartamenti → Chi fa le pulizie).</p>
    </div>
  );
}
// Kit di biancheria del cliente (lavanderia): quanti kit tenere in casa e cosa serve per ogni letto e per ogni ospite
const KIT_GROUPS = [
  ["d", "Per ogni letto matrimoniale", "es. 2 lenzuola matrimoniali + 2 federe"],
  ["s", "Per ogni letto singolo", "es. 2 lenzuola singole + 1 federa"],
  ["g", "Per ogni ospite (bagno)", "es. 1 asciugamano viso + 1 telo doccia"],
  ["c", "Una volta per pulizia", "es. 1 tappetino bagno"],
];
function kitItemsOf(client, catalog) {
  const listino = (catalog || []).filter((it) => client.pricing && client.pricing[it.id] !== undefined);
  return listino.filter((it) => /lenzuol|federa|asciugam|telo|tappet|copripiumino|scendibagno|coprimaterasso|copriletto/i.test(`${it.name} ${it.category}`) && !/massagg/i.test(it.name));
}
// Editor semplice del kit: usato nell'app della lavanderia e nel CRM
export function KitEditor({ client, catalog }) {
  const s = P.usePulizie();
  const cur = P.kitOf(s, client.id);
  const items = kitItemsOf(client, catalog);
  const proposal = P.defaultKit(items);
  // il numero di kit può essere già stato scelto nei Servizi anche senza composizione
  const configured = cur && Object.keys(cur.comp || {}).length > 0;
  const kit = configured ? cur : { ...proposal, target: (cur && cur.target) || proposal.target };
  const [adding, setAdding] = useState(null);
  const save = (k) => P.setKitSettings(client.id, k);
  // Capi impostati in passato ma non più nel listino di questo cliente (es. teli massaggio): si tolgono
  useEffect(() => {
    if (!cur || !items.length) return;
    const ok = new Set(items.map((it) => String(it.id)));
    const keep = Object.fromEntries(Object.entries(cur.comp || {}).filter(([id]) => ok.has(String(id))));
    if (Object.keys(keep).length !== Object.keys(cur.comp || {}).length) save({ ...cur, comp: keep });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client.id, items.length]);
  const comp = kit.comp || {};
  const setQty = (id, name, key, v) => {
    const c = { ...comp };
    const row = { name, d: 0, s: 0, g: 0, c: 0, ...(c[id] || {}), [key]: Math.max(0, v) };
    if (!row.d && !row.s && !row.g && !row.c) delete c[id]; else c[id] = row;
    save({ ...kit, comp: c });
  };
  const nameOfId = (id) => (items.find((it) => String(it.id) === String(id)) || {}).name || comp[id]?.name || "Capo";
  const Step = ({ value, onChange, label }) => (
    <span className="flex items-center gap-1.5 shrink-0">
      <button onClick={() => onChange(value - 1)} className="w-7 h-7 rounded-full border border-gray-300 flex items-center justify-center" aria-label={`Meno ${label}`}><Minus size={13} /></button>
      <span className="w-5 text-center font-bold text-sm">{value}</span>
      <button onClick={() => onChange(value + 1)} className="w-7 h-7 rounded-full border border-gray-300 flex items-center justify-center" aria-label={`Più ${label}`}><Plus size={13} /></button>
    </span>
  );
  // Esempio concreto: 1 matrimoniale + 2 singoli, 3 ospiti
  const ex = P.bedsFor(3, { double: 1, single: 2 }, kit.oddExtra !== false) || { d: 0, s: 0 };
  const exPieces = Object.entries(comp).map(([id, x]) => [nameOfId(id), (x.d || 0) * ex.d + (x.s || 0) * ex.s + (x.g || 0) * 3 + (x.c || 0)]).filter(([, n]) => n);
  if (!items.length) {
    return <p className="text-xs text-amber-800 bg-amber-50 rounded-lg p-2">Nel listino di questo cliente non ci sono lenzuola, federe o asciugamani: aggiungili al listino e poi imposta il kit.</p>;
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-600">Un <b>kit</b> è il cambio completo dell'appartamento. Dì cosa serve per ogni letto e per ogni ospite: l'app conta i kit in casa e prepara da sola le consegne.</p>
      {!configured && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-900">
          Ho preparato una proposta dal listino del cliente. Controllala e premi conferma.
          <button onClick={() => save(kit)} className="w-full mt-2 bg-gray-900 text-white rounded-lg py-2 text-xs font-bold">Conferma il kit</button>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 border border-gray-200 rounded-xl px-3 py-2">
        <span><span className="text-sm font-semibold text-gray-900">Kit da tenere in casa</span><span className="block text-[11px] text-gray-500">Consigliati 4: uno in uso, uno pronto, due in lavanderia</span></span>
        <Step value={kit.target || 4} label="kit" onChange={(v) => save({ ...kit, target: Math.max(1, v) })} />
      </div>
      {KIT_GROUPS.map(([key, title, hint]) => {
        const rows = Object.entries(comp).filter(([, x]) => x[key]);
        const free = items.filter((it) => !(comp[it.id] || {})[key]);
        return (
          <div key={key} className="border border-gray-200 rounded-xl px-3 py-2">
            <div className="text-sm font-semibold text-gray-900">{title}</div>
            {!rows.length && <div className="text-[11px] text-gray-400">Niente · {hint}</div>}
            {rows.map(([id, x]) => (
              <div key={id} className="flex items-center justify-between gap-2 py-1">
                <span className="text-sm text-gray-800 truncate">{nameOfId(id)}</span>
                <span className="flex items-center gap-2">
                  <Step value={x[key]} label={nameOfId(id)} onChange={(v) => setQty(id, nameOfId(id), key, v)} />
                  <button onClick={() => setQty(id, nameOfId(id), key, 0)} className="text-gray-400 w-6 h-6 flex items-center justify-center" aria-label={`Togli ${nameOfId(id)}`}><X size={14} /></button>
                </span>
              </div>
            ))}
            {free.length > 0 && (adding === key ? (
              <select autoFocus defaultValue="" onChange={(e) => { const it = items.find((i) => String(i.id) === e.target.value); if (it) setQty(it.id, it.name, key, 1); setAdding(null); }} onBlur={() => setAdding(null)} className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm mt-1 bg-white">
                <option value="" disabled>Scegli un capo del listino…</option>
                {free.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
              </select>
            ) : (
              <button onClick={() => setAdding(key)} className="text-xs font-semibold text-blue-700 mt-1">+ Aggiungi capo</button>
            ))}
          </div>
        );
      })}
      <div className="flex items-center justify-between gap-3 px-1">
        <span className="text-sm text-gray-800">Ospiti dispari: prepara un letto in più</span>
        <Toggle on={kit.oddExtra !== false} onChange={(v) => save({ ...kit, oddExtra: v })} />
      </div>
      {exPieces.length > 0 && (
        <div className="bg-gray-50 rounded-xl p-3 text-xs text-gray-700">
          <b>Esempio</b>: appartamento con 1 matrimoniale e 2 singoli, 3 ospiti → {exPieces.map(([n, q]) => `${q} ${n}`).join(", ")}.
        </div>
      )}
      {configured && <button onClick={() => save({ ...proposal, target: kit.target })} className="text-xs font-semibold text-gray-500 underline">Rimetti la proposta automatica</button>}
    </div>
  );
}
function KitSettingsCard({ client, catalog }) {
  const s = P.usePulizie();
  const cur = P.kitOf(s, client.id);
  const [open, setOpen] = useState(false);
  const n = cur ? Object.keys(cur.comp || {}).length : 0;
  return (
    <div className="bg-white border border-gray-100 rounded-xl px-3 py-2 mb-2">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-bold text-gray-700">Kit di biancheria in casa</div>
          <div className="text-[11px] text-gray-500">{cur ? `${cur.target || 4} kit da tenere · ${n} capi` : "Da impostare"}</div>
        </div>
        <button onClick={() => setOpen(!open)} className="text-xs font-semibold border border-gray-300 rounded-lg px-3 py-1.5">{open ? "Chiudi" : cur ? "Modifica" : "Imposta"}</button>
      </div>
      {open && <div className="mt-3"><KitEditor client={client} catalog={catalog} /></div>}
    </div>
  );
}
export function ServiziExtraCard({ client, addresses = [], catalog = [] }) {
  const s = P.usePulizie();
  const sv = s.services[client.id] || {};
  const [guidesOpen, setGuidesOpen] = useState(false);
  // Le strutture già registrate per la biancheria diventano appartamenti per pulizie e guida
  useEffect(() => {
    if ((sv.pulizie || sv.guida) && s.loaded) P.syncFromAddresses(client.id, addresses);
  }, [sv.pulizie, sv.guida, s.loaded, addresses.length, client.id]);
  const apts = s.apartments.filter((a) => a.clientId === client.id);
  const AptList = ({ service, render }) => {
    const offKey = service === "pulizie" ? "pulizieOff" : "guidaOff";
    const included = apts.filter((a) => !a[offKey]);
    const excluded = apts.filter((a) => a[offKey]);
    return (
      <>
        {s.needsSqlUpdate && (
          <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 mb-1">
            Per importare le strutture della biancheria e usare la X riesegui su Neon il file aggiornato <b>sql/pulizie-guida-fatture.sql</b>.
          </p>
        )}
        {apts.length === 0 && !s.needsSqlUpdate && <p className="text-xs text-gray-500">Nessun appartamento: il cliente non ha ancora strutture registrate.</p>}
        {included.map((a) => (
          <div key={a.id} className="flex items-center gap-2 py-1.5 border-t border-gray-100 first:border-t-0">
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-gray-900 truncate">{a.name}</div>
              {a.address && <div className="text-[11px] text-gray-500 truncate">{a.address}</div>}
            </div>
            {render && render(a)}
            <button onClick={() => P.setAptExcluded(a.id, service, true)} disabled={s.needsSqlUpdate} className="disabled:opacity-30 w-8 h-8 rounded-lg border border-gray-300 flex items-center justify-center text-gray-500 shrink-0" aria-label={`Escludi ${a.name}`}>
              <X size={15} />
            </button>
          </div>
        ))}
        {excluded.length > 0 && (
          <div className="mt-2 bg-gray-50 rounded-xl px-3 py-2">
            <div className="text-[11px] font-bold text-gray-500 mb-1">Esclusi (non conteggiati)</div>
            {excluded.map((a) => (
              <div key={a.id} className="flex items-center justify-between py-1 text-sm">
                <span className="text-gray-500 line-through truncate">{a.name}</span>
                <button onClick={() => P.setAptExcluded(a.id, service, false)} className="text-xs font-semibold text-gray-700 underline shrink-0">Rimetti</button>
              </div>
            ))}
          </div>
        )}
      </>
    );
  };
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-6">
      <div className="text-sm font-bold text-gray-900 mb-1">Servizi extra</div>
      <p className="text-xs text-gray-400 mb-3">Sblocca le sezioni nell'app di questo cliente.</p>
      <div className="flex items-center justify-between py-2">
        <div className="flex items-center gap-3">
          <Sparkles size={18} className="text-gray-700" />
          <div>
            <div className="text-sm font-semibold text-gray-900">Servizio pulizie</div>
            <div className="text-xs text-gray-400">Calendari iCal, addette, valutazioni</div>
          </div>
        </div>
        <Toggle on={!!sv.pulizie} onChange={(v) => P.setService(client.id, "pulizie", v)} />
      </div>
      {sv.pulizie && (
        <div className="bg-white border border-gray-100 rounded-xl px-3 py-2 mb-2">
          <div className="text-xs font-bold text-gray-700 mb-1">Chi gestisce le pulizie</div>
          {s.needsSqlV4 && !s.demo ? (
            <p className="text-[11px] text-amber-700">Disponibile dopo aver rieseguito su Neon il file SQL aggiornato.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                {[["lavanderia", "La lavanderia", "Affidate: scegli tu le addette"], ["host", "L'host", "Con le sue addette e i suoi compensi"]].map(([k, t, d]) => (
                  <button key={k} onClick={() => P.setService(client.id, "mode", k)} className={`rounded-xl border px-2 py-2 text-left ${P.modeOf(s, client.id) === k ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 text-gray-800"}`}>
                    <div className="text-sm font-bold">{t}</div>
                    <div className={`text-[11px] ${P.modeOf(s, client.id) === k ? "text-gray-300" : "text-gray-500"}`}>{d}</div>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-gray-500 mt-1">{P.modeOf(s, client.id) === "host" ? "L'host aggiunge le sue addette, assegna le pulizie e fissa il compenso. Tu vedi il calendario e i resoconti." : "L'host vede calendario, ospiti e resoconti, senza scegliere le addette e senza vedere quanto le paghi."}</p>
            </>
          )}
        </div>
      )}
      {sv.pulizie && !s.needsSqlV3 && <KitSettingsCard client={client} catalog={catalog} />}
      {sv.pulizie && (
        <div className="bg-white border border-gray-100 rounded-xl px-3 py-2 mb-2">
          <div className="text-xs font-bold text-gray-700 mb-1">Appartamenti e prezzo a pulizia</div>
          <AptList
            service="pulizie"
            render={(a) => (
              <span className="flex items-center gap-1 shrink-0">
                <span className="text-sm text-gray-500">€</span>
                <input type="number" min="0" step="0.5" value={a.price} onChange={(e) => P.updateApartment(a.id, { price: Number(e.target.value) || 0 })} className="w-16 border border-gray-300 rounded-lg px-2 py-1.5 text-sm text-right" aria-label={`Prezzo pulizia ${a.name}`} />
              </span>
            )}
          />
        </div>
      )}
      <div className="flex items-center justify-between py-2 border-t border-gray-100">
        <div className="flex items-center gap-3">
          <BookOpen size={18} className="text-gray-700" />
          <div>
            <div className="text-sm font-semibold text-gray-900">Guida ospiti</div>
            <div className="text-xs text-gray-400">Il cliente la modifica come vuole</div>
          </div>
        </div>
        <Toggle on={!!sv.guida} onChange={(v) => P.setService(client.id, "guida", v)} />
      </div>
      {sv.guida && (
        <div className="bg-white border border-gray-100 rounded-xl px-3 py-2">
          <div className="text-xs font-bold text-gray-700 mb-1">Appartamenti con la guida</div>
          <AptList service="guida" />
          {apts.some((a) => !a.guidaOff) && (
            <button onClick={() => setGuidesOpen(true)} className="w-full mt-2 border border-gray-300 rounded-lg py-2 text-sm font-semibold text-gray-800 flex items-center justify-center gap-2">
              <Pencil size={14} /> Modifica le guide di questo cliente
            </button>
          )}
        </div>
      )}
      <SaveBanner />
      {guidesOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 flex justify-center">
          <div className="w-full max-w-md bg-white h-full overflow-y-auto">
            <div className="sticky top-0 z-10 bg-white border-b border-gray-100 px-6 py-3 flex items-center justify-between">
              <span className="text-sm font-bold text-gray-900">Guide di {client.name}</span>
              <button onClick={() => setGuidesOpen(false)} className="text-sm font-semibold text-gray-700 flex items-center gap-1"><X size={16} /> Chiudi</button>
            </div>
            <GuidaHostScreen client={client} admin />
          </div>
        </div>
      )}
    </div>
  );
}

// Avvisi di salvataggio e di configurazione del database
export function SaveBanner() {
  const s = P.usePulizie();
  if (s.setupNeeded) {
    return <div className="border border-amber-200 bg-amber-50 rounded-xl p-3 my-3 text-xs text-amber-900">Le tabelle per pulizie e guida non ci sono ancora nel database: esegui il file <b>sql/pulizie-guida-fatture.sql</b> nella console di Neon.</div>;
  }
  if (!s.saveError) return null;
  return (
    <div className="border border-rose-200 bg-rose-50 rounded-xl p-3 my-3 text-xs text-rose-800 flex items-start gap-2">
      <span className="flex-1">{s.saveError}</span>
      <button onClick={P.clearSaveError} className="font-bold">Ok</button>
    </div>
  );
}

// =====================================================================
// LAVANDERIA: gestione pulizie di tutti i clienti + addette
// =====================================================================
export function PulizieAdminScreen({ clients, onCreateOrder }) {
  const s = P.usePulizie();
  const [tab, setTab] = useState("calendario");
  const [openId, setOpenId] = useState(null);
  const [cleanerOpen, setCleanerOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [aptOpen, setAptOpen] = useState(null);
  const [aptFilter, setAptFilter] = useState("");
  const aptClient = (id) => s.apartments.find((a) => a.id === id)?.clientId;
  const toAssign = s.cleanings.filter((c) => c.status === "da_assegnare" && !c.cleanerId && P.modeOf(s, aptClient(c.apartmentId)) !== "host");
  const toPay = P.bonusesOf(s).filter((b) => !b.paid);
  const activeClients = clients.filter((c) => s.services[c.id]?.pulizie);
  const cleanerName = (id) => s.cleaners.find((c) => c.id === id)?.name;
  const open = openId && s.cleanings.find((c) => c.id === openId);
  if (open) return <AdminCleaningDetail cleaning={open} clients={clients} onBack={() => setOpenId(null)} />;
  const aptEdit = aptOpen && s.apartments.find((a) => a.id === aptOpen);
  if (aptEdit) return <ApartmentSettings apt={aptEdit} cleaners={s.cleaners} admin clientName={clients.find((c) => c.id === aptEdit.clientId)?.name} onCreateOrder={onCreateOrder} onBack={() => setAptOpen(null)} />;
  const openRef = (ref) => {
    const [k, id] = String(ref).split(":");
    if (k === "cleaning" && s.cleanings.some((c) => c.id === id)) setOpenId(id);
    if (k === "apt" && s.apartments.some((a) => a.id === id)) setAptOpen(id);
  };
  // Appartamenti che usano il servizio pulizie (clienti attivi, non esclusi)
  const serviceApts = s.apartments.filter((a) => s.services[a.clientId]?.pulizie && !a.pulizieOff);
  const calCleanings = aptFilter ? s.cleanings.filter((c) => c.apartmentId === aptFilter) : s.cleanings.filter((c) => serviceApts.some((a) => a.id === c.apartmentId));
  const clOpen = cleanerOpen && s.cleaners.find((c) => c.id === cleanerOpen);
  if (clOpen) {
    return (
      <div className="px-6 pt-5 pb-8">
        <Header title={clOpen.name} subtitle={`${clOpen.email}${clOpen.phone ? ` · ${clOpen.phone}` : ""}`} onBack={() => setCleanerOpen(null)} />
        {clOpen.ownerClientId ? <p className="text-xs text-blue-700 mb-3">Addetta di {clients.find((c) => String(c.id) === String(clOpen.ownerClientId))?.name || "un cliente"} (gestita dall'host).</p> : <HoursPanel cleanerId={clOpen.id} admin />}
        <DeleteCleaner cleaner={clOpen} onDone={() => setCleanerOpen(null)} />
      </div>
    );
  }

  return (
    <div className="px-6 pt-5 pb-8">
      <Header title="Pulizie" subtitle={`${activeClients.length} clienti · ${serviceApts.length} appartamenti con servizio attivo`} />
      <SaveBanner />
      <SqlV3Banner />
      <NewsList to="admin" kinds={["conferma", "prenotazione", "info", "fatta", "kit", "calendario"]} onOpen={openRef} />
      {(toAssign.length > 0 || toPay.length > 0) && (
        <div className="space-y-2 mb-4">
          {toAssign.length > 0 && (
            <button onClick={() => { setTab("calendario"); setOpenId([...toAssign].sort((a, b) => a.date.localeCompare(b.date))[0].id); }} className="w-full border border-rose-200 bg-rose-50 rounded-2xl p-3 flex items-center gap-3 text-left">
              <span className="w-8 h-8 rounded-full bg-rose-600 text-white flex items-center justify-center text-sm font-bold">{toAssign.length}</span>
              <span className="flex-1 text-sm font-bold text-rose-800">{toAssign.length === 1 ? "Pulizia da assegnare" : "Pulizie da assegnare"}</span>
              <ChevronRight size={18} className="text-rose-500" />
            </button>
          )}
          {toPay.length > 0 && (
            <button onClick={() => setTab("impostazioni")} className="w-full border border-amber-200 bg-amber-50 rounded-2xl p-3 flex items-center gap-3 text-left">
              <span className="w-8 h-8 rounded-full bg-amber-500 text-white flex items-center justify-center"><Gift size={16} /></span>
              <span className="flex-1 text-sm font-bold text-amber-800">Premi da pagare: {toPay.reduce((t, b) => t + b.amount, 0)} €</span>
              <ChevronRight size={18} className="text-amber-600" />
            </button>
          )}
        </div>
      )}
      <Tabs
        items={[
          { key: "calendario", label: "Calendario" },
          { key: "appartamenti", label: "Appartamenti" },
          { key: "addette", label: "Addette" },
          { key: "impostazioni", label: `Impostazioni${toPay.length ? " · premi" : ""}` },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === "calendario" && (
        <>
          <select value={aptFilter} onChange={(e) => setAptFilter(e.target.value)} className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-sm bg-white mb-3 font-semibold text-gray-800">
            <option value="">Tutte le strutture ({serviceApts.length})</option>
            {clients.filter((c) => serviceApts.some((a) => a.clientId === c.id)).map((c) => (
              <optgroup key={c.id} label={c.name}>
                {serviceApts.filter((a) => a.clientId === c.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </optgroup>
            ))}
          </select>
          <TurniCalendar cleanings={calCleanings} apt={(id) => s.apartments.find((a) => a.id === id)} onOpen={setOpenId} variant="gestione" cleanerName={cleanerName} />
        </>
      )}

      {tab === "appartamenti" && (
        <>
          {serviceApts.length === 0 && <p className="text-sm text-gray-500 py-4 text-center">Nessun appartamento: attiva il servizio pulizie a un cliente dalla sua scheda.</p>}
          {clients.filter((c) => serviceApts.some((a) => a.clientId === c.id)).map((cl) => (
            <div key={cl.id} className="mb-4">
              <div className="text-xs font-bold text-gray-600 mb-2">{cl.name}</div>
              {serviceApts.filter((a) => a.clientId === cl.id).map((a) => {
                const st = P.kitStatus(s, a);
                const flat = P.flatMin(a);
                const next = s.cleanings.filter((c) => c.apartmentId === a.id && !["fatta", "annullata"].includes(c.status)).sort((x, y) => x.date.localeCompare(y.date))[0];
                return (
                  <Card key={a.id} onClick={() => setAptOpen(a.id)}>
                    <div className="flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-gray-900">{a.name}</div>
                        <div className="text-xs text-gray-500 truncate flex items-center gap-1"><MapPin size={11} /> {a.address || "Indirizzo mancante"}{!P.mapsHref(a) ? " · senza posizione" : ""}</div>
                      </div>
                      <ChevronRight size={18} className="text-gray-400 shrink-0" />
                    </div>
                    <div className="flex gap-2 mt-3 text-[11px]">
                      <span className={`flex-1 rounded-lg px-2 py-1.5 ${flat == null ? "bg-amber-50 text-amber-800" : "bg-gray-50 text-gray-700"}`}>Forfait: <b>{flat == null ? "da impostare" : P.hm(flat)}</b></span>
                      <span className={`flex-1 rounded-lg px-2 py-1.5 ${st.request ? "bg-blue-50 text-blue-800" : st.kits != null && st.kits <= 1 ? "bg-rose-50 text-rose-700" : "bg-gray-50 text-gray-700"}`}>Kit: <b>{st.request ? `consegna ${st.request.due ? dayLabel(st.request.due) : ""}` : st.kits == null ? (st.ready ? "da contare" : "—") : String(Math.max(0, Math.floor(st.kits * 10) / 10)).replace(".", ",")}</b></span>
                      <span className="flex-1 rounded-lg px-2 py-1.5 bg-gray-50 text-gray-700">Prossima: <b>{next ? dayLabel(next.date) : "—"}</b></span>
                    </div>
                  </Card>
                );
              })}
            </div>
          ))}
        </>
      )}

      {tab === "addette" && (
        <>
          {s.cleaners.filter((cl) => !cl.ownerClientId).map((cl) => {
            const st = P.cleanerStats(s, cl.id);
            const b = P.bonusesOf(s, cl.id);
            const due = b.filter((x) => !x.paid).reduce((t, x) => t + x.amount, 0);
            const upcoming = s.cleanings.filter((c) => !["fatta", "annullata"].includes(c.status) && (c.cleanerId === cl.id || (c.helpers || []).some((h) => h.cleanerId === cl.id))).length;
            return (
              <Card key={cl.id} onClick={() => setCleanerOpen(cl.id)}>
                <div className="flex items-center gap-3">
                  <Avatar name={cl.name} />
                  <div className="flex-1">
                    <div className="font-bold text-gray-900">{cl.name}</div>
                    <div className="text-xs text-gray-500">{upcoming} turni in programma</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-gray-900 flex items-center gap-1 justify-end">
                      {st.count ? fmtAvg(st.avg) : "—"} <Star size={14} className="text-amber-400 fill-amber-400" />
                    </div>
                    <div className="text-[11px] text-gray-500">{st.count} valutazioni</div>
                  </div>
                </div>
                <div className="flex gap-2 mt-3 text-xs">
                  <span className="flex-1 bg-gray-50 rounded-lg px-2.5 py-1.5 text-gray-700">Ore {monthName(monthOf()).split(" ")[0]}: <b>{hm(P.hoursFor(s, cl.id, monthOf()).totalMin)}</b></span>
                  <span className="flex-1 bg-gray-50 rounded-lg px-2.5 py-1.5 text-gray-700">Premi: <b>{b.reduce((t, x) => t + x.amount, 0)} €</b></span>
                  <span className={`flex-1 rounded-lg px-2.5 py-1.5 ${due ? "bg-amber-50 text-amber-800" : "bg-gray-50 text-gray-700"}`}>Da pagare: <b>{due} €</b></span>
                </div>
              </Card>
            );
          })}
          {s.cleaners.some((cl) => cl.ownerClientId) && (
            <div className="mb-3">
              <div className="text-xs font-bold text-gray-600 mb-2 mt-2">Addette dei clienti che gestiscono da sé</div>
              {s.cleaners.filter((cl) => cl.ownerClientId).map((cl) => (
                <button key={cl.id} onClick={() => setCleanerOpen(cl.id)} className="w-full flex items-center gap-3 border border-gray-200 rounded-xl px-3 py-2 mb-1.5 text-left">
                  <Avatar name={cl.name} size="w-8 h-8 text-xs" />
                  <span className="flex-1 text-sm text-gray-900">{cl.name}<span className="block text-[11px] text-gray-500">{clients.find((c) => String(c.id) === String(cl.ownerClientId))?.name || "Cliente"}</span></span>
                  <ChevronRight size={16} className="text-gray-400" />
                </button>
              ))}
            </div>
          )}
          {adding ? (
            <div className="border border-gray-200 rounded-2xl p-4 space-y-2">
              <div className="text-sm font-bold text-gray-900">Nuova addetta</div>
              <Input placeholder="Nome e cognome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Input placeholder="Email (per l'accesso)" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <Input placeholder="Telefono" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <p className="text-[11px] text-gray-500">Poi dille di aprire l'app e scegliere "Sei un'addetta alle pulizie? Attiva il tuo account", con questa stessa email.</p>
              <div className="flex gap-2 pt-1">
                <button onClick={() => setAdding(false)} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold">Annulla</button>
                <button onClick={() => { if (!form.name.trim()) return; P.addCleaner(form); setForm({ name: "", email: "", phone: "" }); setAdding(false); }} className="flex-1 bg-gray-900 text-white rounded-lg py-2 text-sm font-semibold">Crea account</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setAdding(true)} className="w-full border border-dashed border-gray-300 rounded-2xl py-3 text-sm font-semibold text-gray-700 flex items-center justify-center gap-2">
              <Plus size={16} /> Aggiungi addetta
            </button>
          )}
        </>
      )}

      {tab === "impostazioni" && (
        <>
          <AssignModeCard />
          <div className="border border-gray-200 rounded-2xl p-4 mb-3">
            <div className="text-sm font-bold text-gray-900">Gruppo WhatsApp Segnalazioni</div>
            <p className="text-xs text-gray-500 mb-2">Link d'invito del gruppo (WhatsApp → gruppo → Invita tramite link). Le addette lo aprono dopo una segnalazione per mandare le foto.</p>
            <Input placeholder="https://chat.whatsapp.com/…" value={s.settings.waGroupUrl || ""} onChange={(e) => P.setSetting("waGroupUrl", e.target.value.trim())} />
          </div>
          <Stepper
            title="Valutazione dell'host"
            help="Dopo questo numero di pulizie della stessa addetta, all'host compare la richiesta di valutazione."
            value={s.settings.reviewEvery}
            unit="pulizie"
            onChange={(v) => P.setSetting("reviewEvery", Math.max(1, v))}
          />
          <Stepper
            title="Premio dell'azienda"
            help="Lo paghi tu all'addetta per ogni valutazione a 5 stelle dell'host."
            value={s.settings.bonusPerFive}
            unit="€ per ogni 5 stelle"
            onChange={(v) => P.setSetting("bonusPerFive", Math.max(0, v))}
          />
          <div className="text-xs font-bold text-gray-600 mb-2 mt-5">Premi da pagare</div>
          {toPay.length === 0 && <p className="text-sm text-gray-500 mb-3">Nessun premio in sospeso.</p>}
          {toPay.map((b) => (
            <div key={b.review.id} className="border border-amber-200 bg-amber-50 rounded-2xl p-3 mb-2 flex items-center gap-3">
              <div className="flex-1">
                <div className="text-sm font-bold text-gray-900">{cleanerName(b.review.cleanerId)} · {b.amount} €</div>
                <div className="text-xs text-gray-600">5 stelle da {clients.find((c) => c.id === b.review.clientId)?.name || "host"} · {dayLabel(b.review.date)}</div>
              </div>
              <button onClick={() => P.payBonus(b.review.id)} className="bg-gray-900 text-white rounded-lg px-3 py-2 text-xs font-bold">Segna pagato</button>
            </div>
          ))}
          <div className="text-xs font-bold text-gray-600 mb-2 mt-5">Ultime valutazioni</div>
          {[...s.reviews].sort((x, y) => y.date.localeCompare(x.date)).map((r) => (
            <div key={r.id} className="border-t border-gray-100 py-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-gray-900">{cleanerName(r.cleanerId)}</span>
                <span className="flex">{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={13} className={n <= r.rating ? "text-amber-400 fill-amber-400" : "text-gray-300"} />)}</span>
              </div>
              <div className="text-xs text-gray-500">{clients.find((c) => c.id === r.clientId)?.name || "Host"} · {dayLabel(r.date)} · Ospiti: {r.guests}</div>
              {r.note && <div className="text-xs text-gray-700 mt-1">“{r.note}”</div>}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

const ASSIGNED_BY = {
  preferita: "Assegnata in automatico (addetta preferita)",
  auto: "Assegnata in automatico (addetta libera)",
  lavanderia: "Assegnata da te",
};
const HELP_REASONS = ["Pulizia profonda", "Più appartamenti insieme", "Check-in ravvicinato", "Altro"];

function AdminCleaningDetail({ cleaning: c, clients, onBack }) {
  const s = P.usePulizie();
  const [helpOpen, setHelpOpen] = useState(false);
  const [helper, setHelper] = useState("");
  const [reason, setReason] = useState(HELP_REASONS[0]);
  const [err, setErr] = useState("");
  const apt = s.apartments.find((a) => a.id === c.apartmentId);
  const client = clients.find((x) => x.id === apt.clientId);
  const busyAt = (id) => s.cleanings.some((x) => x.id !== c.id && x.date === c.date && x.time === c.time && (x.cleanerId === id || (x.helpers || []).some((h) => h.cleanerId === id)));
  const helpers = c.helpers || [];
  const candidates = s.cleaners.filter((cl) => cl.id !== c.cleanerId && !helpers.some((h) => h.cleanerId === cl.id));
  return (
    <div className="px-6 pt-5 pb-8">
      <Header title={apt.name} subtitle={`${client?.name || ""} · ${dayLabel(c.date)} · ${c.time} · da ${c.source}${c.guests ? ` · ${c.guests} ospiti` : ""}`} onBack={onBack} right={<Badge kind={c.status} />} />
      {c.note && <div className="border border-amber-200 bg-amber-50 rounded-2xl p-3 mb-3 text-sm text-amber-800"><b>Nota dell'host:</b> {c.note}</div>}
      <BlockedConfirm c={c} />
      <NextStayBox c={c} />
      <IssuesBox c={c} />
      <AdminMarkDone c={c} />
      <ReportBox c={c} apt={apt} />
      <BedsBox c={c} apt={apt} />
      <NotesBox c={c} from="admin" by="Lavanderia" />
      <MapLink apt={apt} />
      {c.status !== "fatta" && c.status !== "annullata" && c.status !== "da_confermare" && <CancelCleaning cleaning={c} onDone={onBack} />}

      {c.status !== "da_confermare" && <>
      <div className="border border-gray-200 rounded-2xl p-4 mb-3">
        <div className="text-sm font-bold text-gray-900 mb-2">Addetta</div>
        <select value={c.cleanerId || ""} onChange={(e) => P.assignCleaner(c.id, e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm bg-white">
          <option value="">— Scegli addetta —</option>
          {P.cleanersFor(s, apt.clientId).map((cl) => <option key={cl.id} value={cl.id}>{cl.name}{busyAt(cl.id) ? " (impegnata a quest'ora)" : ""}</option>)}
        </select>
        {P.modeOf(s, apt.clientId) === "host" && <p className="text-[11px] text-blue-700 mt-2">Pulizie gestite dall'host con le sue addette.</p>}
        <p className={`text-xs mt-2 ${c.cleanerId ? "text-gray-600" : "text-rose-700 font-semibold"}`}>
          {c.cleanerId ? ASSIGNED_BY[c.assignedBy] || "Assegnata" : "Nessuna addetta libera trovata: scegli tu."}
        </p>
      </div>

      <div className="border border-gray-200 rounded-2xl p-4 mb-3">
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-bold text-gray-900">Aiuto</div>
          <span className="text-xs text-gray-500">{helpers.length ? `${helpers.length} in più` : "Nessuno"}</span>
        </div>
        {helpers.map((h) => (
          <div key={h.cleanerId} className="flex items-center gap-3 py-2 border-t border-gray-100">
            <Avatar name={s.cleaners.find((x) => x.id === h.cleanerId)?.name || "?"} size="w-8 h-8 text-xs" />
            <div className="flex-1">
              <div className="text-sm font-semibold text-gray-900">{s.cleaners.find((x) => x.id === h.cleanerId)?.name}</div>
              <div className="text-xs text-gray-500">{h.reason}</div>
            </div>
            <button onClick={() => P.removeHelper(c.id, h.cleanerId)} className="text-xs font-semibold text-rose-600">Togli</button>
          </div>
        ))}
        {helpOpen ? (
          <div className="border-t border-gray-100 pt-3 mt-1 space-y-3">
            <select value={helper} onChange={(e) => { setHelper(e.target.value); setErr(""); }} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm bg-white">
              <option value="">— Chi aiuta? —</option>
              {candidates.map((cl) => <option key={cl.id} value={cl.id}>{cl.name}{busyAt(cl.id) ? " (impegnata a quest'ora)" : ""}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              {HELP_REASONS.map((r) => (
                <button key={r} onClick={() => setReason(r)} className={`rounded-xl border px-2 py-2 text-xs font-semibold ${reason === r ? "bg-gray-900 border-gray-900 text-white" : "border-gray-300 text-gray-800"}`}>{r}</button>
              ))}
            </div>
            {err && <p className="text-sm text-rose-600">{err}</p>}
            <div className="flex gap-2">
              <button onClick={() => setHelpOpen(false)} className="flex-1 border border-gray-300 rounded-lg py-2.5 text-sm font-semibold">Annulla</button>
              <button onClick={() => { if (!helper) return setErr("Scegli chi aiuta."); P.addHelper(c.id, helper, reason); setHelper(""); setHelpOpen(false); }} className="flex-1 bg-gray-900 text-white rounded-lg py-2.5 text-sm font-bold">Aggiungi</button>
            </div>
          </div>
        ) : (
          candidates.length > 0 && c.status !== "fatta" && (
            <button onClick={() => setHelpOpen(true)} className="w-full border border-gray-300 rounded-xl py-2.5 mt-2 text-sm font-semibold text-gray-800 flex items-center justify-center gap-2"><Plus size={15} /> Aggiungi aiuto</button>
          )
        )}
      </div>
      </>}


    </div>
  );
}

function Stepper({ title, help, value, unit, onChange }) {
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-3">
      <div className="text-sm font-bold text-gray-900">{title}</div>
      <p className="text-xs text-gray-500 mb-3">{help}</p>
      <div className="flex items-center justify-between">
        <button onClick={() => onChange(value - 1)} className="w-10 h-10 rounded-full border border-gray-300 text-lg font-bold" aria-label="Diminuisci">−</button>
        <div className="text-center">
          <div className="text-2xl font-bold text-gray-900">{value}</div>
          <div className="text-xs text-gray-600">{unit}</div>
        </div>
        <button onClick={() => onChange(value + 1)} className="w-10 h-10 rounded-full border border-gray-300 text-lg font-bold" aria-label="Aumenta">+</button>
      </div>
    </div>
  );
}

// =====================================================================
// HOST: valutazione periodica dell'addetta (ogni N pulizie, all'accesso)
// =====================================================================
const GUEST_FEEDBACK = ["Molto soddisfatti", "Soddisfatti", "Qualche lamentela", "Lamentele frequenti"];
export function RatingPrompt({ client }) {
  const s = P.usePulizie();
  const [value, setValue] = useState(0);
  const [guests, setGuests] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [thanks, setThanks] = useState(null);
  if (!s.services[client.id]?.pulizie) return null;
  if (thanks) {
    const cl = thanks;
    return (
      <div className="absolute inset-0 z-30 bg-black/40 flex items-end">
        <div className="bg-white w-full rounded-t-3xl p-6 pb-7 text-center">
          <div className="w-14 h-14 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center mx-auto mb-3"><Heart size={26} /></div>
          <div className="text-lg font-bold text-gray-900">Grazie per le 5 stelle!</div>
          <p className="text-sm text-gray-600 mt-2 mb-5 px-2">
            Una mancia a {cl.name.split(" ")[0]}, anche piccola, sarebbe molto gradita per mantenere alto il servizio.
          </p>
          {cl.tipLinks.map((l) => (
            <a key={l.id} href={l.url.startsWith("http") ? l.url : "#"} target="_blank" rel="noreferrer" onClick={() => P.tipLinkOpened(cl.id, l.label, client.name)} className="block w-full border border-gray-300 rounded-xl py-3 text-sm font-bold text-gray-900 mb-2">
              Lascia una mancia con {l.label}
            </a>
          ))}
          <button onClick={() => setThanks(null)} className="w-full text-sm text-gray-600 font-semibold mt-2 py-2">Non ora</button>
        </div>
      </div>
    );
  }
  if (s.ratingSnoozed[client.id]) return null;
  const pend = P.pendingReview(s, client.id);
  if (!pend) return null;
  const cleaner = pend.cleaner;
  const submit = () => {
    if (!value) return setErr("Scegli da 1 a 5 stelle.");
    if (!guests) return setErr("Indica cosa dicono gli ospiti.");
    P.addReview({ clientId: client.id, clientName: client.name, cleanerId: cleaner.id, rating: value, guests, note, covered: pend.count });
    if (value === 5 && cleaner.tipLinks.length) setThanks(cleaner);
    setValue(0); setGuests(""); setNote(""); setErr("");
  };
  return (
    <div className="absolute inset-0 z-30 bg-black/40 flex items-end">
      <div className="bg-white w-full rounded-t-3xl p-6 pb-7 max-h-full overflow-y-auto">
        <div className="flex items-center gap-3 mb-4">
          <Avatar name={cleaner.name} size="w-12 h-12 text-base" />
          <div className="flex-1">
            <div className="font-bold text-gray-900">Come ti stai trovando con {cleaner.name.split(" ")[0]}?</div>
            <div className="text-xs text-gray-500">Ha completato {pend.count} pulizie per te dall'ultima valutazione</div>
          </div>
        </div>
        <Stars value={value} onChange={(v) => { setValue(v); setErr(""); }} size={34} />
        <div className="text-sm font-bold text-gray-900 mt-5 mb-2">Cosa dicono gli ospiti delle pulizie?</div>
        <div className="grid grid-cols-2 gap-2 mb-3">
          {GUEST_FEEDBACK.map((g) => (
            <button key={g} onClick={() => { setGuests(g); setErr(""); }} className={`rounded-xl border px-2 py-2.5 text-sm font-semibold ${guests === g ? "bg-gray-900 border-gray-900 text-white" : "border-gray-300 text-gray-800"}`}>{g}</button>
          ))}
        </div>
        <TextArea placeholder="Vuoi aggiungere qualcosa? (facoltativo)" value={note} onChange={(e) => setNote(e.target.value)} />
        {err && <p className="text-sm text-rose-600 mt-2">{err}</p>}
        <button onClick={submit} className="w-full rounded-xl py-3.5 font-bold bg-gray-900 text-white mt-4">Invia valutazione</button>
        <button onClick={() => P.snoozeRating(client.id)} className="w-full text-sm text-gray-600 font-semibold mt-2 py-2">Più tardi</button>
      </div>
    </div>
  );
}

// =====================================================================
// HOST: sezione Pulizie
// =====================================================================
export function PulizieHostScreen({ client }) {
  const s = P.usePulizie();
  const [tab, setTab] = useState("calendario");
  const [aptId, setAptId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [detailId, setDetailId] = useState(null);
  const myApts = s.apartments.filter((a) => a.clientId === client.id && !a.pulizieOff);
  const ids = myApts.map((a) => a.id);
  const mine = s.cleanings.filter((c) => ids.includes(c.apartmentId));
  const cleanerName = (id) => s.cleaners.find((c) => c.id === id)?.name;
  const hostMode = P.modeOf(s, client.id) === "host";
  // una sola addetta: le pulizie ancora senza addetta vanno a lei
  const single = hostMode && P.cleanersFor(s, client.id).length === 1;
  const unassigned = mine.filter((c) => c.status === "da_assegnare" && !c.cleanerId).length;
  useEffect(() => { if (single && unassigned) P.autoAssignSingle(client.id); }, [single, unassigned, client.id]);

  const detail = detailId && s.cleanings.find((c) => c.id === detailId);
  if (detail) return <CleaningDetail cleaning={detail} hostName={client.name} onBack={() => setDetailId(null)} onAddCleaner={() => { setDetailId(null); setTab("addette"); }} />;
  if (aptId) return <ApartmentSettings apt={s.apartments.find((a) => a.id === aptId)} cleaners={s.cleaners} clientName={client.name} onBack={() => setAptId(null)} />;

  return (
    <div className="px-6 pt-5 pb-8 relative">
      <Header title="Pulizie" subtitle={hostMode ? "Le gestisci tu con le tue addette" : "Gestite dalla lavanderia"} />
      <SaveBanner />
      <NewsList to={`client:${client.id}`} kinds={["conferma", "prenotazione", "info", "segnalazione", "calendario"]} onOpen={(ref) => { const [k, id] = String(ref).split(":"); if (k === "cleaning" && s.cleanings.some((c) => c.id === id)) setDetailId(id); }} />
      <BedsPrompt apts={myApts} />
      <div data-tour="pulizie-tabs"><Tabs items={[{ key: "calendario", label: "Calendario" }, ...(hostMode ? [{ key: "addette", label: "Addette" }] : []), { key: "impostazioni", label: "Impostazioni" }]} active={tab} onChange={setTab} /></div>
      <Coach id="pulizie" steps={[
        { target: "pulizie-tabs", title: "Le tue pulizie", text: "In Calendario vedi ogni pulizia con data, ospiti in arrivo e chi la fa. Toccala per i dettagli." },
        { target: "pulizie-tabs", title: "Collega il calendario", text: "Apri Impostazioni e scegli l'appartamento: incolla il link del calendario (Airbnb, Booking o channel manager). Da lì le pulizie si creano da sole." },
        hostMode && { target: "pulizie-tabs", title: "Le tue addette", text: "In Addette aggiungi chi pulisce per te: riceveranno i turni nella loro app." },
      ]} />
      {tab === "addette" && hostMode && <HostCleaners client={client} />}

      {tab === "calendario" && (
        <>
          <button onClick={() => setAdding(true)} className="w-full border border-gray-300 rounded-xl py-2.5 mb-4 text-sm font-semibold text-gray-800 flex items-center justify-center gap-2">
            <Plus size={16} /> Aggiungi pulizia (prenotazione diretta)
          </button>
          <TurniCalendar cleanings={mine} apt={(id) => s.apartments.find((a) => a.id === id)} onOpen={setDetailId} variant="gestione" cleanerName={cleanerName} />
          <p className="text-[11px] text-gray-500 text-center mt-3 flex items-center justify-center gap-1"><RefreshCw size={12} /> Calendari aggiornati ogni 30 minuti</p>
        </>
      )}

      {tab === "impostazioni" && (
        <>
          <div className="text-xs font-bold text-gray-600 mb-2">I tuoi appartamenti</div>
          {myApts.map((a) => {
            const links = P.activeLinks(a);
            const cm = a.icalLinks.some(P.isChannelManager);
            return (
              <Card key={a.id} onClick={() => setAptId(a.id)}>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-gray-900">{a.name}</div>
                    <div className="text-xs text-gray-500">{cm ? "Collegato al channel manager" : `${links.length} calendari collegati`} · check-out {a.checkoutTime}</div>
                  </div>
                  <ChevronRight size={18} className="text-gray-400" />
                </div>
              </Card>
            );
          })}
          <button
            onClick={() => setAptId(P.addApartment(client.id, `Appartamento ${myApts.length + 1}`))}
            className="w-full border border-dashed border-gray-300 rounded-2xl py-3 text-sm font-semibold text-gray-700 flex items-center justify-center gap-2"
          >
            <Plus size={16} /> Aggiungi appartamento
          </button>
        </>
      )}

      {adding && <ManualCleaningSheet apartments={myApts} onClose={() => setAdding(false)} />}
    </div>
  );
}

function CleaningDetail({ cleaning: c, onBack, hostName, onAddCleaner }) {
  const s = P.usePulizie();
  const apt = s.apartments.find((a) => a.id === c.apartmentId);
  const cleaner = s.cleaners.find((x) => x.id === c.cleanerId);
  const kind = badgeKind(c);
  return (
    <div className="px-6 pt-5 pb-8">
      <Header title={apt.name} subtitle={`${dayLabel(c.date)} · ${c.time} · da ${c.source}${c.guests ? ` · ${c.guests} ospiti` : ""}`} onBack={onBack} right={<Badge kind={kind} />} />
      <div className="border border-gray-200 rounded-2xl p-4 mb-3 flex items-center gap-3">
        {cleaner ? <Avatar name={cleaner.name} /> : <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center"><User size={18} /></div>}
        <div className="flex-1">
          <div className="font-bold text-gray-900">{cleaner ? cleaner.name : "Nessuna addetta"}</div>
          <div className="text-xs text-gray-500">
            {c.status === "fatta" ? "Pulizia completata" : cleaner ? `Turno ${apt.cleaningFrom}–${apt.cleaningTo}` : P.modeOf(s, apt.clientId) === "host" ? "Da assegnare: scegli tu chi la fa, qui sotto" : "La lavanderia sta assegnando la pulizia"}
          </div>
        </div>
      </div>
      <BlockedConfirm c={c} />
      <NextStayBox c={c} />
      <IssuesBox c={c} />
      <ReportBox c={c} apt={apt} forHost />
      <BedsBox c={c} apt={apt} />
      <HostAssignBox c={c} apt={apt} onAddCleaner={onAddCleaner} />
      <NotesBox c={c} from="client" by={hostName || "Host"} />
      <KitPanel apt={apt} byName={hostName || "Host"} />
      {(c.helpers || []).length > 0 && (
        <div className="border border-gray-200 rounded-2xl p-4 mb-3">
          <div className="text-sm font-bold text-gray-900 mb-2">Con l'aiuto di</div>
          {c.helpers.map((h) => (
            <div key={h.cleanerId} className="text-sm text-gray-700">{s.cleaners.find((x) => x.id === h.cleanerId)?.name} · <span className="text-gray-500">{h.reason}</span></div>
          ))}
        </div>
      )}
      {c.status !== "fatta" && c.status !== "annullata" && <CancelCleaning cleaning={c} onDone={onBack} />}
    </div>
  );
}

// Annulla una pulizia (es. prenotazione cancellata o data solo bloccata): resta annullata anche ai prossimi aggiornamenti dei calendari
function CancelCleaning({ cleaning, onDone }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button onClick={() => setAsk(true)} className="w-full text-rose-600 text-sm font-semibold py-3">Annulla questa pulizia</button>;
  return (
    <div className="border border-rose-200 bg-rose-50 rounded-xl p-3 mt-2">
      <p className="text-sm text-rose-800 mb-2">Annullare la pulizia? L'addetta riceverà un avviso.</p>
      <div className="flex gap-2">
        <button onClick={() => setAsk(false)} className="flex-1 bg-white border border-gray-300 rounded-lg py-2 text-sm font-semibold">No</button>
        <button onClick={() => { P.cancelCleaning(cleaning.id); onDone(); }} className="flex-1 bg-rose-600 text-white rounded-lg py-2 text-sm font-semibold">Sì, annulla</button>
      </div>
    </div>
  );
}

function ManualCleaningSheet({ apartments, onClose }) {
  const [f, setF] = useState({ apartmentId: apartments[0]?.id || "", date: P.todayISO(), time: apartments[0]?.cleaningFrom || "10:00", note: "" });
  const [err, setErr] = useState("");
  const save = () => {
    if (!f.apartmentId || !f.date) return setErr("Scegli appartamento e data.");
    P.addManualCleaning(f);
    onClose();
  };
  return (
    <div className="fixed inset-0 z-40 bg-black/40 flex items-end justify-center">
      <div className="bg-white w-full max-w-md rounded-t-3xl p-6">
        <div className="flex items-center justify-between mb-1">
          <div className="font-bold text-gray-900 text-lg">Aggiungi pulizia</div>
          <button onClick={onClose} aria-label="Chiudi"><X size={20} className="text-gray-500" /></button>
        </div>
        <p className="text-xs text-gray-500 mb-4">Per prenotazioni dirette o da canali senza calendario collegato.</p>
        <label className="block text-xs font-bold text-gray-700 mb-1.5">Appartamento</label>
        <select value={f.apartmentId} onChange={(e) => setF({ ...f, apartmentId: e.target.value })} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white mb-3">
          {apartments.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <label className="text-xs font-bold text-gray-700">Giorno del check-out<Input type="date" value={f.date} onChange={(e) => { setF({ ...f, date: e.target.value }); setErr(""); }} /></label>
          <label className="text-xs font-bold text-gray-700">Inizio pulizia<Input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
        </div>
        <label className="block text-xs font-bold text-gray-700 mb-1.5">Nota per l'addetta</label>
        <Input placeholder="Es. 4 ospiti, aggiungere un letto singolo" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        {err && <p className="text-sm text-rose-600 mt-2">{err}</p>}
        <button onClick={save} className="w-full bg-gray-900 text-white rounded-xl py-3 font-bold mt-4">Aggiungi pulizia</button>
      </div>
    </div>
  );
}

// Nome, indirizzo e posizione esatta insieme (GPS sul posto oppure link di Google Maps)
function PlaceCard({ apt, up }) {
  const [msg, setMsg] = useState("");
  const [link, setLink] = useState(false);
  const info = apt.info || {};
  const href = P.mapsHref(apt);
  const gpsOn = info.lat != null && info.lat !== "";
  const setInfo = (f) => up({ info: { ...info, ...f } });
  const gps = () => {
    if (!navigator.geolocation) return setMsg("Questo telefono non permette di leggere la posizione.");
    setMsg("Cerco la posizione…");
    navigator.geolocation.getCurrentPosition(
      (p) => { setInfo({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }); setMsg(`Punto salvato (precisione ${Math.round(p.coords.accuracy)} m).`); },
      () => setMsg("Posizione non disponibile: consenti l'accesso alla posizione o incolla il link di Google Maps."),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-4 space-y-2">
      <div className="text-sm font-bold text-gray-900">Appartamento e posizione</div>
      <Input value={apt.name} placeholder="Nome appartamento" onChange={(e) => up({ name: e.target.value })} />
      <Input value={apt.address} placeholder="Indirizzo (via, civico, città)" onChange={(e) => up({ address: e.target.value })} />
      <div className="flex gap-2">
        <button onClick={gps} className="flex-1 border border-gray-300 rounded-lg py-2 text-xs font-semibold text-gray-800 flex items-center justify-center gap-1.5"><LocateFixed size={14} /> {gpsOn ? "Aggiorna punto GPS" : "Sono qui: usa GPS"}</button>
        <button onClick={() => setLink(!link)} className={`flex-1 border rounded-lg py-2 text-xs font-semibold flex items-center justify-center gap-1.5 ${info.mapUrl ? "border-gray-900 text-gray-900" : "border-gray-300 text-gray-800"}`}><Link size={14} /> Link Google Maps</button>
      </div>
      {link && <Input placeholder="Incolla il link (Condividi → Copia link)" value={info.mapUrl || ""} onChange={(e) => setInfo({ mapUrl: e.target.value.trim() })} />}
      <div className="flex items-center justify-between text-[11px]">
        {href ? <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-gray-800 flex items-center gap-1"><MapPin size={11} /> {gpsOn ? `Punto GPS ${info.lat}, ${info.lng}` : info.mapUrl ? "Link di Google Maps" : "Dall'indirizzo"} · apri</a> : <span className="text-rose-600">Nessuna posizione: l'addetta non vedrà la mappa</span>}
        {gpsOn && <button onClick={() => setInfo({ lat: null, lng: null })} className="font-semibold text-rose-600">Togli GPS</button>}
      </div>
      {msg && <p className="text-[11px] text-gray-600">{msg}</p>}
    </div>
  );
}

// Chi fa le pulizie dell'appartamento: dipende da chi le gestisce (lavanderia o host)
function WhoCleans({ apt, admin }) {
  const s = P.usePulizie();
  const host = P.modeOf(s, apt.clientId) === "host";
  const list = P.cleanersFor(s, apt.clientId);
  const up = (f) => P.updateApartment(apt.id, f);
  if (!host && !admin) {
    return (
      <div className="border border-gray-200 rounded-2xl p-4 mb-4">
        <div className="text-sm font-bold text-gray-900 mb-1">Chi fa le pulizie</div>
        <p className="text-xs text-gray-500">Le pulizie sono affidate alla lavanderia, che sceglie e organizza le addette.</p>
        <p className="text-[11px] text-gray-400 mt-2">Prezzo concordato: {apt.price} € a pulizia</p>
      </div>
    );
  }
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-4 space-y-2">
      <div className="text-sm font-bold text-gray-900">Chi fa le pulizie</div>
      <p className="text-xs text-gray-500">{host ? (admin ? "Gestite dall'host con le sue addette." : "L'addetta preferita riceve in automatico le nuove pulizie; puoi cambiarla su ogni pulizia.") : "Addetta preferita: riceve in automatico le nuove pulizie se è libera."}</p>
      <select value={apt.preferredCleanerId || ""} onChange={(e) => up({ preferredCleanerId: e.target.value || null })} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white">
        <option value="">{host ? "Nessuna (assegno io)" : "Decide la lavanderia"}</option>
        {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {host && !admin && (
        <label className="block text-xs text-gray-500">Compenso concordato con l'addetta (€ a pulizia)
          <Input type="number" min="0" step="1" inputMode="decimal" value={apt.info?.cleanerPay ?? ""} onChange={(e) => up({ info: { ...(apt.info || {}), cleanerPay: e.target.value === "" ? null : Number(e.target.value) } })} />
        </label>
      )}
    </div>
  );
}

export function ApartmentSettings({ apt, cleaners, onBack, admin, clientName, onCreateOrder }) {
  const [newLink, setNewLink] = useState("");
  const [syncMsg, setSyncMsg] = useState("");
  const doSync = async () => {
    setSyncMsg("Leggo i calendari…");
    try {
      const r = await P.syncIcal(apt.id);
      if (!r || !r.ok) return setSyncMsg(`Aggiornamento non riuscito: ${(r && r.error) || "riprova"}`);
      const fmt = (d) => String(d || "").split("-").reverse().slice(0, 2).join("/");
      const lines = [];
      (r.details || []).forEach((d) => {
        if (!d.ok) return lines.push(`${d.platform}: non letto (${d.error})`);
        lines.push(`${d.platform}${d.host ? ` (${d.host})` : ""}: ${d.events} eventi nel calendario`);
        if (d.generatedAt) lines.push(`  calendario aggiornato dal portale il ${d.generatedAt}: le modifiche fatte dopo arriveranno quando il portale lo rigenera`);
        const up = d.upcoming || [];
        if (!up.length) lines.push("  nessuna prenotazione futura nel calendario");
        up.forEach((e) => lines.push(`  ${fmt(e.start)} → ${fmt(e.end)}${e.guests ? ` · ${e.guests} ospiti` : " · ospiti non indicati"}${e.blocked ? " (data bloccata)" : ""}${e.cancelled ? " (cancellata)" : ""}`));
        lines.push((d.checkouts || []).length ? `  check-out usati per le pulizie: ${d.checkouts.map(fmt).join(", ")}` : "  nessun check-out nei prossimi 4 mesi");
      });
      if (!(r.details || []).length) lines.push("Nessun link iCal salvato su questo appartamento.");
      if ((r.ignored || []).length) lines.push(`Ignorati perché c'è il channel manager: ${r.ignored.join(", ")}`);
      lines.unshift(r.created ? `${r.created} nuove pulizie create.` : "Nessuna nuova pulizia (le date trovate erano già presenti o non ce n'erano).");
      if (r.cancelled) lines.push(`${r.cancelled} pulizie annullate perché la prenotazione non c'è più.`);
      if (r.cancelSkipped) lines.push(`Attenzione: ${r.cancelSkipped}.`);
      setSyncMsg(lines.join("\n"));
    } catch (e) {
      setSyncMsg(`Aggiornamento non riuscito: ${e.message || e}`);
    }
  };
  const up = (f) => P.updateApartment(apt.id, f);
  const platformOf = (url) => {
    const u = url.toLowerCase();
    if (u.includes("airbnb")) return "Airbnb";
    if (u.includes("booking.com")) return "Booking";
    if (u.includes("vrbo") || u.includes("homeaway")) return "Vrbo";
    const cm = ["smoobu", "beds24", "octorate", "krossbooking", "hostaway", "lodgify", "guesty", "hospitable", "avantio", "rentalsunited"].find((x) => u.includes(x));
    return cm ? `Channel manager (${cm[0].toUpperCase() + cm.slice(1)})` : "Altro calendario";
  };
  return (
    <div className="px-6 pt-5 pb-8">
      <Header title={apt.name} subtitle={admin ? `${clientName || "Cliente"} · impostazioni pulizie` : "Impostazioni pulizie"} onBack={onBack} />
      <SqlV3Banner />
      <PlaceCard apt={apt} up={up} />
      {admin && (
        <div className="border border-gray-900 rounded-2xl p-4 mb-4 space-y-3">
          <div className="text-sm font-bold text-gray-900">Solo lavanderia</div>
          <div className="grid grid-cols-2 gap-2 text-xs text-gray-600">
            <label>Ore a forfait per pulizia
              <Input type="number" step="0.25" min="0" inputMode="decimal" placeholder="es. 2,5" value={apt.info?.hoursFlat ?? ""} onChange={(e) => up({ info: { ...(apt.info || {}), hoursFlat: e.target.value === "" ? null : Number(String(e.target.value).replace(",", ".")) } })} />
            </label>
            <label>Prezzo a pulizia (€)
              <Input type="number" step="1" min="0" inputMode="decimal" value={apt.price ?? 0} onChange={(e) => up({ price: Number(e.target.value) || 0 })} />
            </label>
          </div>
          <p className="text-[11px] text-gray-500">{P.flatMin(apt) != null ? `Ogni pulizia vale ${P.hm(P.flatMin(apt))} per l'addetta (e per chi aiuta), più il tempo extra che segnala lei con il motivo.` : "Senza forfait le ore delle pulizie restano a zero: impostalo."}</p>
        </div>
      )}
      <div data-tour="letti"><BedsEditor apt={apt} /></div>
      <HostTasksEditor apt={apt} />
      <KitPanel apt={apt} byName={admin ? "Lavanderia" : clientName || "Host"} admin={admin} onCreateOrder={onCreateOrder} />
      {!admin && <Coach id="struttura-pulizie" steps={[
        { target: "calendari", title: "1. Collega il calendario", text: "Incolla qui il link iCal del tuo calendario (Airbnb → Calendario → Esporta, oppure il link del channel manager). Ogni check-out crea una pulizia." },
        { target: "letti", title: "2. Quanti letti ci sono?", text: "Con i letti l'app sa quali preparare in base agli ospiti e quanta biancheria serve." },
        { target: "tasks", title: "3. Promemoria per l'addetta", text: "Scrivi le cose da non dimenticare: l'addetta le spunta a ogni pulizia." },
      ]} />}
      <div className="border border-gray-200 rounded-2xl p-4 mb-4" data-tour="calendari">
        <div className="text-sm font-bold text-gray-900 mb-1">Calendari delle prenotazioni</div>
        <p className="text-xs text-gray-500 mb-3">Se usi un channel manager basta il suo link di esportazione iCal: contiene tutte le prenotazioni, anche quelle dirette. Altrimenti aggiungi un link per ogni portale. Ogni check-out crea una pulizia, senza doppioni.</p>
        {apt.icalLinks.some(P.isChannelManager) && (
          <div className="text-xs text-emerald-800 bg-emerald-50 rounded-xl px-3 py-2 mb-2">Channel manager collegato: le pulizie arrivano solo da lì. Gli altri link vengono ignorati.</div>
        )}
        {apt.icalLinks.map((l) => {
          const used = P.activeLinks(apt).includes(l);
          return (
          <div key={l.id} className={`flex items-center gap-2 py-1.5 text-sm ${used ? "" : "opacity-50"}`}>
            {used ? <Check size={15} className="text-emerald-600 shrink-0" /> : <X size={15} className="text-gray-400 shrink-0" />}
            <span className="font-semibold text-gray-800">{l.platform}{!used && <span className="font-normal text-gray-500"> · ignorato</span>}</span>
            <span className="text-xs text-gray-400 truncate flex-1">{l.url}</span>
            <button onClick={() => up({ icalLinks: apt.icalLinks.filter((x) => x.id !== l.id) })} aria-label="Togli link"><Trash2 size={14} className="text-gray-400" /></button>
          </div>
          );
        })}
        <div className="flex gap-2 mt-2">
          <Input placeholder="https://…/calendar.ics" value={newLink} onChange={(e) => setNewLink(e.target.value)} />
          <button
            onClick={() => {
              if (!newLink.trim()) return;
              up({ icalLinks: [...apt.icalLinks, { id: `i${Date.now()}`, platform: platformOf(newLink), url: newLink.trim() }] });
              setNewLink("");
              setTimeout(doSync, 50);
            }}
            className="bg-gray-900 text-white rounded-lg px-3 text-sm font-semibold shrink-0"
          >
            Aggiungi
          </button>
        </div>
        <button onClick={doSync} className="text-xs font-semibold text-gray-600 mt-3 flex items-center gap-1"><RefreshCw size={12} /> Aggiorna ora</button>
        {syncMsg && <p className="text-xs text-gray-700 mt-2 whitespace-pre-line bg-gray-50 rounded-lg px-3 py-2">{syncMsg}</p>}
      </div>
      <div className="border border-gray-200 rounded-2xl p-4 mb-4 space-y-2">
        <div className="text-sm font-bold text-gray-900">Orari di pulizia consentiti</div>
        <p className="text-xs text-gray-500">Ora in cui gli ospiti lasciano l'appartamento e fascia in cui l'addetta può pulire (prima del prossimo check-in).</p>
        <div className="grid grid-cols-3 gap-2 text-xs text-gray-500">
          <label>Check-out ospiti<Input type="time" value={apt.checkoutTime} onChange={(e) => up({ checkoutTime: e.target.value })} /></label>
          <label>Pulizia dalle<Input type="time" value={apt.cleaningFrom} onChange={(e) => up({ cleaningFrom: e.target.value })} /></label>
          <label>alle<Input type="time" value={apt.cleaningTo} onChange={(e) => up({ cleaningTo: e.target.value })} /></label>
        </div>
      </div>
      <WhoCleans apt={apt} admin={admin} />
    </div>
  );
}

// =====================================================================
// HOST: Guida ospiti (modificabile)
// =====================================================================
const SECTION_ICONS = { key: KeyRound, wifi: Wifi, temp: Thermometer, trash: Trash2, out: LogOut, info: Info, car: Car };
function iconForTitle(t = "") {
  const x = String(t).toLowerCase();
  if (/wi-?fi|internet|rete/.test(x)) return "wifi";
  if (/chiav|accesso|codice|ingresso|check-?in|arrivo|cassetta/.test(x)) return "key";
  if (/riscald|termo|clima|aria cond|caldaia|acqua calda/.test(x)) return "temp";
  if (/spazzatura|rifiuti|differenziata|immondizia/.test(x)) return "trash";
  if (/check-?out|partenza|uscita/.test(x)) return "out";
  if (/parchegg|auto|garage|posto macchina/.test(x)) return "car";
  return "info";
}
function SectionIcon({ name, size = 18, className = "" }) {
  const I = SECTION_ICONS[name] || Info;
  return <I size={size} className={className} />;
}

const GUIDE_GROUPS = [
  { key: "benvenuto", title: "Benvenuto e PIN", icon: BookOpen, hint: "Il primo messaggio che l'ospite legge e il codice per le sezioni protette." },
  { key: "sections", title: "Informazioni sulla casa", icon: Info, hint: "Accesso, Wi-Fi, riscaldamento, spazzatura… L'ospite le vede come riquadri nella pagina iniziale." },
  { key: "services", title: "Servizi a pagamento", icon: Car, hint: "L'ospite invia la richiesta, tu confermi e mandi il link di pagamento." },
  { key: "places", title: "Locali consigliati", icon: Utensils, hint: "Ristoranti e bar con link a Google Maps (foto e menu) ed eventuali sconti." },
  { key: "emergency", title: "Numeri di emergenza", icon: Phone, hint: "L'ospite vede solo il numero della fascia oraria in corso." },
];

function summaryOf(key, g) {
  if (key === "benvenuto") return g.pin ? `PIN ${g.pin}` : "PIN non impostato";
  const list = g[key] || [];
  if (list.length === 0) return "Vuoto";
  if (key === "sections") return list.map((x) => x.title).join(", ");
  if (key === "services") return list.map((x) => x.name.split(" (")[0]).join(", ");
  if (key === "places") return list.map((x) => x.name).join(", ");
  if (key === "emergency") return list.map((x) => `${x.from}–${x.to}`).join(" · ");
  return "";
}

function GroupRow({ icon: I, title, summary, count, badge, onClick }) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 px-4 py-3.5 text-left border-t border-gray-100 first:border-t-0">
      <span className="w-10 h-10 rounded-xl bg-gray-100 text-gray-800 flex items-center justify-center shrink-0"><I size={18} /></span>
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2">
          <span className="text-sm font-bold text-gray-900">{title}</span>
          {count != null && <span className="text-[11px] font-semibold text-gray-500 bg-gray-100 rounded-full px-1.5">{count}</span>}
          {badge ? <span className="text-[11px] font-semibold text-white bg-rose-600 rounded-full px-1.5">{badge} nuove</span> : null}
        </span>
        <span className="block text-xs text-gray-500 truncate mt-0.5">{summary}</span>
      </span>
      <ChevronRight size={18} className="text-gray-300 shrink-0" />
    </button>
  );
}

function SubPage({ title, hint, onBack, children, addLabel, onAdd }) {
  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto px-6 pt-5 pb-6">
        <Header title={title} onBack={onBack} />
        {hint && <div className="text-xs text-gray-500 bg-gray-50 rounded-xl px-3 py-2.5 mb-4 flex gap-2"><Info size={14} className="shrink-0 mt-0.5" />{hint}</div>}
        {children}
      </div>
      {onAdd && (
        <div className="px-6 py-3 border-t border-gray-100">
          <button onClick={onAdd} className="w-full bg-gray-900 text-white rounded-xl py-3 text-sm font-bold flex items-center justify-center gap-2"><Plus size={16} /> {addLabel}</button>
        </div>
      )}
    </div>
  );
}

function ItemRow({ leading, title, meta, sub, tag, onEdit, onUp, onDown }) {
  return (
    <div className="border border-gray-200 rounded-2xl mb-2.5 flex items-stretch overflow-hidden">
      <button onClick={onEdit} className="flex-1 min-w-0 flex items-center gap-3 p-3.5 text-left">
        {leading}
        <span className="flex-1 min-w-0">
          <span className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-gray-900 truncate">{title}</span>
            {meta && <span className="text-sm font-bold text-gray-900 shrink-0">{meta}</span>}
          </span>
          {sub && <span className="block text-xs text-gray-500 truncate mt-0.5">{sub}</span>}
          {tag && <span className="inline-block mt-1.5">{tag}</span>}
        </span>
      </button>
      {(onUp || onDown) && (
        <span className="flex flex-col border-l border-gray-100">
          <button onClick={onUp} disabled={!onUp} className="flex-1 px-2.5 text-gray-400 disabled:opacity-30" aria-label="Sposta su"><ChevronRight size={15} className="-rotate-90" /></button>
          <button onClick={onDown} disabled={!onDown} className="flex-1 px-2.5 text-gray-400 disabled:opacity-30 border-t border-gray-100" aria-label="Sposta giù"><ChevronRight size={15} className="rotate-90" /></button>
        </span>
      )}
    </div>
  );
}

function EmptyState({ text }) {
  return <p className="text-sm text-gray-400 text-center py-8">{text}</p>;
}

function AddApartmentForm({ title, onSave, onCancel }) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [err, setErr] = useState("");
  return (
    <div className="border border-gray-200 rounded-2xl p-4 space-y-3">
      <div className="text-sm font-bold text-gray-900">{title}</div>
      <label className="block text-xs font-bold text-gray-700">Nome dell'appartamento
        <Input placeholder="Es. Appartamento Mestre" value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} />
      </label>
      <label className="block text-xs font-bold text-gray-700">Indirizzo
        <Input placeholder="Via Piave 12, Mestre" value={address} onChange={(e) => setAddress(e.target.value)} />
      </label>
      {err && <p className="text-sm text-rose-600">{err}</p>}
      <div className="flex gap-2">
        {onCancel && <button onClick={onCancel} className="flex-1 border border-gray-300 rounded-lg py-2.5 text-sm font-semibold">Annulla</button>}
        <button onClick={() => (name.trim() ? onSave({ name: name.trim(), address: address.trim() }) : setErr("Scrivi il nome dell'appartamento."))} className="flex-1 bg-gray-900 text-white rounded-lg py-2.5 text-sm font-bold">Aggiungi</button>
      </div>
    </div>
  );
}

export function GuidaHostScreen({ client, admin }) {
  const s = P.usePulizie();
  const myApts = s.apartments.filter((a) => a.clientId === client.id && !a.guidaOff);
  const single = myApts.length === 1;
  const [pickedId, setAptId] = useState(null);
  const [showList, setShowList] = useState(false);
  const [adding, setAdding] = useState(false);
  const [page, setPage] = useState(null);
  const [editing, setEditing] = useState(null);
  // Con un solo appartamento si entra direttamente nella sua guida
  const aptId = pickedId && myApts.some((a) => a.id === pickedId) ? pickedId : single && !showList ? myApts[0].id : null;
  const addApt = ({ name, address }) => {
    const id = P.addApartment(client.id, name, address);
    setAdding(false);
    setShowList(false);
    setAptId(id);
  };
  if (myApts.length === 0) {
    return (
      <div className="px-6 pt-5 pb-8">
        <Header title="Guida ospiti" subtitle="Crea la guida che gli ospiti aprono con il QR code." />
        <AddApartmentForm title="Aggiungi il tuo appartamento" onSave={addApt} />
        <p className="text-xs text-gray-500 mt-3">Gli appartamenti sono gli stessi della sezione Pulizie, se è attiva: non serve inserirli due volte.</p>
      </div>
    );
  }
  if (!aptId) {
    return (
      <div className="px-6 pt-5 pb-8">
        <Header title="Guida ospiti" subtitle="Una guida per ogni appartamento. Scegli quale modificare." />
        {myApts.map((a) => {
          const gg = { ...P.emptyGuide(), ...(s.guides[a.id] || {}) };
          const dn = [gg.welcome && gg.pin, gg.sections.length, gg.services.length, gg.places.length, gg.emergency.length].filter(Boolean).length;
          const nr = s.requests.filter((r) => r.apartmentId === a.id && r.status === "nuova").length;
          return (
            <button key={a.id} onClick={() => { setAptId(a.id); setPage(null); }} className="w-full text-left border border-gray-200 rounded-2xl p-4 mb-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-gray-900 text-white flex items-center justify-center shrink-0"><BookOpen size={20} /></span>
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="font-bold text-gray-900">{a.name}</span>
                    {nr > 0 && <span className="text-[11px] font-semibold text-white bg-rose-600 rounded-full px-1.5">{nr} nuove</span>}
                  </span>
                  <span className="block text-xs text-gray-500 truncate">{a.address || "Indirizzo non inserito"}</span>
                </span>
                <ChevronRight size={18} className="text-gray-300" />
              </div>
              <div className="flex items-center gap-2 mt-3">
                <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden"><div className={`h-full ${dn === 5 ? "bg-emerald-500" : "bg-amber-400"}`} style={{ width: `${(dn / 5) * 100}%` }} /></div>
                <span className="text-[11px] text-gray-500 shrink-0">{dn === 0 ? "Da creare" : dn === 5 ? "Completa" : `${dn}/5 completate`}</span>
              </div>
            </button>
          );
        })}
        {adding ? (
          <AddApartmentForm title="Nuovo appartamento" onSave={addApt} onCancel={() => setAdding(false)} />
        ) : (
          <button onClick={() => setAdding(true)} className="w-full border border-dashed border-gray-300 rounded-2xl py-3 text-sm font-semibold text-gray-700 flex items-center justify-center gap-2">
            <Plus size={16} /> Aggiungi appartamento
          </button>
        )}
      </div>
    );
  }
  const apt = s.apartments.find((a) => a.id === aptId);
  const g = { ...P.emptyGuide(), ...(s.guides[aptId] || {}) };
  const save = (f) => P.updateGuide(aptId, f);
  const requests = s.requests.filter((r) => r.apartmentId === aptId);
  const newReq = requests.filter((r) => r.status === "nuova");
  const move = (list, i, d) => {
    const arr = [...g[list]];
    [arr[i], arr[i + d]] = [arr[i + d], arr[i]];
    save({ [list]: arr });
  };
  const back = () => setPage(null);

  const lim = P.videoLimitsOf(s, apt);
  const videoLimits = { used: P.videosUsed(s, aptId, editing?.item?.id), max: lim.max, maxMb: lim.maxMb, aptId };
  if (editing) return <EditItem kind={editing.kind} item={editing.item} guide={g} onSave={save} onClose={() => setEditing(null)} videoLimits={videoLimits} />;

  if (page === "qr") {
    return (
      <SubPage title="QR code" hint="Stampali e lasciali nell'appartamento, per esempio sul tavolo o vicino alla porta." onBack={back}>
        <QrBox url={guestUrl(aptId)} title="Guida ospiti" subtitle="Apre la guida completa dell'appartamento" />
        <QrBox url={tipsUrl(aptId)} title="Mance" subtitle="Apre direttamente la pagina mance dell'ultima addetta" />
      </SubPage>
    );
  }

  const group = GUIDE_GROUPS.find((x) => x.key === page);
  if (page === "benvenuto") {
    return (
      <SubPage title={group.title} hint={group.hint} onBack={back}>
        <Field label="Messaggio di benvenuto"><TextArea value={g.welcome} onChange={(e) => save({ welcome: e.target.value })} /></Field>
        <Field label="PIN per le sezioni protette" help="Mandalo all'ospite nel messaggio di Airbnb o Booking. Cambialo ogni tanto.">
          <Input value={g.pin} maxLength={6} inputMode="numeric" className="tracking-widest text-lg" onChange={(e) => save({ pin: e.target.value.replace(/\D/g, "") })} />
        </Field>
      </SubPage>
    );
  }
  if (page === "sections") {
    return (
      <SubPage title={group.title} hint={group.hint} onBack={back} addLabel="Aggiungi informazione" onAdd={() => setEditing({ kind: "section", item: null })}>
        {g.sections.length === 0 && <EmptyState text="Nessuna informazione ancora." />}
        {g.sections.map((sec, i) => (
          <ItemRow
            key={sec.id}
            leading={<span className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center shrink-0"><SectionIcon name={sec.icon} size={17} className="text-gray-700" /></span>}
            title={sec.title}
            sub={sec.text.replace(/\n/g, " · ")}
            tag={(sec.locked || sec.video || sec.videoFile) && (
              <span className="flex gap-1.5">
                {sec.locked && <span className="text-[11px] font-semibold bg-amber-50 text-amber-700 rounded-full px-2 py-0.5 flex items-center gap-1"><Lock size={10} /> Con PIN</span>}
                {(sec.video || sec.videoFile) && <span className="text-[11px] font-semibold bg-blue-50 text-blue-700 rounded-full px-2 py-0.5">Video</span>}
              </span>
            )}
            onEdit={() => setEditing({ kind: "section", item: sec })}
            onUp={i > 0 ? () => move("sections", i, -1) : null}
            onDown={i < g.sections.length - 1 ? () => move("sections", i, 1) : null}
          />
        ))}
        {g.sections.length > 1 && <p className="text-[11px] text-gray-400 text-center mt-1">Usa le frecce per scegliere l'ordine dei riquadri.</p>}
      </SubPage>
    );
  }
  if (page === "services") {
    return (
      <SubPage title={group.title} hint={group.hint} onBack={back} addLabel="Aggiungi servizio" onAdd={() => setEditing({ kind: "service", item: null })}>
        {g.services.length === 0 && <EmptyState text="Nessun servizio ancora." />}
        {g.services.map((v, i) => (
          <ItemRow key={v.id} title={v.name} meta={`${v.price} €`} sub={v.note}
            onEdit={() => setEditing({ kind: "service", item: v })}
            onUp={i > 0 ? () => move("services", i, -1) : null}
            onDown={i < g.services.length - 1 ? () => move("services", i, 1) : null} />
        ))}
      </SubPage>
    );
  }
  if (page === "places") {
    return (
      <SubPage title={group.title} hint={group.hint} onBack={back} addLabel="Aggiungi locale" onAdd={() => setEditing({ kind: "place", item: null })}>
        {g.places.length === 0 && <EmptyState text="Nessun locale ancora." />}
        {g.places.map((p, i) => (
          <ItemRow key={p.id}
            leading={<span className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center shrink-0"><MapPin size={17} className="text-gray-700" /></span>}
            title={p.name} meta={<span className="text-xs font-semibold text-gray-400">{p.distance}</span>} sub={p.desc}
            tag={p.discount && <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-700 rounded-full px-2 py-0.5">{p.discount}</span>}
            onEdit={() => setEditing({ kind: "place", item: p })}
            onUp={i > 0 ? () => move("places", i, -1) : null}
            onDown={i < g.places.length - 1 ? () => move("places", i, 1) : null} />
        ))}
      </SubPage>
    );
  }
  if (page === "emergency") {
    const em = g.emergency.length ? currentEmergency(g.emergency) : null;
    return (
      <SubPage title={group.title} hint={group.hint} onBack={back} addLabel="Aggiungi fascia oraria" onAdd={() => setEditing({ kind: "emergency", item: null })}>
        {g.emergency.length === 0 && <EmptyState text="Nessun numero ancora." />}
        {g.emergency.map((e) => (
          <ItemRow key={e.id}
            leading={<span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${em?.id === e.id ? "bg-rose-600 text-white" : "bg-gray-100 text-gray-700"}`}><Clock size={17} /></span>}
            title={`${e.from} – ${e.to}`} sub={`${e.label} · ${e.phone}`}
            tag={em?.id === e.id && <span className="text-[11px] font-semibold bg-rose-50 text-rose-700 rounded-full px-2 py-0.5">Attivo adesso</span>}
            onEdit={() => setEditing({ kind: "emergency", item: e })} />
        ))}
      </SubPage>
    );
  }
  if (page === "richieste") {
    const groups = [["Da gestire", newReq], ["Gestite", requests.filter((r) => r.status !== "nuova")]];
    return (
      <SubPage title="Richieste degli ospiti" hint="Segnalazioni e richieste di servizi arrivate dalla guida." onBack={back}>
        {requests.length === 0 && <EmptyState text="Nessuna richiesta dagli ospiti." />}
        {groups.map(([label, list]) => list.length > 0 && (
          <div key={label} className="mb-4">
            <div className="text-xs font-bold text-gray-500 mb-2">{label} · {list.length}</div>
            {list.map((r) => (
              <div key={r.id} className={`border rounded-2xl p-3.5 mb-2.5 ${r.status === "nuova" ? "border-amber-200 bg-amber-50/40" : "border-gray-200"}`}>
                <div className="flex items-center gap-2 mb-1">
                  {r.type === "segnalazione" ? <Info size={14} className="text-rose-600" /> : <Car size={14} className="text-blue-600" />}
                  <span className="text-xs font-bold text-gray-700">{r.type === "segnalazione" ? "Segnalazione" : "Richiesta servizio"}</span>
                  <span className="text-[11px] text-gray-400 ml-auto">{new Date(r.createdAt).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                </div>
                <div className="text-sm text-gray-900">{r.text}</div>
                {r.status === "nuova" && (
                  <button onClick={() => P.setRequestStatus(r.id, "gestita")} className="mt-3 w-full border border-gray-300 bg-white rounded-lg py-2 text-xs font-semibold flex items-center justify-center gap-1.5"><Check size={13} /> Segna come gestita</button>
                )}
              </div>
            ))}
          </div>
        ))}
      </SubPage>
    );
  }

  // ---------- Pagina principale della guida ----------
  const done = [g.welcome && g.pin, g.sections.length, g.services.length, g.places.length, g.emergency.length].filter(Boolean).length;
  return (
    <div className="px-6 pt-5 pb-8">
      <Header title={apt.name} subtitle="Quello che vedono gli ospiti con il QR code" onBack={() => { setAptId(null); setShowList(true); }} />
      <SaveBanner />

      <div className="bg-gray-900 text-white rounded-2xl p-4 mb-5">
        <div className="flex items-center justify-between mb-1">
          <div className="font-bold">La tua guida</div>
          <span className="text-[11px] font-semibold bg-white/15 rounded-full px-2 py-0.5">{done}/5 completate</span>
        </div>
        <div className="h-1.5 bg-white/15 rounded-full overflow-hidden mb-3"><div className="h-full bg-emerald-400" style={{ width: `${(done / 5) * 100}%` }} /></div>
        <div className="flex gap-2" data-tour="guida-qr">
          <button onClick={() => openGuest(aptId)} className="flex-1 bg-white text-gray-900 rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2"><ExternalLink size={15} /> Vedi come ospite</button>
          <button onClick={() => setPage("qr")} className="flex-1 bg-white/15 rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2"><QrCode size={15} /> QR code</button>
        </div>
      </div>

      {admin && (
        <div className="border border-gray-900 rounded-2xl p-4 mb-5">
          <div className="text-sm font-bold text-gray-900 mb-1">Video di questa guida (solo lavanderia)</div>
          <div className="grid grid-cols-2 gap-2 text-xs text-gray-600">
            <label>Video massimi
              <Input type="number" min="0" inputMode="numeric" value={lim.max} onChange={(e) => P.updateApartment(aptId, { info: { ...(apt.info || {}), videoMax: Math.max(0, parseInt(e.target.value, 10) || 0) } })} />
            </label>
            <label>MB per video
              <Input type="number" min="10" inputMode="numeric" value={lim.maxMb} onChange={(e) => P.updateApartment(aptId, { info: { ...(apt.info || {}), videoMaxMb: Math.max(10, parseInt(e.target.value, 10) || 10) } })} />
            </label>
          </div>
          <p className="text-[11px] text-gray-500 mt-1">Caricati: {P.videosUsed(s, aptId)} di {lim.max}. 50 MB bastano per circa 1 minuto in 720p; oltre il limite l'host può usare link YouTube.</p>
        </div>
      )}

      {newReq.length > 0 && (
        <button onClick={() => setPage("richieste")} className="w-full border border-amber-200 bg-amber-50 rounded-2xl p-3.5 mb-5 flex items-center gap-3 text-left">
          <span className="w-9 h-9 rounded-full bg-amber-400 text-white flex items-center justify-center font-bold text-sm">{newReq.length}</span>
          <span className="flex-1">
            <span className="block text-sm font-bold text-amber-800">{newReq.length === 1 ? "Nuova richiesta da un ospite" : "Nuove richieste dagli ospiti"}</span>
            <span className="block text-xs text-amber-700 truncate">{newReq[0].text}</span>
          </span>
          <ChevronRight size={18} className="text-amber-600" />
        </button>
      )}

      {!admin && <Coach id="guida" steps={[
        { target: "guida-contenuti", title: "Riempi la guida", text: "Tocca ogni voce (benvenuto, accesso, Wi-Fi, consigli…) e scrivi quello che serve agli ospiti. Le cose riservate si sbloccano con un PIN." },
        { target: "guida-qr", title: "Dalla agli ospiti", text: "Con Vedi come ospite controlli il risultato. Il QR code lo stampi e lo lasci in casa, oppure mandi il link prima dell'arrivo." },
      ]} />}
      <div className="text-xs font-bold text-gray-500 mb-2">Contenuti della guida</div>
      <div className="border border-gray-200 rounded-2xl mb-5 overflow-hidden" data-tour="guida-contenuti">
        {GUIDE_GROUPS.map((gr) => (
          <GroupRow key={gr.key} icon={gr.icon} title={gr.title} summary={summaryOf(gr.key, g)}
            count={gr.key === "benvenuto" ? null : g[gr.key].length} onClick={() => setPage(gr.key)} />
        ))}
      </div>

      <div className="text-xs font-bold text-gray-500 mb-2">Dagli ospiti</div>
      <div className="border border-gray-200 rounded-2xl overflow-hidden">
        <GroupRow icon={Send} title="Richieste e segnalazioni" summary={requests.length ? `${requests.length} in totale` : "Ancora nessuna"} badge={newReq.length} onClick={() => setPage("richieste")} />
      </div>
    </div>
  );
}

function VideoField({ value, onChange, limits }) {
  const ref = useRef(null);
  const [tooBig, setTooBig] = useState(false);
  const { used, max, maxMb } = limits;
  const full = !value.videoFile && used >= max;
  const [busy, setBusy] = useState(0);
  const [upErr, setUpErr] = useState("");
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || full) return;
    if (file.size > maxMb * 1024 * 1024) return setTooBig(true);
    setTooBig(false);
    setUpErr("");
    const meta = { name: file.name, sizeMb: Math.round(file.size / 1048576) };
    if (P.getState().demo) return onChange({ videoFile: { url: URL.createObjectURL(file), ...meta } });
    try {
      setBusy(1);
      const { upload } = await import("@vercel/blob/client");
      const blob = await upload(`guide/${limits.aptId}/${file.name}`, file, {
        access: "public",
        handleUploadUrl: "/api/video-upload",
        clientPayload: JSON.stringify({ apartmentId: limits.aptId, sectionId: value.id }),
        onUploadProgress: (p) => setBusy(Math.max(1, Math.round(p.percentage))),
      });
      onChange({ videoFile: { url: blob.url, ...meta } });
    } catch (err) {
      setUpErr("Caricamento non riuscito: " + (err.message || "riprova"));
    } finally {
      setBusy(0);
    }
  };
  return (
    <div className="mb-4">
      <span className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1.5">
        <span>Video per l'ospite</span>
        <span className={`font-semibold ${used + (value.videoFile ? 1 : 0) >= max ? "text-amber-700" : "text-gray-500"}`}>Video usati: {used + (value.videoFile ? 1 : 0)} di {max}</span>
      </span>
      {!full && <input ref={ref} type="file" accept="video/*" className="hidden" onChange={pick} />}
      {value.videoFile ? (
        <div className="border border-gray-200 rounded-2xl overflow-hidden">
          <video src={value.videoFile.url} controls playsInline className="w-full bg-black max-h-56" />
          <div className="flex items-center gap-2 px-3 py-2.5">
            <span className="flex-1 min-w-0 text-xs text-gray-600 truncate">{value.videoFile.name} · {value.videoFile.sizeMb} MB</span>
            <button type="button" onClick={() => ref.current?.click()} className="text-xs font-semibold border border-gray-300 rounded-full px-3 py-1">Cambia</button>
            <button type="button" onClick={() => onChange({ videoFile: null })} className="text-xs font-semibold text-rose-600 px-1">Togli</button>
          </div>
        </div>
      ) : full ? (
        <div className="border border-amber-200 bg-amber-50 rounded-2xl p-3 text-xs text-amber-900">
          Hai già caricato {max} video nelle tue guide, il massimo previsto. Togline uno da un'altra informazione oppure usa un link YouTube qui sotto.
        </div>
      ) : (
        <button type="button" onClick={() => ref.current?.click()} className="w-full border border-dashed border-gray-300 rounded-2xl py-5 flex flex-col items-center gap-1.5 text-gray-700">
          <span className="w-10 h-10 rounded-full bg-gray-900 text-white flex items-center justify-center"><Camera size={18} /></span>
          <span className="text-sm font-semibold">Carica video dal telefono</span>
          <span className="text-[11px] text-gray-600">Massimo {maxMb} MB · consigliato: meno di 1 minuto, qualità 720p</span>
        </button>
      )}
      {busy > 0 && <p className="text-xs text-gray-700 mt-1.5">Caricamento del video… {busy}%. Non chiudere la pagina.</p>}
      {upErr && <p className="text-xs text-rose-600 mt-1.5">{upErr}</p>}
      {tooBig && <p className="text-xs text-rose-600 mt-1.5">Il video supera i {maxMb} MB. Accorcialo o registralo in qualità più bassa (720p).</p>}
      <details className="mt-2" open={!!value.video && !value.videoFile}>
        <summary className="text-xs font-semibold text-gray-500 cursor-pointer">Oppure usa un link YouTube</summary>
        <div className="mt-2"><Input placeholder="https://youtu.be/…" value={value.video || ""} onChange={(e) => onChange({ video: e.target.value })} /></div>
      </details>
    </div>
  );
}

function Field({ label, help, children }) {
  return (
    <label className="block mb-4">
      <span className="block text-xs font-bold text-gray-700 mb-1.5">{label}</span>
      {children}
      {help && <span className="block text-[11px] text-gray-400 mt-1.5">{help}</span>}
    </label>
  );
}

const EDIT_DEF = {
  section: { list: "sections", title: "informazione", empty: { icon: "info", title: "", text: "", video: "", videoFile: null, locked: false }, required: "title" },
  service: { list: "services", title: "servizio", empty: { name: "", price: 0, note: "", kind: "altro" }, required: "name" },
  place: { list: "places", title: "locale", empty: { name: "", desc: "", distance: "", mapsUrl: "", discount: "" }, required: "name" },
  emergency: { list: "emergency", title: "fascia oraria", empty: { from: "08:00", to: "20:00", label: "", phone: "" }, required: "phone" },
};
function EditItem({ kind, item, guide, onSave, onClose, videoLimits }) {
  const def = EDIT_DEF[kind];
  const [f, setF] = useState(item || { ...def.empty, id: `x${Date.now()}` });
  const [err, setErr] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setErr(""); };
  const commit = () => {
    if (!String(f[def.required] || "").trim()) return setErr("Compila il campo obbligatorio.");
    const list = guide[def.list];
    // l'icona non si sceglie più: si ricava dal titolo (Wi-Fi, accesso, riscaldamento…)
    const v = kind === "section" ? { ...f, icon: iconForTitle(f.title) } : f;
    onSave({ [def.list]: item ? list.map((x) => (x.id === item.id ? v : x)) : [...list, v] });
    onClose();
  };
  const remove = () => { onSave({ [def.list]: guide[def.list].filter((x) => x.id !== item.id) }); onClose(); };
  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto px-6 pt-5 pb-6">
        <Header title={item ? `Modifica ${def.title}` : `${["section", "emergency"].includes(kind) ? "Nuova" : "Nuovo"} ${def.title}`} onBack={onClose} />
        {kind === "section" && (
          <>
            <Field label="Titolo *"><Input placeholder="Wi-Fi" value={f.title} onChange={set("title")} /></Field>
            <Field label="Testo per l'ospite"><TextArea placeholder="Rete: CasaMestre_5G · Password: benvenuti2026" value={f.text} onChange={set("text")} /></Field>
            <VideoField value={f} onChange={(v) => setF({ ...f, ...v })} limits={videoLimits} />
            <div className="flex items-center justify-between border border-gray-200 rounded-xl p-3.5">
              <span>
                <span className="block text-sm font-bold text-gray-900 flex items-center gap-1.5"><Lock size={14} /> Proteggi con PIN</span>
                <span className="block text-[11px] text-gray-400">Per codici di accesso e chiavi</span>
              </span>
              <Toggle on={f.locked} onChange={(v) => setF({ ...f, locked: v })} />
            </div>
          </>
        )}
        {kind === "service" && (
          <>
            <Field label="Nome del servizio *"><Input placeholder="Late check-out (13:00)" value={f.name} onChange={set("name")} /></Field>
            <Field label="Prezzo in €"><Input type="number" min="0" value={f.price} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} /></Field>
            <Field label="Nota per l'ospite" help="Per esempio quando è disponibile o cosa indicare nella richiesta."><Input placeholder="Disponibile se non ci sono arrivi quel giorno" value={f.note} onChange={set("note")} /></Field>
          </>
        )}
        {kind === "place" && (
          <>
            <Field label="Nome *"><Input placeholder="Trattoria da Gigi" value={f.name} onChange={set("name")} /></Field>
            <Field label="Descrizione breve"><Input placeholder="Pesce e cucina veneziana" value={f.desc} onChange={set("desc")} /></Field>
            <Field label="Distanza dall'appartamento"><Input placeholder="300 m" value={f.distance} onChange={set("distance")} /></Field>
            <Field label="Link Google Maps" help="Da Google Maps: Condividi → Copia link. L'ospite vedrà foto, menu e indicazioni."><Input placeholder="https://maps.app.goo.gl/…" value={f.mapsUrl} onChange={set("mapsUrl")} /></Field>
            <Field label="Sconto per i tuoi ospiti"><Input placeholder="-10% con codice LAVA10" value={f.discount} onChange={set("discount")} /></Field>
          </>
        )}
        {kind === "emergency" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Dalle"><Input type="time" value={f.from} onChange={set("from")} /></Field>
              <Field label="Alle"><Input type="time" value={f.to} onChange={set("to")} /></Field>
            </div>
            <Field label="Chi risponde"><Input placeholder="Host (Yegor)" value={f.label} onChange={set("label")} /></Field>
            <Field label="Telefono *"><Input type="tel" placeholder="+39 333 000 0000" value={f.phone} onChange={set("phone")} /></Field>
          </>
        )}
        {err && <p className="text-xs text-rose-600 mt-1">{err}</p>}
        {item && (
          confirmDel ? (
            <div className="border border-rose-200 bg-rose-50 rounded-xl p-3 mt-4">
              <p className="text-sm text-rose-700 mb-2">Eliminare questo elemento dalla guida?</p>
              <div className="flex gap-2">
                <button onClick={() => setConfirmDel(false)} className="flex-1 bg-white border border-gray-300 rounded-lg py-2 text-sm font-semibold">Annulla</button>
                <button onClick={remove} className="flex-1 bg-rose-600 text-white rounded-lg py-2 text-sm font-semibold">Elimina</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setConfirmDel(true)} className="w-full text-rose-600 text-sm font-semibold py-3 mt-2 flex items-center justify-center gap-1.5"><Trash2 size={14} /> Elimina</button>
          )
        )}
      </div>
      <div className="px-6 py-3 border-t border-gray-100">
        <button onClick={commit} className="w-full bg-gray-900 text-white rounded-xl py-3 font-bold">Salva</button>
      </div>
    </div>
  );
}

// =====================================================================
// ADDETTA PULIZIE: account dedicato
// =====================================================================
export function AddettaView({ cleanerId, onLogout, accountBox, onHelp }) {
  const s = P.usePulizie();
  const [tab, setTab] = useState("turni");
  const [openId, setOpenId] = useState(null);
  const [finishing, setFinishing] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const me = s.cleaners.find((c) => c.id === cleanerId);
  const st = P.cleanerStats(s, cleanerId);
  const mine = s.cleanings.filter((c) => c.cleanerId === cleanerId || (c.helpers || []).some((h) => h.cleanerId === cleanerId));
  const apt = (id) => s.apartments.find((a) => a.id === id);
  const cleanerName = (id) => s.cleaners.find((c) => c.id === id)?.name || "";
  const to = `cleaner:${cleanerId}`;
  const KINDS = { turni: ["turno"], voti: ["voto"], mance: ["mancia"], ore: ["paga"] };
  const bonuses = P.bonusesOf(s, cleanerId);
  const allUnread = P.unread(s, to);

  const nav = (
    <div className="border-t border-gray-100 px-2 py-3 flex items-center justify-around">
      {[
        { key: "turni", label: "Turni", icon: <CalendarDays size={18} /> },
        { key: "voti", label: "Valutazioni", icon: <Star size={18} /> },
        { key: "mance", label: "Mance", icon: <Heart size={18} /> },
        { key: "ore", label: "Ore e paga", icon: <Clock size={18} /> },
      ].map((it) => {
        const n = P.unread(s, to, KINDS[it.key]).length;
        return (
          <button key={it.key} onClick={() => { setTab(it.key); setOpenId(null); }} className={`relative flex flex-col items-center gap-1 text-[11px] font-semibold px-2 ${tab === it.key ? "text-gray-900" : "text-gray-500"}`}>
            {it.icon}{it.label}
            {n > 0 && <span className="absolute -top-1.5 right-0 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">{n}</span>}
          </button>
        );
      })}
    </div>
  );
  // Novità della sezione: restano evidenziate finché l'addetta non preme "Ok"
  const news = (kinds) => {
    const list = P.unread(s, to, kinds);
    if (!list.length) return null;
    return (
      <div className="mb-4 space-y-2">
        {list.map((n) => {
          // Se l'avviso riguarda una pulizia: in evidenza QUANDO va fatta (giorno e ora), poi il messaggio
          const [k, id] = String(n.ref || "").split(":");
          const c = k === "cleaning" ? s.cleanings.find((x) => x.id === id) : null;
          const ca = c && apt(c.apartmentId);
          const title = String(n.text).split(":")[0];
          const when = c ? new Date(`${c.date}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" }) : "";
          return (
            <div key={n.id} className="border border-blue-200 bg-blue-50 rounded-2xl p-3">
              {c ? (
                <>
                  <div className="text-[11px] font-bold text-blue-700 uppercase">{title}</div>
                  <div className="text-base font-bold text-gray-900">{c.date === P.todayISO() ? "Oggi" : when.charAt(0).toUpperCase() + when.slice(1)}{` · ${ca?.cleaningFrom || c.time}`}</div>
                  <div className="text-sm text-gray-700">{ca?.name}{ca?.address ? ` · ${ca.address}` : ""}</div>
                  {!/^(Nuova pulizia assegnata|Pulizia di nuovo in programma)/.test(n.text) && <div className="text-xs text-blue-900 mt-1">{n.text}</div>}
                </>
              ) : (
                <div className="text-sm text-blue-900">{n.text}</div>
              )}
              <div className="flex items-center justify-between mt-2">
                <span className="text-[11px] text-blue-700">Avviso ricevuto il {new Date(n.date).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                <span className="flex gap-2">
                  {c && <button onClick={() => { P.markNotificationRead(n.id); setOpenId(c.id); }} className="text-xs font-bold bg-gray-900 text-white rounded-full px-3 py-1">Apri</button>}
                  <button onClick={() => P.markNotificationRead(n.id)} className="text-xs font-bold text-blue-800 border border-blue-300 bg-white rounded-full px-3 py-1">Ok</button>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  let content;
  const open = openId && s.cleanings.find((c) => c.id === openId);
  const myHelp = open && (open.helpers || []).find((h) => h.cleanerId === cleanerId);
  if (open) {
    const a = apt(open.apartmentId);
    // Checklist: voci di base + promemoria scritti dall'host per questo appartamento
    const items = P.checklistFor(s, a);
    const done = items.filter((it) => (open.checklist || {})[it.key]).length;
    const all = done === items.length;
    content = (
      <div className="px-6 pt-5 pb-8">
        <Header title={a.name} subtitle={`${dayLabel(open.date)} · ${a.cleaningFrom}–${a.cleaningTo}${open.guests ? ` · ${open.guests} ospiti` : ""}`} onBack={() => setOpenId(null)} />
        <MapLink apt={a} />
        {myHelp && (
          <div className="border border-blue-200 bg-blue-50 rounded-2xl p-4 mb-3 text-sm text-blue-900"><span className="font-bold">Sei di aiuto</span>{open.cleanerId ? ` a ${cleanerName(open.cleanerId)}` : ""} · {myHelp.reason}</div>
        )}
        {!myHelp && (open.helpers || []).length > 0 && (
          <div className="border border-blue-200 bg-blue-50 rounded-2xl p-4 mb-3 text-sm text-blue-900"><span className="font-bold">Ti aiuta:</span> {open.helpers.map((h) => `${cleanerName(h.cleanerId)} (${h.reason})`).join(", ")}</div>
        )}
        {open.note && (
          <div className="border border-amber-200 bg-amber-50 rounded-2xl p-4 mb-3 text-sm text-amber-800"><span className="font-bold">Nota dell'host:</span> {open.note}</div>
        )}
        {(open.report || {}).invAsk && open.status !== "fatta" && (
          <div className="border-2 border-blue-500 bg-blue-50 rounded-2xl p-4 mb-3">
            <div className="text-sm font-bold text-blue-900 flex items-center gap-2"><Package size={15} /> Stanno finendo i kit: fai l'inventario</div>
            <p className="text-xs text-blue-900 mt-1">Conta pezzo per pezzo la biancheria pulita in casa (pulsante in fondo). La lavanderia prepara quello che manca e lo consegna al prossimo check-out.</p>
          </div>
        )}
        <button data-tour="segnala" onClick={() => setIssueOpen(true)} className="w-full border-2 border-rose-300 bg-rose-50 text-rose-800 rounded-2xl py-3 mb-3 text-sm font-bold flex items-center justify-center gap-2"><AlertTriangle size={16} /> Segnala danno o problema (con foto)</button>
        <Coach id="pulizia-addetta" steps={[
          { target: "segnala", title: "Qualcosa non va?", text: "Danni, cose rotte o mancanti: premi qui e manda la foto. Avvisa subito host e lavanderia." },
          { target: "checklist", title: "La checklist", text: "Spunta le voci mentre lavori: ci sono anche i promemoria scritti dall'host per questo appartamento." },
          { target: "fine", title: "Alla fine", text: "Quando hai spuntato tutto, premi qui: indichi i letti preparati e, se serve, il tempo in più con il motivo." },
        ]} />
        <NextStayBox c={open} />
        <NotesBox c={open} readOnly />
        <IssuesBox c={open} />
        {issueOpen && <IssueSheet cleaning={open} byName={me?.name || "Addetta"} onClose={() => setIssueOpen(false)} />}
        <BedsBox c={open} apt={a} />
        {P.flatMin(a) != null && open.status !== "fatta" && (
          <div className="text-xs text-gray-700 bg-gray-50 rounded-xl px-3 py-2 mb-3 flex items-center gap-2"><Clock size={13} /> Tempo previsto: {P.hm(P.flatMin(a))} a forfait</div>
        )}
        <ReportBox c={open} apt={a} />
        <div className="border border-gray-200 rounded-2xl p-4 mb-4" data-tour="checklist">
          <div className="text-sm font-bold text-gray-900 mb-2">Checklist · {done}/{items.length}</div>
          {items.map((it) => {
            const on = !!(open.checklist || {})[it.key];
            return (
              <button key={it.key} onClick={() => open.status !== "fatta" && P.toggleChecklist(open.id, it.key)} className="w-full flex items-center gap-3 py-2 text-left">
                <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${on ? "bg-gray-900 border-gray-900" : it.host ? "border-pink-400" : "border-gray-300"}`}>{on && <Check size={13} className="text-white" />}</span>
                <span className={`text-sm flex-1 ${on ? "text-gray-400 line-through" : "text-gray-800"}`}>{it.text}</span>
                {it.host && <span className="text-[10px] font-semibold rounded-full px-2 py-0.5 shrink-0" style={{ background: "#FFE3EC", color: "#be185d" }}>dall'host</span>}
              </button>
            );
          })}
        </div>
        {open.status !== "fatta" && (() => {
          const invTodo = (open.report || {}).invAsk && !(open.report || {}).invDone;
          const ready = all && !invTodo;
          return (
            <button
              data-tour="fine"
              onClick={() => ready && setFinishing(true)}
              className={`w-full rounded-xl py-3.5 font-bold mb-4 ${ready ? "bg-gray-900 text-white" : "bg-gray-200 text-gray-400"}`}
            >
              {!all ? `Completa la checklist (${done}/${items.length})` : invTodo ? "Prima fai l'inventario (qui sotto)" : "Segna come fatta"}
            </button>
          );
        })()}
        <KitPanel apt={a} byName={me?.name || "Addetta"} />
        {finishing && <CompleteSheet cleaning={open} cleanerId={cleanerId} onClose={() => setFinishing(false)} />}
      </div>
    );
  } else if (tab === "turni") {
    content = (
      <div className="px-6 pt-5 pb-8">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-2xl font-bold text-gray-900">Ciao, {me.name.split(" ")[0]}!</h2>
          <div className="flex items-center gap-3">
            {onHelp && <button onClick={onHelp} aria-label="Aiuto" data-tour="aiuto-addetta" className="w-9 h-9 rounded-full border border-gray-200 flex items-center justify-center text-sm font-bold text-gray-600">?</button>}
            <button onClick={() => setTab("notifiche")} className="relative w-9 h-9 rounded-full border border-gray-200 flex items-center justify-center" aria-label="Notifiche">
              <Bell size={17} />
              {allUnread.length > 0 && <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">{allUnread.length}</span>}
            </button>
            <button onClick={onLogout} className="text-xs font-semibold text-gray-500 flex items-center gap-1"><LogOut size={13} /> Esci</button>
          </div>
        </div>
        <p className="text-gray-500 text-sm mb-4">I tuoi turni di pulizia</p>
        <SaveBanner />
        {news(KINDS.turni)}
        <div data-tour="turni"><TurniCalendar cleanings={mine} apt={apt} onOpen={setOpenId} meId={cleanerId} cleanerName={cleanerName} /></div>
        <Coach id="turni" steps={[
          { target: "turni", title: "I tuoi turni", text: "Qui ci sono le tue pulizie giorno per giorno. Tocca una pulizia per vedere indirizzo, ospiti e cosa fare." },
          onHelp && { target: "aiuto-addetta", title: "Serve aiuto?", text: "Tocca ? per rivedere la guida o leggere le domande frequenti." },
        ]} />
      </div>
    );
  } else if (tab === "voti") {
    content = (
      <div className="px-6 pt-5 pb-8">
        <Header title="Le mie valutazioni" />
        <div className="flex gap-3 mb-4">
          <div className="flex-1 border border-gray-200 rounded-2xl p-4">
            <div className="text-xs text-gray-500">Media</div>
            <div className="text-2xl font-bold text-gray-900 flex items-center gap-1">{st.count ? fmtAvg(st.avg) : "—"} <Star size={18} className="text-amber-400 fill-amber-400" /></div>
          </div>
          <div className="flex-1 border border-gray-200 rounded-2xl p-4">
            <div className="text-xs text-gray-500">Valutazioni</div>
            <div className="text-2xl font-bold text-gray-900">{st.count}</div>
          </div>
        </div>
        <div className="bg-emerald-50 text-emerald-800 rounded-2xl p-4 mb-5">
          <div className="flex items-center gap-2 font-bold text-sm"><Gift size={18} /> {s.settings.bonusPerFive} € di premio per ogni valutazione a 5 stelle</div>
          <div className="flex gap-2 mt-3 text-xs">
            <span className="flex-1 bg-white rounded-lg px-2.5 py-1.5">Ricevuti: <b>{bonuses.filter((b) => b.paid).reduce((t, b) => t + b.amount, 0)} €</b></span>
            <span className="flex-1 bg-white rounded-lg px-2.5 py-1.5">In arrivo: <b>{bonuses.filter((b) => !b.paid).reduce((t, b) => t + b.amount, 0)} €</b></span>
          </div>
        </div>
        <p className="text-xs text-gray-500 mb-2">Gli host ti valutano ogni {s.settings.reviewEvery} pulizie.</p>
        {news(KINDS.voti)}
        {[...st.rated].sort((a, b) => b.date.localeCompare(a.date)).map((r) => (
          <div key={r.id} className="py-3 border-t border-gray-100">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-gray-900">{r.clientName || "B&B Casa Marina"}</div>
              <div className="flex">{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={14} className={n <= r.rating ? "text-amber-400 fill-amber-400" : "text-gray-300"} />)}</div>
            </div>
            <div className="text-xs text-gray-500">{dayLabel(r.date)} · Ospiti: {r.guests.toLowerCase()}{r.rating === 5 ? ` · premio ${r.bonus ?? s.settings.bonusPerFive} €${r.bonusPaid ? " ricevuto" : " in arrivo"}` : ""}</div>
            {r.note && <div className="text-xs text-gray-700 mt-1">“{r.note}”</div>}
          </div>
        ))}
      </div>
    );
  } else if (tab === "ore") {
    content = (
      <div className="px-6 pt-5 pb-8">
        <Header title="Ore e buste paga" subtitle="Ogni pulizia vale le ore a forfait dell'appartamento, più il tempo extra segnalato" />
        {news(KINDS.ore)}
        {me?.ownerClientId ? <HostPayPanel cleanerId={cleanerId} /> : <HoursPanel cleanerId={cleanerId} />}
      </div>
    );
  } else if (tab === "notifiche") {
    const all = s.notifications.filter((n) => n.to === to);
    content = (
      <div className="px-6 pt-5 pb-8">
        <Header title="Notifiche" onBack={() => setTab("turni")} right={allUnread.length > 0 && <button onClick={() => P.markRead(to)} className="text-xs font-semibold border border-gray-300 rounded-full px-3 py-1">Segna tutte lette</button>} />
        {all.length === 0 && <p className="text-sm text-gray-500 text-center py-8">Nessuna notifica.</p>}
        {all.map((n) => (
          <div key={n.id} className={`flex items-start gap-3 py-3 border-t border-gray-100 ${n.read ? "" : "bg-blue-50/60 -mx-3 px-3 rounded-xl"}`}>
            <span className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
              {n.kind === "turno" ? <CalendarDays size={15} /> : n.kind === "voto" ? <Star size={15} /> : n.kind === "paga" ? <Clock size={15} /> : <Heart size={15} />}
            </span>
            <div className="flex-1">
              <div className={`text-sm ${n.read ? "text-gray-700" : "text-gray-900 font-semibold"}`}>{n.text}</div>
              <div className="text-[11px] text-gray-500">{new Date(n.date).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</div>
            </div>
          </div>
        ))}
      </div>
    );
  } else {
    content = (
      <>
        {P.unread(s, to, KINDS.mance).length > 0 && <div className="px-6 pt-5 -mb-3">{news(KINDS.mance)}</div>}
        <TipLinksEditor cleaner={me} />
        {accountBox && <div className="px-6 pb-8"><div className="text-xs text-gray-500 border-t border-gray-100 pt-4">Account: <b className="text-gray-800">{me.email}</b></div>{accountBox}</div>}
      </>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto">{content}</div>
      {nav}
    </div>
  );
}

// ---------- Calendario turni dell'addetta: giorno (scorrevole) e mese ----------
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const GIORNI_LUNGHI = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
function isoOf(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDaysIso(iso, n) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return isoOf(d);
}
function longDay(iso) {
  const d = new Date(iso + "T00:00:00");
  return `${GIORNI_LUNGHI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]}`;
}

function TurniCalendar({ cleanings: allCleanings, apt, onOpen, variant = "addetta", cleanerName, meId }) {
  const ps = P.usePulizie();
  const kitOfApt = (a) => P.kitOf(ps, a?.clientId);
  const cleanings = allCleanings.filter((c) => c.status !== "annullata");
  const today = P.todayISO();
  const [mode, setMode] = useState("giorno");
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const byDay = useMemo(() => {
    const m = {};
    cleanings.forEach((c) => { (m[c.date] = m[c.date] || []).push(c); });
    Object.values(m).forEach((l) => l.sort((a, b) => a.time.localeCompare(b.time)));
    return m;
  }, [cleanings]);
  const strip = Array.from({ length: 7 }, (_, i) => addDaysIso(day, i - 3));
  const list = byDay[day] || [];
  const nextDay = Object.keys(byDay).filter((d) => d > day && byDay[d].some((c) => c.status !== "fatta")).sort()[0];

  const switcher = (
    <div className="flex bg-gray-100 rounded-full p-1 mb-4">
      {[["giorno", "Giorno"], ["mese", "Mese"]].map(([k, l]) => (
        <button key={k} onClick={() => setMode(k)} className={`flex-1 rounded-full py-2 text-sm font-semibold ${mode === k ? "bg-gray-900 text-white" : "text-gray-500"}`}>{l}</button>
      ))}
    </div>
  );

  if (mode === "mese") {
    const y = month.getFullYear(), mo = month.getMonth();
    const offset = (new Date(y, mo, 1).getDay() + 6) % 7;
    const days = new Date(y, mo + 1, 0).getDate();
    const cells = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => isoOf(new Date(y, mo, i + 1)))];
    while (cells.length % 7) cells.push(null);
    const monthTurns = cells.filter(Boolean).reduce((t, d) => t + (byDay[d] || []).length, 0);
    return (
      <>
        {switcher}
        <div className="flex items-center justify-between mb-3">
          <button onClick={() => setMonth(new Date(y, mo - 1, 1))} className="w-9 h-9 rounded-full border border-gray-200 flex items-center justify-center" aria-label="Mese precedente"><ChevronLeft size={18} /></button>
          <div className="text-center">
            <div className="font-bold text-gray-900 capitalize">{MESI[mo]} {y}</div>
            <div className="text-[11px] text-gray-500">{monthTurns} turni nel mese</div>
          </div>
          <button onClick={() => setMonth(new Date(y, mo + 1, 1))} className="w-9 h-9 rounded-full border border-gray-200 flex items-center justify-center" aria-label="Mese successivo"><ChevronRight size={18} /></button>
        </div>
        <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-gray-400 mb-1">
          {["L", "M", "M", "G", "V", "S", "D"].map((g, i) => <div key={i}>{g}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <div key={i} />;
            const turns = byDay[d] || [];
            const open = turns.filter((c) => c.status !== "fatta").length;
            const isToday = d === today;
            return (
              <button
                key={d}
                onClick={() => { setDay(d); setMode("giorno"); }}
                className={`aspect-square rounded-xl flex flex-col items-center justify-center text-sm ${isToday ? "bg-gray-900 text-white font-bold" : turns.length ? "bg-gray-50 text-gray-900 font-semibold" : "text-gray-400"} ${d < today && !isToday ? "opacity-60" : ""}`}
              >
                {Number(d.slice(8))}
                <span className="flex gap-0.5 h-1.5 mt-0.5">
                  {turns.slice(0, 3).map((c) => (
                    <span key={c.id} className={`w-1.5 h-1.5 rounded-full ${c.status === "fatta" ? (isToday ? "bg-white/50" : "bg-gray-300") : !c.cleanerId ? "bg-rose-500" : isToday ? "bg-emerald-300" : "bg-emerald-500"}`} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-4 justify-center mt-3 text-[11px] text-gray-500">
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Da fare</span>
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-gray-300" /> Fatta</span>
          {variant === "gestione" && <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> Da assegnare</span>}
        </div>
        <p className="text-[11px] text-gray-400 text-center mt-3">Tocca un giorno per vedere i turni.</p>
      </>
    );
  }

  return (
    <>
      {switcher}
      <div className="flex items-center gap-1 mb-3">
        <button onClick={() => setDay(addDaysIso(day, -1))} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center shrink-0" aria-label="Giorno precedente"><ChevronLeft size={16} /></button>
        <div className="flex-1 grid grid-cols-7 gap-1">
          {strip.map((d) => {
            const dt = new Date(d + "T00:00:00");
            const sel = d === day;
            const has = (byDay[d] || []).length > 0;
            return (
              <button key={d} onClick={() => setDay(d)} className={`rounded-xl py-1.5 flex flex-col items-center ${sel ? "bg-gray-900 text-white" : d === today ? "border border-gray-900 text-gray-900" : "text-gray-600"}`}>
                <span className="text-[10px] uppercase font-semibold opacity-70">{GIORNI[dt.getDay()]}</span>
                <span className="text-sm font-bold">{dt.getDate()}</span>
                <span className={`w-1.5 h-1.5 rounded-full mt-0.5 ${has ? (sel ? "bg-emerald-300" : "bg-emerald-500") : "bg-transparent"}`} />
              </button>
            );
          })}
        </div>
        <button onClick={() => setDay(addDaysIso(day, 1))} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center shrink-0" aria-label="Giorno successivo"><ChevronRight size={16} /></button>
      </div>

      <div className="flex items-baseline justify-between mb-3">
        <div>
          <div className="text-lg font-bold text-gray-900">{["Oggi", "Domani", "Ieri"].includes(dayLabel(day)) ? dayLabel(day) : longDay(day).replace(/^./, (x) => x.toUpperCase())}</div>
          {["Oggi", "Domani", "Ieri"].includes(dayLabel(day)) && <div className="text-xs text-gray-500">{longDay(day)}</div>}
        </div>
        {day !== today && <button onClick={() => setDay(today)} className="text-xs font-semibold border border-gray-300 rounded-full px-3 py-1">Torna a oggi</button>}
      </div>

      {list.length === 0 ? (
        <div className="border border-dashed border-gray-300 rounded-2xl py-8 text-center mb-3">
          <div className="text-sm font-semibold text-gray-700">Giorno libero</div>
          <div className="text-xs text-gray-400 mt-1">Nessun turno di pulizia.</div>
          {nextDay && (
            <button onClick={() => setDay(nextDay)} className="mt-3 text-xs font-semibold text-gray-900 underline">Prossimo turno: {dayLabel(nextDay)}</button>
          )}
        </div>
      ) : (
        list.map((c) => {
          const a = apt(c.apartmentId);
          const done = c.status === "fatta";
          return (
            <Card key={c.id} onClick={() => onOpen(c.id)} className={done ? "bg-gray-50" : day === today ? "border-gray-900" : ""}>
              <div className="flex items-center gap-3">
                <div className="text-center w-12 shrink-0">
                  <div className={`text-sm font-bold ${done ? "text-gray-400" : "text-gray-900"}`}>{c.time}</div>
                  <div className="text-[11px] text-gray-400">{a.cleaningTo}</div>
                </div>
                <div className="flex-1 min-w-0 border-l border-gray-200 pl-3">
                  <div className={`font-bold ${done ? "text-gray-400" : "text-gray-900"}`}>{a.name}</div>
                  <div className="text-xs text-gray-500 truncate">{a.address}</div>
                  <div className={`text-xs mt-0.5 font-semibold ${c.guests || (c.report || {}).beds ? "text-gray-700" : "text-gray-400"}`}>{guestsKitsText(c, a, kitOfApt(a))}</div>
                  {(c.report || {}).invAsk && !done ? <div className="mt-1"><span className="text-[11px] font-bold bg-blue-100 text-blue-800 rounded-full px-2 py-0.5">Fai l'inventario</span></div> : null}
                  {done && ((c.report || {}).extraMin || (c.report || {}).damages) ? <div className="mt-1"><span className="text-[11px] font-bold bg-amber-100 text-amber-800 rounded-full px-2 py-0.5">{(c.report || {}).damages ? "Danni segnalati" : "Straordinario"}</span></div> : null}
                  {c.status === "da_confermare" ? (
                    <div className="mt-1"><span className="text-[11px] font-bold bg-amber-100 text-amber-800 rounded-full px-2 py-0.5">Data bloccata: da confermare</span></div>
                  ) : variant === "gestione" && !done && (
                    c.cleanerId ? (
                      <div className="text-xs text-gray-700 mt-1 flex items-center gap-1"><User size={12} /> {cleanerName(c.cleanerId)}{(c.helpers || []).length ? ` + ${c.helpers.length} aiuto` : ""}</div>
                    ) : (
                      <div className="mt-1"><span className="text-[11px] font-bold bg-rose-50 text-rose-700 rounded-full px-2 py-0.5">Da assegnare</span></div>
                    )
                  )}
                  {variant === "addetta" && meId && c.cleanerId !== meId && (
                    <div className="mt-1"><span className="text-[11px] font-bold bg-blue-50 text-blue-700 rounded-full px-2 py-0.5">Aiuto{c.cleanerId ? ` a ${cleanerName(c.cleanerId).split(" ")[0]}` : ""}</span></div>
                  )}
                  {done ? (
                    <div className="text-[11px] text-emerald-600 font-semibold mt-1 flex items-center gap-1"><Check size={12} /> Fatta{variant === "gestione" && ((c.report || {}).doneBy || c.cleanerId) ? ` da ${(c.report || {}).doneBy || cleanerName(c.cleanerId)}` : ""}</div>
                  ) : null}
                </div>
                <ChevronRight size={18} className="text-gray-400 shrink-0" />
              </div>
            </Card>
          );
        })
      )}
    </>
  );
}

// ---------- Ore lavorate e buste paga (usato da lavanderia e addetta) ----------
const MESI_H = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const monthOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const moveMonth = (k, n) => { const [y, m] = k.split("-").map(Number); return monthOf(new Date(y, m - 1 + n, 1)); };
const monthName = (k) => `${MESI_H[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`;
const hm = (min) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m`;

function HoursPanel({ cleanerId, admin }) {
  const s = P.usePulizie();
  const [month, setMonth] = useState(monthOf());
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ date: P.todayISO(), ore: "1", minuti: "0", note: "" });
  const [err, setErr] = useState("");
  const [upMonth, setUpMonth] = useState(moveMonth(monthOf(), -1));
  const fileRef = useRef(null);
  const h = P.hoursFor(s, cleanerId, month);
  const slips = s.payslips.filter((p) => p.cleanerId === cleanerId).sort((a, b) => b.month.localeCompare(a.month));
  const cleaner = s.cleaners.find((c) => c.id === cleanerId);
  return (
    <>
      <div className="flex items-center justify-between mb-3">
        <button onClick={() => setMonth(moveMonth(month, -1))} className="w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center" aria-label="Mese precedente"><ChevronLeft size={18} /></button>
        <div className="font-bold text-gray-900 capitalize">{monthName(month)}</div>
        <button onClick={() => setMonth(moveMonth(month, 1))} className="w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center" aria-label="Mese successivo"><ChevronRight size={18} /></button>
      </div>
      <div className="grid grid-cols-3 gap-2 mb-4">
        <div className="border border-gray-200 rounded-2xl p-3"><div className="text-[11px] text-gray-600">Forfait ({h.count} pulizie)</div><div className="text-lg font-bold text-gray-900">{hm(h.cleaningMin)}</div></div>
        <div className="border border-gray-200 rounded-2xl p-3"><div className="text-[11px] text-gray-600">Straordinari</div><div className="text-lg font-bold text-gray-900">{hm(h.extraMin)}</div></div>
        <div className="bg-gray-900 text-white rounded-2xl p-3"><div className="text-[11px] opacity-80">Totale</div><div className="text-lg font-bold">{hm(h.totalMin)}</div></div>
      </div>

      {h.rows.length === 0 && <p className="text-sm text-gray-500 text-center py-4">Nessuna ora registrata in questo mese.</p>}
      {h.rows.map((r) => (
        <div key={r.id} className="flex items-center gap-3 py-2.5 border-t border-gray-100">
          <div className="w-12 shrink-0 text-xs text-gray-600">{r.date.slice(8)}/{r.date.slice(5, 7)}</div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-gray-900 truncate">{r.label}</div>
            <div className="text-[11px] text-gray-600">
              {r.kind === "extra" ? "Ore extra aggiunte dalla lavanderia" : `${r.role === "aiuto" ? "Aiuto · " : ""}${r.noFlat ? "forfait non impostato" : `forfait ${P.hm(r.base)}`}${r.extra ? ` + ${P.hm(r.extra)} extra` : ""}`}
            </div>
            {r.extraNote && <div className="text-[11px] text-amber-800 truncate">Straordinario: {r.extraNote}</div>}
          </div>
          <div className="text-sm font-bold text-gray-900">{hm(r.minutes)}</div>
          {admin && r.kind === "extra" && <button onClick={() => P.removeHourAdjustment(r.id)} aria-label="Togli ore"><Trash2 size={15} className="text-gray-500" /></button>}
        </div>
      ))}

      {admin && (adding ? (
        <div className="border border-gray-200 rounded-2xl p-4 mt-3 space-y-2">
          <div className="text-sm font-bold text-gray-900">Aggiungi ore</div>
          <div className="grid grid-cols-3 gap-2 text-xs font-bold text-gray-700">
            <label>Giorno<Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
            <label>Ore<Input type="number" min="0" value={f.ore} onChange={(e) => setF({ ...f, ore: e.target.value })} /></label>
            <label>Minuti<Input type="number" min="0" max="59" value={f.minuti} onChange={(e) => setF({ ...f, minuti: e.target.value })} /></label>
          </div>
          <Input placeholder="Motivo (es. trasferimenti, formazione)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          {err && <p className="text-sm text-rose-600">{err}</p>}
          <div className="flex gap-2">
            <button onClick={() => setAdding(false)} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold">Annulla</button>
            <button onClick={() => {
              const m = (Number(f.ore) || 0) * 60 + (Number(f.minuti) || 0);
              if (!m) return setErr("Inserisci almeno qualche minuto.");
              P.addHourAdjustment(cleanerId, f.date, m, f.note.trim());
              setAdding(false); setErr(""); setMonth(f.date.slice(0, 7));
            }} className="flex-1 bg-gray-900 text-white rounded-lg py-2 text-sm font-bold">Aggiungi</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAdding(true)} className="w-full border border-gray-300 rounded-xl py-2.5 mt-3 text-sm font-semibold text-gray-800 flex items-center justify-center gap-2"><Plus size={15} /> Aggiungi ore extra</button>
      ))}

      <div className="text-sm font-bold text-gray-900 mt-6 mb-2">Buste paga</div>
      {admin && (
        <div className="border border-gray-200 rounded-2xl p-3 mb-3">
          <div className="flex gap-2">
            <select value={upMonth} onChange={(e) => setUpMonth(e.target.value)} className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white capitalize">
              {[0, -1, -2, -3].map((n) => { const k = moveMonth(monthOf(), n); return <option key={k} value={k}>{monthName(k)}</option>; })}
            </select>
            <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; setErr(""); const r = await P.addPayslip(cleanerId, upMonth, file); if (r && !r.ok) setErr(r.error); }} />
            <button onClick={() => fileRef.current?.click()} className="bg-gray-900 text-white rounded-lg px-3 text-sm font-bold shrink-0">Carica PDF</button>
          </div>
          <p className="text-[11px] text-gray-600 mt-2">La vede solo {cleaner?.name.split(" ")[0]} nel suo account, e riceve una notifica. PDF fino a 3 MB.</p>
          {err && <p className="text-xs text-rose-600 mt-1">{err}</p>}
        </div>
      )}
      {slips.length === 0 && <p className="text-sm text-gray-500">Nessuna busta paga caricata.</p>}
      {slips.map((p) => (
        <div key={p.id} className="border border-gray-200 rounded-2xl p-3 mb-2 flex items-center gap-3">
          <span className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center"><FileTextIcon /></span>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold text-gray-900 capitalize">{monthName(p.month)}</div>
            <div className="text-[11px] text-gray-600 truncate">{p.fileName}</div>
          </div>
          {p.url || !s.demo ? (
            <button onClick={() => P.openPayslip(p)} className="text-xs font-bold border border-gray-300 rounded-full px-3 py-1.5">Apri</button>
          ) : (
            <span className="text-[11px] text-gray-500">Esempio</span>
          )}
        </div>
      ))}
    </>
  );
}
function FileTextIcon() {
  return <FileText size={16} className="text-gray-700" />;
}

function TipLinksEditor({ cleaner }) {
  const [label, setLabel] = useState("PayPal");
  const [url, setUrl] = useState("");
  const links = cleaner.tipLinks;
  return (
    <div className="px-6 pt-5 pb-8">
      <Header title="Le mie mance" subtitle="I link che l'ospite vede nella pagina mance" />
      {links.map((l) => (
        <div key={l.id} className="border border-gray-200 rounded-2xl p-4 mb-3 flex items-center gap-3">
          <Link size={16} className="text-gray-600" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-gray-900 text-sm">{l.label}</div>
            <div className="text-xs text-gray-400 truncate">{l.url}</div>
          </div>
          <button onClick={() => P.setTipLinks(cleaner.id, links.filter((x) => x.id !== l.id))}><Trash2 size={15} className="text-gray-400" /></button>
        </div>
      ))}
      <div className="border border-gray-200 rounded-2xl p-4 space-y-2">
        <div className="text-sm font-bold text-gray-900">Aggiungi metodo</div>
        <select value={label} onChange={(e) => setLabel(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white">
          {["PayPal", "Satispay", "Revolut", "Bonifico (IBAN)", "Altro"].map((o) => <option key={o}>{o}</option>)}
        </select>
        <Input placeholder={label === "Bonifico (IBAN)" ? "IBAN" : "Link (es. paypal.me/nome)"} value={url} onChange={(e) => setUrl(e.target.value)} />
        <button
          onClick={() => { if (!url.trim()) return; P.setTipLinks(cleaner.id, [...links, { id: `t${Date.now()}`, label, url: url.trim() }]); setUrl(""); }}
          className="w-full bg-gray-900 text-white rounded-lg py-2 text-sm font-semibold"
        >
          Aggiungi
        </button>
      </div>
      <p className="text-[11px] text-gray-400 mt-3">I soldi arrivano direttamente a te: l'app non li gestisce.</p>
    </div>
  );
}

// =====================================================================
// OSPITE: guida pubblica dell'appartamento (si apre con il QR)
// =====================================================================
function nowMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function toMin(t) { const [h, m] = t.split(":").map(Number); return h * 60 + m; }
function currentEmergency(list) {
  const n = nowMin();
  return list.find((e) => {
    const a = toMin(e.from), b = toMin(e.to);
    return a <= b ? n >= a && n < b : n >= a || n < b;
  }) || list[0];
}

export function GuidaOspiteView({ apartmentId, initialPage }) {
  const s = P.usePulizie();
  const apt = s.apartments.find((a) => a.id === apartmentId);
  const g = { ...P.emptyGuide(), ...(s.guides[apartmentId] || {}) };
  const [page, setPage] = useState(initialPage || "home");
  const [q, setQ] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState("");
  const [pinErr, setPinErr] = useState("");
  const [sent, setSent] = useState("");
  const [text, setText] = useState("");
  if (!apt) return <div className="p-8 text-center text-gray-500">Guida non trovata.</div>;
  const em = g.emergency.length ? currentEmergency(g.emergency) : null;
  const cleaner = P.lastCleanerFor(s, apartmentId);

  const back = () => { setPage("home"); setSent(""); setText(""); };
  const results = q.trim()
    ? [
        ...g.sections.filter((x) => (x.title + " " + x.text).toLowerCase().includes(q.toLowerCase())).map((x) => ({ k: "sec:" + x.id, title: x.title, sub: x.locked && !unlocked ? "Protetto da PIN" : x.text })),
        ...g.services.filter((x) => (x.name + x.note).toLowerCase().includes(q.toLowerCase())).map((x) => ({ k: "servizi", title: x.name, sub: `${x.price} €` })),
        ...g.places.filter((x) => (x.name + x.desc).toLowerCase().includes(q.toLowerCase())).map((x) => ({ k: "locali", title: x.name, sub: x.desc })),
      ]
    : [];

  let body;
  if (page.startsWith("sec:")) {
    const sec = g.sections.find((x) => "sec:" + x.id === page);
    const locked = sec.locked && !unlocked;
    body = (
      <>
        <Header title={sec.title} onBack={back} />
        {locked ? (
          <div className="border border-gray-200 rounded-2xl p-5 text-center">
            <Lock size={26} className="mx-auto text-gray-700 mb-2" />
            <div className="font-bold text-gray-900 mb-1">Inserisci il PIN</div>
            <p className="text-xs text-gray-500 mb-3">L'host te l'ha inviato nel messaggio di prenotazione.</p>
            <Input value={pin} inputMode="numeric" maxLength={6} className="text-center text-lg tracking-widest" onChange={(e) => { setPin(e.target.value); setPinErr(""); }} />
            {pinErr && <p className="text-xs text-rose-600 mt-2">{pinErr}</p>}
            <button onClick={async () => {
              const ok = s.guest ? await P.unlockGuest(apartmentId, pin) : pin === g.pin;
              ok ? setUnlocked(true) : setPinErr("PIN non corretto. Riprova.");
            }} className="w-full bg-gray-900 text-white rounded-xl py-3 font-bold mt-3">Sblocca</button>
          </div>
        ) : (
          <>
            <p className="text-sm text-gray-700 whitespace-pre-line leading-relaxed">{sec.text}</p>
            {sec.videoFile && (
              <video src={sec.videoFile.url} controls playsInline className="w-full rounded-2xl bg-black mt-4 max-h-80" />
            )}
            {sec.video && !sec.videoFile && (
              <a href={sec.video} target="_blank" rel="noreferrer" className="mt-4 border border-gray-200 rounded-2xl p-4 flex items-center gap-3 text-sm font-semibold text-gray-900">
                <span className="w-9 h-9 rounded-full bg-gray-900 text-white flex items-center justify-center">▶</span> Guarda il video
              </a>
            )}
          </>
        )}
      </>
    );
  } else if (page === "servizi") {
    body = (
      <>
        <Header title="Servizi" subtitle="Richiedi e paga in modo semplice" onBack={back} />
        {sent ? <SentBox text={sent} /> : g.services.map((v) => (
          <Card key={v.id}>
            <div className="flex justify-between"><span className="font-semibold text-gray-900">{v.name}</span><span className="font-bold">{v.price} €</span></div>
            <div className="text-xs text-gray-500 mb-3">{v.note}</div>
            <button onClick={() => { P.addRequest(apartmentId, "servizio", `${v.name} (${v.price} €)`); setSent("Richiesta inviata. L'host ti risponde con la conferma e il link di pagamento."); }} className="w-full border border-gray-300 rounded-lg py-2 text-sm font-semibold">Richiedi</button>
          </Card>
        ))}
      </>
    );
  } else if (page === "locali") {
    body = (
      <>
        <Header title="Dove mangiare" subtitle="Consigliati dal tuo host" onBack={back} />
        {g.places.map((p) => (
          <Card key={p.id}>
            <div className="flex justify-between"><span className="font-semibold text-gray-900">{p.name}</span><span className="text-xs text-gray-400">{p.distance}</span></div>
            <div className="text-xs text-gray-500">{p.desc}</div>
            <div className="flex items-center justify-between mt-3">
              {p.discount ? <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-700 rounded-full px-2 py-0.5">{p.discount}</span> : <span />}
              <a href={p.mapsUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-blue-600 flex items-center gap-1"><MapPin size={13} /> Foto, menu e mappa</a>
            </div>
          </Card>
        ))}
      </>
    );
  } else if (page === "segnala") {
    body = (
      <>
        <Header title="Segnala un problema" subtitle="L'host riceve subito la segnalazione" onBack={back} />
        {sent ? <SentBox text={sent} /> : (
          <>
            <TextArea placeholder="Cosa non funziona?" value={text} onChange={(e) => setText(e.target.value)} />
            <button onClick={() => { if (!text.trim()) return; P.addRequest(apartmentId, "segnalazione", text.trim()); setSent("Segnalazione inviata. L'host ti contatterà al più presto."); }} className="w-full bg-gray-900 text-white rounded-xl py-3 font-bold mt-3 flex items-center justify-center gap-2"><Send size={16} /> Invia</button>
          </>
        )}
      </>
    );
  } else if (page === "mance") {
    body = (
      <>
        {!initialPage && <Header title="Mance" onBack={back} />}
        {cleaner ? (
          <div className="text-center pt-4">
            <Avatar name={cleaner.name} size="w-16 h-16 text-xl mx-auto mb-3" />
            <div className="text-xl font-bold text-gray-900">Ti è piaciuta la pulizia?</div>
            <p className="text-sm text-gray-500 mt-1 mb-6 px-4">{cleaner.name.split(" ")[0]} ha preparato l'appartamento per te. Una mancia è un bel modo per ringraziarla.</p>
            {cleaner.tipLinks.map((l) => (
              <a key={l.id} href={l.url.startsWith("http") ? l.url : "#"} target="_blank" rel="noreferrer" onClick={() => P.tipLinkOpened(cleaner.id, l.label, `Un ospite di ${apt.name}`)} className="block w-full border border-gray-300 rounded-full py-3 text-sm font-semibold text-gray-900 mb-2">
                {l.label}{!l.url.startsWith("http") && <span className="block text-xs text-gray-500 font-normal">{l.url}</span>}
              </a>
            ))}
            {cleaner.tipLinks.length === 0 && <p className="text-sm text-gray-400">L'addetta non ha ancora inserito metodi di pagamento.</p>}
            {initialPage && <button onClick={back} className="text-sm text-gray-500 font-semibold mt-6">Apri la guida dell'appartamento</button>}
          </div>
        ) : (
          <p className="text-sm text-gray-400 text-center">Nessuna addetta da ringraziare.</p>
        )}
      </>
    );
  } else {
    const TILES = [
      ...g.sections.map((x) => ({ key: "sec:" + x.id, icon: <SectionIcon name={x.icon} size={20} />, title: x.title, sub: x.locked ? "Con PIN" : "" })),
      { key: "servizi", icon: <Car size={20} />, title: "Servizi", sub: "Transfer, orari" },
      { key: "locali", icon: <Utensils size={20} />, title: "Dove mangiare", sub: "Con sconti" },
      { key: "segnala", icon: <Info size={20} />, title: "Segnala", sub: "Un problema" },
      { key: "mance", icon: <Heart size={20} />, title: "Mance", sub: "Per le pulizie" },
    ];
    body = (
      <>
        <div className="flex justify-center mb-3"><img src="/logo.png" alt="LavaBNB" className="h-6" /></div>
        <h2 className="text-2xl font-bold text-gray-900">{apt.name}</h2>
        <p className="text-sm text-gray-500 mt-1 mb-4">{g.welcome}</p>
        <div className="flex items-center gap-2 border border-gray-300 rounded-full px-4 py-2.5 mb-4">
          <Search size={16} className="text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca: wifi, spazzatura, check-out…" className="flex-1 text-sm outline-none bg-transparent" />
          {q && <button onClick={() => setQ("")}><X size={15} className="text-gray-400" /></button>}
        </div>
        {q.trim() ? (
          <div className="mb-4">
            {results.length === 0 && <p className="text-sm text-gray-400 text-center py-4">Nessun risultato per "{q}".</p>}
            {results.map((r, i) => (
              <button key={i} onClick={() => { setPage(r.k); setQ(""); }} className="w-full text-left border-b border-gray-100 py-3">
                <div className="text-sm font-semibold text-gray-900">{r.title}</div>
                <div className="text-xs text-gray-500 truncate">{r.sub}</div>
              </button>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 mb-4">
            {TILES.map((t) => (
              <button key={t.key} onClick={() => setPage(t.key)} className="border border-gray-200 rounded-2xl p-4 text-left">
                <div className="text-gray-800 mb-2">{t.icon}</div>
                <div className="text-sm font-bold text-gray-900">{t.title}</div>
                {t.sub && <div className="text-[11px] text-gray-500 flex items-center gap-1">{t.sub === "Con PIN" && <Lock size={10} />}{t.sub}</div>}
              </button>
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto px-6 pt-5 pb-6">{body}</div>
      {em && (
        <a href={`tel:${em.phone.replace(/\s/g, "")}`} className="mx-4 mb-4 border border-rose-200 bg-rose-50 rounded-2xl p-3 flex items-center gap-3">
          <span className="w-9 h-9 rounded-full bg-rose-600 text-white flex items-center justify-center"><Phone size={16} /></span>
          <div className="flex-1">
            <div className="text-sm font-bold text-rose-700">Emergenza</div>
            <div className="text-xs text-rose-700">Ora chiama: {em.label} · {em.phone}</div>
          </div>
        </a>
      )}
    </div>
  );
}

function SentBox({ text }) {
  return (
    <div className="bg-emerald-50 text-emerald-800 rounded-2xl p-5 text-center">
      <Check size={28} className="mx-auto mb-2" />
      <div className="text-sm font-semibold">{text}</div>
    </div>
  );
}
