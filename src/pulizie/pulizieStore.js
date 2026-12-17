// Stato della sezione Pulizie e Guida ospiti.
// ANTEPRIMA: i dati vivono in memoria (dati di prova). Dopo l'approvazione
// queste funzioni verranno collegate a Neon con le stesse firme.
import { useSyncExternalStore } from "react";
import * as db from "./pulizieDb";

function iso(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Identificativi unici (gli stessi vengono salvati nel database)
const nextId = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);

function withNotify(s, to, kind, text, ref = "") {
  return { ...s, notifications: [{ id: nextId("n"), to, kind, text, ref, date: new Date().toISOString(), read: false }, ...s.notifications] };
}
// Chi gestisce le pulizie del cliente: "lavanderia" (affidate: addette della lavanderia) o "host" (le gestisce lui con le sue addette)
export function modeOf(s, clientId) { return s.services[clientId]?.mode === "host" ? "host" : "lavanderia"; }
// Addette che possono fare le pulizie di quel cliente
export function cleanersFor(s, clientId) {
  return modeOf(s, clientId) === "host" ? s.cleaners.filter((c) => c.ownerClientId != null && String(c.ownerClientId) === String(clientId)) : s.cleaners.filter((c) => !c.ownerClientId);
}
// Assegnazione automatica: addetta preferita se libera a quell'ora, altrimenti l'addetta con meno pulizie quel giorno
// Modo di assegnazione: "auto" (preferita, poi la più libera), "preferita" (solo la preferita), "manuale"
export function assignModeOf(s) { return s.settings.assignMode || (s.settings.autoAssign === false ? "manuale" : "auto"); }
function pickCleaner(s, apt, date, time) {
  const busy = (id) => s.cleanings.some((c) => c.date === date && c.time === time && (c.cleanerId === id || (c.helpers || []).some((h) => h.cleanerId === id)));
  const team = cleanersFor(s, apt.clientId);
  // una sola addetta: sempre a lei (se libera a quell'ora)
  if (team.length === 1) return busy(team[0].id) ? { cleanerId: null, assignedBy: null } : { cleanerId: team[0].id, assignedBy: "unica" };
  const mode = modeOf(s, apt.clientId) === "host" ? "auto" : assignModeOf(s);
  if (mode === "manuale") return { cleanerId: null, assignedBy: null };
  const pref = apt.preferredCleanerId && team.some((c) => c.id === apt.preferredCleanerId) ? apt.preferredCleanerId : null;
  if (pref && !busy(pref)) return { cleanerId: pref, assignedBy: "preferita" };
  if (mode === "preferita") return { cleanerId: null, assignedBy: null };
  const load = (id) => s.cleanings.filter((c) => c.date === date && c.cleanerId === id).length;
  const free = cleanersFor(s, apt.clientId).filter((c) => !busy(c.id)).sort((a, b) => load(a.id) - load(b.id));
  return free[0] ? { cleanerId: free[0].id, assignedBy: "auto" } : { cleanerId: null, assignedBy: null };
}
function createCleaning(s, apt, date, time, source, note) {
  if (s.cleanings.some((c) => c.apartmentId === apt.id && c.date === date)) return s; // nessun doppione
  const { cleanerId, assignedBy } = pickCleaner(s, apt, date, time);
  const id = nextId("c");
  let n = { ...s, cleanings: [...s.cleanings, { id, apartmentId: apt.id, date, time, source, note, cleanerId, assignedBy, helpers: [], status: cleanerId ? "assegnata" : "da_assegnare", checklist: {} }] };
  if (cleanerId) n = withNotify(n, `cleaner:${cleanerId}`, "turno", `Nuova pulizia assegnata: ${apt.name}, ${date.split("-").reverse().slice(0, 2).join("/")}`, `cleaning:${id}`);
  else n = withNotify(n, "admin", "assegnare", `Pulizia da assegnare: ${apt.name}, ${date.split("-").reverse().slice(0, 2).join("/")}`, `cleaning:${id}`);
  return n;
}
// Se c'è un channel manager, è l'unica fonte: gli altri link vengono ignorati
export const isChannelManager = (l) => l.platform.startsWith("Channel manager");
export function activeLinks(apt) {
  const cm = apt.icalLinks.filter(isChannelManager);
  return cm.length ? cm : apt.icalLinks;
}

// Dati di prova usati solo dall'anteprima
function demoState() {
  return {
  // Servizi sbloccati dalla lavanderia per ogni cliente
  services: {
    1: { pulizie: true, guida: true, kit: { target: 4, oddExtra: true, comp: {
      1: { name: "Lenzuolo matrimoniale", d: 2, s: 0, g: 0, c: 0 },
      2: { name: "Lenzuolo singolo", d: 0, s: 2, g: 0, c: 0 },
      3: { name: "Federa", d: 2, s: 1, g: 0, c: 0 },
      4: { name: "Asciugamano viso", d: 0, s: 0, g: 1, c: 0 },
      5: { name: "Telo doccia", d: 0, s: 0, g: 1, c: 0 },
      6: { name: "Tappetino bagno", d: 0, s: 0, g: 0, c: 1 },
    } } },
    2: { pulizie: false, guida: false },
  },
  // Impostazioni generali del servizio (decise dalla lavanderia)
  // reviewEvery: ogni quante pulizie della stessa addetta compare la valutazione all'host
  // bonusPerFive: premio in euro pagato dalla lavanderia per ogni valutazione a 5 stelle
  // videoMaxPerClient / videoMaxMb: limite dei video caricati nelle guide ospiti di ogni cliente
  settings: { reviewEvery: 10, bonusPerFive: 5, autoAssign: true, videoMaxPerClient: 2, videoMaxMb: 50, waGroupUrl: "https://chat.whatsapp.com/esempio" },
  // Ore extra inserite dalla lavanderia (trasferimenti, formazione, correzioni)
  hourAdjustments: [
    { id: "h-1", cleanerId: "cl-1", date: iso(-10), minutes: 60, note: "Trasferimenti tra appartamenti" },
  ],
  // Buste paga caricate dalla lavanderia: visibili solo a te e all'addetta interessata
  payslips: [
    { id: "bp-1", cleanerId: "cl-1", month: (() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; })(), fileName: "busta-paga-esempio.pdf", url: null },
  ],
  // Premi già pagati alle addette (id valutazione → true)

  // Notifiche in app: to = "admin" | "cleaner:<id>" | "client:<id>"
  notifications: [
    { id: "n-1", to: "cleaner:cl-1", kind: "turno", ref: "cleaning:c-10", text: "Nuova pulizia assegnata: App. Mestre", date: new Date(Date.now() - 36e5 * 3).toISOString(), read: false },
    { id: "n-2", to: "cleaner:cl-1", kind: "mancia", text: "Un ospite di App. Mestre ha aperto il tuo link PayPal per lasciarti una mancia", date: new Date(Date.now() - 36e5 * 20).toISOString(), read: false },
    { id: "n-4", to: "admin", kind: "fatta", ref: "cleaning:c-4", text: "App. Mestre: straordinario di 45 min e danni segnalati", date: new Date(Date.now() - 864e5 * 2).toISOString(), read: false },
    { id: "n-8", to: "client:1", kind: "prenotazione", ref: "cleaning:c-10", text: "App. Mestre pulizia domani: nuova prenotazione prima del previsto · arrivo dopodomani, 4 ospiti per 2 notti", date: new Date().toISOString(), read: false },
    { id: "n-9", to: "admin", kind: "prenotazione", ref: "cleaning:c-10", text: "App. Mestre pulizia domani: nuova prenotazione prima del previsto · arrivo dopodomani, 4 ospiti per 2 notti", date: new Date().toISOString(), read: false },
    { id: "n-10", to: "admin", kind: "assegnare", text: "Pulizia da assegnare: App. Mestre", date: new Date(Date.now() - 36e5).toISOString(), read: false },
    { id: "n-6", to: "admin", kind: "conferma", ref: "cleaning:c-11", text: "App. Mira: data bloccata, la pulizia va fatta?", date: new Date().toISOString(), read: false },
    { id: "n-7", to: "client:1", kind: "conferma", ref: "cleaning:c-11", text: "App. Mira: data bloccata, la pulizia va fatta?", date: new Date().toISOString(), read: false },
    { id: "n-5", to: "client:1", kind: "segnalazione", ref: "cleaning:c-4", text: "App. Mestre: straordinario di 45 min e danni segnalati", date: new Date(Date.now() - 864e5 * 2).toISOString(), read: false },
    { id: "n-3", to: "cleaner:cl-1", kind: "voto", text: "B&B Casa Marina ti ha dato 4 stelle", date: new Date(Date.now() - 864e5 * 31).toISOString(), read: true },
  ],
  // Valutazioni periodiche dell'host sull'addetta (una ogni "reviewEvery" pulizie)
  reviews: [
    { id: "rv-1", clientId: 1, cleanerId: "cl-1", date: iso(-62), rating: 5, guests: "Molto soddisfatti", note: "Sempre precisa e puntuale", covered: 0, bonus: 5, bonusPaid: true },
    { id: "rv-2", clientId: 1, cleanerId: "cl-1", date: iso(-31), rating: 4, guests: "Soddisfatti", note: "Un ospite ha trovato capelli in doccia", covered: 0 },
    { id: "rv-3", clientId: 1, cleanerId: "cl-2", date: iso(-20), rating: 5, guests: "Molto soddisfatti", note: "", covered: 0, bonus: 5 },
  ],
  // Clienti che hanno premuto "Più tardi" in questa sessione (il popup torna al prossimo accesso)
  ratingSnoozed: {},
  cleaners: [
    {
      id: "cl-1", name: "Maria Rossi", email: "maria@esempio.it", phone: "+39 333 111 2233",
      tipLinks: [
        { id: "t1", label: "PayPal", url: "https://paypal.me/mariarossi" },
        { id: "t2", label: "Satispay", url: "https://satispay.com" },
      ],
    },
    {
      id: "cl-2", name: "Anna Bianchi", email: "anna@esempio.it", phone: "+39 333 444 5566",
      tipLinks: [{ id: "t3", label: "Revolut", url: "https://revolut.me/annab" }],
    },
    // Addetta di un host (si vede solo se il cliente gestisce da sé le pulizie)
    { id: "cl-h1", name: "Lucia Ferro", email: "lucia@esempio.it", phone: "+39 340 111 2233", tipLinks: [], ownerClientId: "1" },
  ],
  apartments: [
    {
      id: "apt-1", clientId: 1, addressId: "1", pulizieOff: false, guidaOff: false, name: "App. Mestre", address: "Via Piave 12, Mestre",
      icalLinks: [
        { id: "i1", platform: "Airbnb", url: "https://www.airbnb.it/calendar/ical/123.ics" },
        { id: "i2", platform: "Booking", url: "https://ical.booking.com/v1/export?t=abc" },
      ],
      checkoutTime: "10:00", cleaningFrom: "10:00", cleaningTo: "13:00",
      kit: "2 lenzuola matrimoniali, 4 asciugamani, 2 teli doccia", autoOrder: true,
      preferredCleanerId: "cl-1", price: 45,
      info: { hoursFlat: 2.5, lat: 45.4919, lng: 12.2425, beds: { double: 1, single: 2, confirmed: true } },
    },
    {
      id: "apt-2", clientId: 1, addressId: "2", pulizieOff: false, guidaOff: false, name: "App. Mira", address: "Via Nazionale 40, Mira",
      icalLinks: [{ id: "i3", platform: "Airbnb", url: "https://www.airbnb.it/calendar/ical/456.ics" }],
      checkoutTime: "11:00", cleaningFrom: "11:00", cleaningTo: "14:00",
      kit: "1 lenzuolo matrimoniale, 2 asciugamani", autoOrder: true,
      preferredCleanerId: "cl-2", price: 40,
      info: { hoursFlat: 2 },
    },
  ],
  cleanings: [
    ...[-28, -25, -22, -19, -16, -14, -12].map((d, i) => ({ id: `c-old-${i}`, apartmentId: "apt-1", date: iso(d), time: "10:00", source: i % 2 ? "Booking" : "Airbnb", cleanerId: "cl-1", status: "fatta", durationMin: 90 + i * 3, checklist: {} })),
    { id: "c-1", apartmentId: "apt-1", date: iso(-9), time: "10:00", source: "Airbnb", cleanerId: "cl-1", status: "fatta", durationMin: 95 },
    { id: "c-2", apartmentId: "apt-2", date: iso(-6), time: "11:00", source: "Booking", cleanerId: "cl-2", status: "fatta", durationMin: 80 },
    { id: "c-3", apartmentId: "apt-1", date: iso(-4), time: "10:00", source: "Airbnb", cleanerId: "cl-1", status: "fatta", durationMin: 105 },
    { id: "c-4", apartmentId: "apt-1", date: iso(-2), time: "10:00", source: "Booking", cleanerId: "cl-1", status: "fatta", guests: 3, endedAt: new Date(Date.now() - 864e5 * 2).toISOString(), report: { beds: { d: 1, s: 2 }, towels: 3, extraMin: 45, extraNote: "Cucina molto sporca, forno da sgrassare", damages: "Macchia di vino sul divano", by: "cl-1" } },
    { id: "c-5", apartmentId: "apt-2", date: iso(-1), time: "11:00", source: "Airbnb", cleanerId: "cl-2", status: "fatta", durationMin: 75 },
    { id: "c-6", apartmentId: "apt-1", date: iso(0), time: "10:00", source: "Airbnb", guests: 3, next: { set: true, arrival: iso(0), nights: 3, guests: 3 }, cleanerId: "cl-1", assignedBy: "preferita", helpers: [{ cleanerId: "cl-2", reason: "Pulizia profonda" }], status: "assegnata", checklist: {} },
    { id: "c-7", apartmentId: "apt-2", date: iso(2), time: "11:00", source: "Airbnb", guests: 2, next: { set: true, arrival: iso(3), nights: 2, guests: 2 }, cleanerId: "cl-2", assignedBy: "preferita", helpers: [], status: "assegnata", checklist: {} },
    { id: "c-8", apartmentId: "apt-1", date: iso(3), time: "10:00", source: "Booking", next: { set: true, arrival: iso(5), nights: 4, guests: null, blocked: true }, cleanerId: null, helpers: [], status: "da_assegnare", checklist: {} },
    { id: "c-9", apartmentId: "apt-2", date: iso(1), time: "11:00", source: "Airbnb", next: { set: true, arrival: iso(1), nights: 1, guests: null }, cleanerId: "cl-1", assignedBy: "preferita", helpers: [], status: "assegnata", checklist: {} },
    { id: "c-11", apartmentId: "apt-2", date: iso(5), time: "11:00", source: "Smoobu · data bloccata", status: "da_confermare", cleanerId: null, helpers: [], checklist: {} },
    { id: "c-12", apartmentId: "apt-2", date: iso(-3), time: "11:00", source: "Airbnb", guests: 2, cleanerId: "cl-2", status: "assegnata", helpers: [], checklist: {} },
    { id: "c-10", apartmentId: "apt-1", date: iso(1), time: "10:00", source: "Booking", guests: 4, next: { set: true, arrival: iso(2), nights: 2, guests: 4 }, cleanerId: "cl-1", assignedBy: "preferita", helpers: [], status: "assegnata", checklist: {} },
    { id: "c-11", apartmentId: "apt-1", date: iso(6), time: "10:00", source: "Airbnb", cleanerId: "cl-1", assignedBy: "preferita", helpers: [], status: "assegnata", checklist: {} },
    { id: "c-12", apartmentId: "apt-2", date: iso(11), time: "11:00", source: "Airbnb", cleanerId: "cl-1", assignedBy: "preferita", helpers: [], status: "assegnata", checklist: {} },
    { id: "c-13", apartmentId: "apt-1", date: iso(15), time: "10:00", source: "Booking", cleanerId: "cl-1", assignedBy: "preferita", helpers: [], status: "assegnata", checklist: {} },
  ],
  checklist: [
    "Cambio lenzuola e asciugamani",
    "Bagno: sanitari, doccia, specchio",
    "Cucina: piano, lavello, frigo",
    "Pavimenti aspirati e lavati",
    "Spazzatura svuotata",
    "Kit cortesia rifornito",
  ],
  guides: {
    "apt-1": {
      welcome: "Benvenuti! Qui trovate tutto quello che serve per il vostro soggiorno.",
      pin: "4821",
      sections: [
        { id: "s1", icon: "key", title: "Accesso", text: "Il portone è al civico 12. Cassetta di sicurezza a destra del citofono, codice 1975. L'appartamento è al 2° piano, interno 5.", video: "https://youtu.be/esempio", locked: true },
        { id: "s2", icon: "wifi", title: "Wi-Fi", text: "Rete: CasaMestre_5G\nPassword: benvenuti2026", video: "", locked: false },
        { id: "s3", icon: "temp", title: "Riscaldamento e A/C", text: "Il termostato è in corridoio: premete + o − per cambiare temperatura. Il climatizzatore si accende dal telecomando sul comodino (modalità ❄️ per raffreddare).", video: "", locked: false },
        { id: "s4", icon: "trash", title: "Spazzatura", text: "Differenziata: carta (martedì), plastica (giovedì), umido (lun-mer-sab). Bidoni in cortile.", video: "", locked: false },
        { id: "s5", icon: "out", title: "Check-out", text: "Entro le 10:00. Lasciate le chiavi sul tavolo e chiudete la porta.", video: "", locked: false },
      ],
      services: [
        { id: "v1", name: "Late check-out (13:00)", price: 20, note: "Disponibile se non ci sono arrivi quel giorno", kind: "late" },
        { id: "v2", name: "Early check-in (12:00)", price: 20, note: "Su richiesta, conferma l'host", kind: "early" },
        { id: "v3", name: "Transfer aeroporto Marco Polo", price: 35, note: "Indica data e orario del volo", kind: "transfer" },
      ],
      places: [
        { id: "p1", name: "Trattoria da Gigi", desc: "Pesce e cucina veneziana", distance: "350 m", mapsUrl: "https://maps.google.com/?q=Trattoria+da+Gigi+Mestre", discount: "-10% con codice LAVA10" },
        { id: "p2", name: "Bar Centrale", desc: "Colazione e aperitivo", distance: "120 m", mapsUrl: "https://maps.google.com/?q=Bar+Centrale+Mestre", discount: "Cappuccino + brioche 2,50 €" },
        { id: "p3", name: "Pizzeria Al Forno", desc: "Pizza napoletana, anche da asporto", distance: "600 m", mapsUrl: "https://maps.google.com/?q=Pizzeria+Mestre", discount: "" },
      ],
      emergency: [
        { id: "e1", from: "08:00", to: "20:00", label: "Host (Yegor)", phone: "+39 333 000 0001" },
        { id: "e2", from: "20:00", to: "08:00", label: "Reperibilità notte", phone: "+39 333 000 0002" },
      ],
    },
  },
  kitEvents: [
    { id: "k-1", apartmentId: "apt-1", kind: "inventario", items: { 1: 8, 2: 10, 3: 18, 4: 16, 5: 16, 6: 4 }, by: "Maria Rossi", at: new Date(Date.now() - 864e5 * 3).toISOString() },
  ],
  requests: [
    { id: "r-1", apartmentId: "apt-1", type: "segnalazione", text: "La lampadina del bagno non funziona", createdAt: new Date(Date.now() - 36e5 * 5).toISOString(), status: "nuova" },
  ],
};
}

// Stato iniziale vuoto: nell'app vera i dati arrivano dal database
function emptyState() {
  return {
    loaded: false, setupNeeded: false, loadError: "", saveError: "", guest: null, me: { role: null },
    services: {},
    settings: { reviewEvery: 10, bonusPerFive: 5, autoAssign: true, videoMaxPerClient: 2, videoMaxMb: 50 },
    ratingSnoozed: {},
    reviews: [],
    hourAdjustments: [],
    payslips: [],
    notifications: [],
    cleaners: [],
    archivedCleaners: [],
    apartments: [],
    cleanings: [],
    checklist: [
      "Cambio lenzuola e asciugamani",
      "Bagno: sanitari, doccia, specchio",
      "Cucina: piano, lavello, frigo",
      "Pavimenti aspirati e lavati",
      "Spazzatura svuotata",
      "Kit cortesia rifornito",
    ],
    guides: {},
    requests: [],
    kitEvents: [],
  };
}
let state = emptyState();
// Solo per l'anteprima: carica appartamenti, addette e pulizie di prova
export function loadDemoData() {
  state = { ...emptyState(), ...demoState(), loaded: true, demo: true };
  emit();
}

// ---------- Collegamento al database ----------
// Ogni modifica viene confrontata con lo stato precedente: le righe nuove o cambiate
// vengono salvate su Neon, quelle tolte vengono cancellate.
let persistOn = false;
const timers = {};
// Righe tolte dallo stato che però NON vanno cancellate dal database (addetta archiviata)
const keepInDb = new Set();
// Salvataggi in corso: finché ce ne sono, l'aggiornamento automatico non ricarica i dati
// (prima poteva ricaricare dati vecchi e far "ricomparire" una modifica appena fatta)
let inflight = 0;
let writeSeq = 0;
function later(key, fn, ms = 0) {
  clearTimeout(timers[key]);
  writeSeq++;
  timers[key] = setTimeout(async () => {
    delete timers[key];
    inflight++;
    try {
      const err = await fn();
      if (err) reportSaveError(err);
    } catch (e) {
      reportSaveError(e);
    } finally {
      inflight--;
      writeSeq++;
    }
  }, ms);
}
function reportSaveError(err) {
  console.error("Salvataggio pulizie non riuscito:", err);
  state = { ...state, saveError: "Una modifica non è stata salvata. Controlla la connessione e riprova." };
  emit();
}
export function clearSaveError() { state = { ...state, saveError: "" }; emit(); }
const DEBOUNCE = { apartments: 700, cleaners: 500 };
const pendingInsert = new Set();
function syncDiff(old, neu) {
  Object.keys(db.TABLES).forEach((c) => {
    if (old[c] === neu[c]) return;
    const before = new Map((old[c] || []).map((x) => [x.id, x]));
    const nowIds = new Set();
    (neu[c] || []).forEach((x) => {
      nowIds.add(x.id);
      if (before.get(x.id) !== x) {
        const key = `${c}:${x.id}`;
        if (!before.has(x.id)) pendingInsert.add(key);
        later(key, async () => {
          const cur = (state[c] || []).find((y) => y.id === x.id);
          if (!cur) { pendingInsert.delete(key); return null; }
          if (pendingInsert.has(key)) {
            pendingInsert.delete(key);
            return db.insertRow(c, cur);
          }
          return db.updateRow(c, cur);
        }, DEBOUNCE[c] || 0);
      }
    });
    const removed = [...before.keys()].filter((id) => !nowIds.has(id) && !keepInDb.delete(`${c}:${id}`));
    if (removed.length) later(`${c}:del:${removed.join(",")}`, () => db.deleteRows(c, removed));
  });
  if (old.services !== neu.services) {
    Object.keys(neu.services).forEach((k) => {
      if (old.services[k] !== neu.services[k]) later(`svc:${k}`, () => db.saveService(k, state.services[k]));
    });
  }
  if (old.settings !== neu.settings) later("settings", () => db.saveSettings(state.settings), 400);
  if (old.guides !== neu.guides) {
    Object.keys(neu.guides).forEach((k) => {
      if (old.guides[k] !== neu.guides[k]) later(`guide:${k}`, () => db.saveGuide(k, state.guides[k]), 800);
    });
  }
}
export async function loadFromDb() {
  if (state.demo) return { ok: true };
  persistOn = false;
  const res = await db.loadAll();
  if (!res.ok) {
    state = { ...emptyState(), loaded: true, setupNeeded: !!res.setupNeeded, loadError: res.error || "" };
    emit();
    return res;
  }
  state = {
    ...emptyState(), ...res.data, settings: { ...emptyState().settings, ...res.data.settings }, me: res.who, loaded: true,
    needsSqlUpdate: !res.schemaV2,
    needsSqlV3: !res.schemaV3,
    needsSqlV4: !res.schemaV4,
  };
  emit();
  persistOn = true;
  return res;
}
// Ricarica dal database solo se non ci sono salvataggi in corso
export async function refreshIfIdle() {
  if (!persistOn || inflight || Object.keys(timers).length) return;
  const seq = writeSeq;
  const res = await db.loadAll();
  // nel frattempo è stata fatta una modifica: questi dati sono già vecchi, si scartano
  if (!res.ok || seq !== writeSeq || inflight || Object.keys(timers).length) return;
  state = {
    ...emptyState(), ...res.data, settings: { ...emptyState().settings, ...res.data.settings }, me: res.who, loaded: true,
    needsSqlUpdate: !res.schemaV2, needsSqlV3: !res.schemaV3, needsSqlV4: !res.schemaV4,
  };
  emit();
}
export function resetStore() {
  persistOn = false;
  state = emptyState();
  emit();
}

// ---------- Guida pubblica per gli ospiti (senza accesso) ----------
export async function loadGuest(apartmentId) {
  const res = await db.callApi(`/api/guida?apt=${encodeURIComponent(apartmentId)}`);
  if (!res.ok) {
    state = { ...emptyState(), loaded: true, loadError: res.error };
    emit();
    return res;
  }
  const g = res.guide || {};
  state = {
    ...emptyState(),
    loaded: true,
    guest: { apartmentId, pinOk: false },
    apartments: [res.apartment],
    cleaners: res.cleaner ? [res.cleaner] : [],
    cleanings: res.cleaner ? [{ id: "ultima", apartmentId, cleanerId: res.cleaner.id, status: "fatta", date: res.lastCleaningDate || iso(0) }] : [],
    guides: { [apartmentId]: g },
  };
  emit();
  return res;
}
// Sezioni protette: il testo arriva dal server solo con il PIN giusto
export async function unlockGuest(apartmentId, pin) {
  const res = await db.callApi(`/api/guida?apt=${encodeURIComponent(apartmentId)}&pin=${encodeURIComponent(pin)}`);
  if (!res.ok || !res.pinOk) return false;
  state = { ...state, guest: { ...state.guest, pinOk: true }, guides: { ...state.guides, [apartmentId]: res.guide } };
  emit();
  return true;
}

const listeners = new Set();
function emit() { listeners.forEach((l) => l()); }
function update(fn) {
  const old = state;
  state = fn(state);
  emit();
  if (persistOn && !state.guest) syncDiff(old, state);
}
export function usePulizie() {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state);
}
export function getState() { return state; }

// ---------- Lavanderia ----------
export function setService(clientId, key, value) {
  update((s) => ({ ...s, services: { ...s.services, [clientId]: { ...(s.services[clientId] || {}), [key]: value } } }));
}
export function setSetting(key, value) { update((s) => ({ ...s, settings: { ...s.settings, [key]: value } })); }
export function payBonus(reviewId) { update((s) => ({ ...s, reviews: s.reviews.map((r) => (r.id === reviewId ? { ...r, bonusPaid: true } : r)) })); }
export function bonusesOf(s, cleanerId) {
  return s.reviews
    .filter((r) => r.rating === 5 && (!cleanerId || r.cleanerId === cleanerId))
    .map((r) => ({ review: r, amount: r.bonus ?? s.settings.bonusPerFive, paid: !!r.bonusPaid }));
}
export function addCleaner({ name, email, phone, ownerClientId = null }) {
  update((s) => ({ ...s, cleaners: [...s.cleaners, { id: nextId(), name: name.trim(), email: (email || "").trim().toLowerCase(), phone: (phone || "").trim(), tipLinks: [], ownerClientId: ownerClientId == null ? null : String(ownerClientId) }] }));
}
// Una sola addetta per questo cliente: le pulizie ancora da assegnare (da oggi in poi) vanno a lei
export function autoAssignSingle(clientId) {
  const team = cleanersFor(state, clientId);
  if (team.length !== 1) return 0;
  const aptIds = new Set(state.apartments.filter((a) => String(a.clientId) === String(clientId)).map((a) => a.id));
  const today = todayISO();
  const todo = state.cleanings.filter((c) => aptIds.has(c.apartmentId) && c.status === "da_assegnare" && !c.cleanerId && c.date >= today);
  todo.forEach((c) => assignCleaner(c.id, team[0].id));
  return todo.length;
}
// L'host toglie una sua addetta (le pulizie già assegnate a lei tornano da assegnare)
export function removeOwnCleaner(cleanerId) {
  update((s) => ({
    ...s,
    cleaners: s.cleaners.filter((c) => c.id !== cleanerId),
    cleanings: s.cleanings.map((c) => (c.cleanerId === cleanerId && !["fatta", "annullata"].includes(c.status) ? { ...c, cleanerId: null, assignedBy: null, status: c.status === "da_confermare" ? c.status : "da_assegnare" } : c)),
  }));
}
// La lavanderia elimina un'addetta: le pulizie in programma tornano da assegnare, quelle fatte tengono il suo nome.
// Con il database aggiornato l'addetta viene ARCHIVIATA: non entra più nell'app e sparisce dagli elenchi,
// ma valutazioni, ore extra e buste paga restano nel database e si può ripristinare (restoreCleaner).
// Restituisce cosa è cambiato, per poterlo rimettere com'era.
export function deleteCleaner(cleanerId) {
  const cl = state.cleaners.find((c) => c.id === cleanerId);
  if (!cl) return null;
  const snap = {
    cleaner: cl,
    assigned: state.cleanings.filter((c) => c.cleanerId === cleanerId && !["fatta", "annullata"].includes(c.status)).map((c) => c.id),
    done: state.cleanings.filter((c) => c.cleanerId === cleanerId && ["fatta", "annullata"].includes(c.status)).map((c) => c.id),
    preferred: state.apartments.filter((a) => a.preferredCleanerId === cleanerId).map((a) => a.id),
    archived: !!(state.demo || db.canArchive()),
  };
  const rest = {
    reviews: state.reviews.filter((r) => r.cleanerId === cleanerId),
    hourAdjustments: state.hourAdjustments.filter((h) => h.cleanerId === cleanerId),
    payslips: (state.payslips || []).filter((p) => p.cleanerId === cleanerId),
  };
  if (snap.archived && !state.demo) {
    // non cancellare queste righe: l'addetta viene solo archiviata
    keepInDb.add(`cleaners:${cleanerId}`);
    Object.entries(rest).forEach(([k, rows]) => rows.forEach((r) => keepInDb.add(`${k}:${r.id}`)));
    later(`archive:${cleanerId}`, () => db.setCleanerArchived(cleanerId, true));
  }
  update((s) => ({
    ...s,
    cleaners: s.cleaners.filter((c) => c.id !== cleanerId),
    archivedCleaners: snap.archived ? [{ ...cl, archivedAt: new Date().toISOString(), _rest: rest }, ...(s.archivedCleaners || [])] : s.archivedCleaners,
    apartments: s.apartments.map((a) => (a.preferredCleanerId === cleanerId ? { ...a, preferredCleanerId: null } : a)),
    cleanings: s.cleanings.map((c) => {
      let n = c;
      if ((c.helpers || []).some((h) => h.cleanerId === cleanerId)) n = { ...n, helpers: c.helpers.filter((h) => h.cleanerId !== cleanerId) };
      if (c.cleanerId !== cleanerId) return n;
      if (c.status === "fatta") return { ...n, cleanerId: null, report: { ...(c.report || {}), doneBy: (c.report || {}).doneBy || cl.name } };
      if (c.status === "annullata") return { ...n, cleanerId: null };
      return { ...n, cleanerId: null, assignedBy: null, status: c.status === "da_confermare" ? c.status : "da_assegnare" };
    }),
    reviews: s.reviews.filter((r) => r.cleanerId !== cleanerId),
    hourAdjustments: s.hourAdjustments.filter((h) => h.cleanerId !== cleanerId),
    payslips: (s.payslips || []).filter((p) => p.cleanerId !== cleanerId),
  }));
  return snap;
}
// Ripristina un'addetta archiviata e rimette com'erano le pulizie ancora libere e gli appartamenti preferiti
export async function restoreCleaner(cleanerId, snap = {}) {
  const arch = (state.archivedCleaners || []).find((c) => c.id === cleanerId);
  if (!state.demo) {
    const err = await db.setCleanerArchived(cleanerId, false);
    if (err) return { ok: false, error: "Non ho potuto ripristinare l'addetta: " + (err.message || err) };
    await loadFromDb();
  } else if (arch) {
    const { _rest = {}, archivedAt, ...cl } = arch;
    update((s) => ({
      ...s,
      cleaners: [...s.cleaners, cl],
      archivedCleaners: (s.archivedCleaners || []).filter((c) => c.id !== cleanerId),
      reviews: [...s.reviews, ...(_rest.reviews || [])],
      hourAdjustments: [...s.hourAdjustments, ...(_rest.hourAdjustments || [])],
      payslips: [...(s.payslips || []), ...(_rest.payslips || [])],
    }));
  }
  if (!state.cleaners.some((c) => c.id === cleanerId)) return { ok: false, error: "Addetta non trovata tra quelle archiviate" };
  let back = 0;
  const keepStatus = new Set();
  (snap.assigned || []).forEach((id) => {
    const c = state.cleanings.find((x) => x.id === id);
    if (!c || c.cleanerId) return; // nel frattempo l'ha presa un'altra addetta: resta così
    if (c.status === "da_assegnare") { assignCleaner(id, cleanerId); back++; }
    else if (c.status === "da_confermare") { keepStatus.add(id); back++; }
  });
  const done = new Set([...(snap.done || []), ...keepStatus]);
  const prefs = new Set(snap.preferred || []);
  if (done.size || prefs.size) {
    update((s) => ({
      ...s,
      cleanings: s.cleanings.map((c) => (done.has(c.id) && !c.cleanerId ? { ...c, cleanerId } : c)),
      apartments: s.apartments.map((a) => (prefs.has(a.id) && !a.preferredCleanerId ? { ...a, preferredCleanerId: cleanerId } : a)),
    }));
  }
  return { ok: true, reassigned: back };
}
// Compenso concordato dall'host con la sua addetta (pulizie gestite dall'host)
export function cleanerPayOf(apt) { const v = Number(apt?.info?.cleanerPay); return v > 0 ? v : null; }
export function hostPayFor(s, cleanerId, month) {
  const rows = s.cleanings.filter((c) => c.status === "fatta" && c.date.startsWith(month) && c.cleanerId === cleanerId).map((c) => {
    const apt = s.apartments.find((a) => a.id === c.apartmentId);
    return { id: c.id, date: c.date, label: apt?.name || "", pay: cleanerPayOf(apt) };
  });
  return { rows, total: rows.reduce((t, r) => t + (r.pay || 0), 0), missing: rows.filter((r) => r.pay == null).length };
}
export function assignCleaner(cleaningId, cleanerId) {
  update((s) => {
    const c0 = s.cleanings.find((c) => c.id === cleaningId);
    const apt = s.apartments.find((a) => a.id === c0.apartmentId);
    let n = {
      ...s,
      cleanings: s.cleanings.map((c) => c.id === cleaningId
        ? { ...c, cleanerId: cleanerId || null, assignedBy: cleanerId ? "lavanderia" : null, status: c.status === "fatta" ? "fatta" : cleanerId ? "assegnata" : "da_assegnare" }
        : c),
    };
    if (cleanerId && cleanerId !== c0.cleanerId) n = withNotify(n, `cleaner:${cleanerId}`, "turno", `Nuova pulizia assegnata: ${apt.name}, ${c0.date.split("-").reverse().slice(0, 2).join("/")}`, `cleaning:${cleaningId}`);
    if (c0.cleanerId && c0.cleanerId !== cleanerId) n = withNotify(n, `cleaner:${c0.cleanerId}`, "turno", `Pulizia tolta dai tuoi turni: ${apt.name}, ${c0.date.split("-").reverse().slice(0, 2).join("/")}`);
    return n;
  });
}
export function addHelper(cleaningId, cleanerId, reason) {
  update((s) => {
    const c0 = s.cleanings.find((c) => c.id === cleaningId);
    const apt = s.apartments.find((a) => a.id === c0.apartmentId);
    const main = s.cleaners.find((c) => c.id === c0.cleanerId);
    const n = { ...s, cleanings: s.cleanings.map((c) => (c.id === cleaningId ? { ...c, helpers: [...(c.helpers || []), { cleanerId, reason }] } : c)) };
    return withNotify(n, `cleaner:${cleanerId}`, "turno", `Ti è stato chiesto aiuto${main ? ` da affiancare a ${main.name.split(" ")[0]}` : ""}: ${apt.name}, ${c0.date.split("-").reverse().slice(0, 2).join("/")} (${reason})`);
  });
}
export function cancelCleaning(cleaningId) {
  update((s) => {
    const c0 = s.cleanings.find((c) => c.id === cleaningId);
    const apt = s.apartments.find((a) => a.id === c0.apartmentId);
    let n = { ...s, cleanings: s.cleanings.map((c) => (c.id === cleaningId ? { ...c, status: "annullata" } : c)) };
    const who = [c0.cleanerId, ...(c0.helpers || []).map((h) => h.cleanerId)].filter(Boolean);
    who.forEach((id) => { n = withNotify(n, `cleaner:${id}`, "turno", `Pulizia annullata: ${apt?.name || ""}, ${c0.date.split("-").reverse().slice(0, 2).join("/")}`); });
    return n;
  });
}
// Segnalazione dell'addetta durante la pulizia (danno, problema, manca qualcosa): arriva subito a lavanderia e host.
// Le foto si mandano nel gruppo WhatsApp "Segnalazioni" con appartamento e data già scritti.
export function addIssue(cleaningId, { type, text, by }) {
  update((s) => {
    const c0 = s.cleanings.find((c) => c.id === cleaningId);
    if (!c0) return s;
    const apt = s.apartments.find((a) => a.id === c0.apartmentId);
    const issue = { id: nextId(), type, text: text.trim(), by, at: new Date().toISOString() };
    let n = { ...s, cleanings: s.cleanings.map((c) => (c.id === cleaningId ? { ...c, report: { ...(c.report || {}), issues: [...((c.report || {}).issues || []), issue] } } : c)) };
    const txt = `${apt?.name || ""} ${dmy(c0.date)}: ${type.toLowerCase()} segnalato`;
    n = withNotify(n, "admin", "fatta", txt, `cleaning:${cleaningId}`);
    n = withNotify(n, `client:${apt?.clientId}`, "segnalazione", txt, `cleaning:${cleaningId}`);
    return n;
  });
}
// Testo pronto per WhatsApp: appartamento, data, tipo e descrizione
export function issueMessage(s, c, issue) {
  const apt = s.apartments.find((a) => a.id === c.apartmentId);
  const d = new Date(`${c.date}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
  return `🔔 SEGNALAZIONE ${issue.type.toUpperCase()}\n🏠 ${apt?.name || ""}${apt?.address ? ` – ${apt.address}` : ""}\n📅 ${d}\n📝 ${issue.text}${issue.by ? `\n👤 ${issue.by}` : ""}\n(foto qui sotto)`;
}

// Appunti sulla pulizia (lavanderia e host) e richieste di informazioni all'altra parte
export function addNote(cleaningId, { text, by, from, ask }) {
  update((s) => {
    const c0 = s.cleanings.find((c) => c.id === cleaningId);
    if (!c0 || !text.trim()) return s;
    const apt = s.apartments.find((a) => a.id === c0.apartmentId);
    const note = { id: nextId(), text: text.trim(), by, from, ask: !!ask, at: new Date().toISOString() };
    let n = { ...s, cleanings: s.cleanings.map((c) => (c.id === cleaningId ? { ...c, report: { ...(c.report || {}), notes: [...((c.report || {}).notes || []), note] } } : c)) };
    if (ask) {
      const to = from === "admin" ? `client:${apt?.clientId}` : "admin";
      n = withNotify(n, to, "info", `${apt?.name || ""} pulizia ${dmy(c0.date)} · ${by} chiede: ${note.text}`, `cleaning:${cleaningId}`);
    }
    return n;
  });
}

// Data bloccata nel calendario: la lavanderia o l'host decidono se la pulizia va fatta (sì → si assegna come le altre)
export function confirmBlocked(cleaningId, yes) {
  update((s) => {
    const c0 = s.cleanings.find((c) => c.id === cleaningId);
    if (!c0 || c0.status !== "da_confermare") return s;
    const apt = s.apartments.find((a) => a.id === c0.apartmentId);
    const ref = `cleaning:${cleaningId}`;
    let n = { ...s, notifications: s.notifications.map((x) => (x.ref === ref && x.kind === "conferma" ? { ...x, read: true } : x)) };
    if (!yes) return { ...n, cleanings: n.cleanings.map((c) => (c.id === cleaningId ? { ...c, status: "annullata", report: { ...(c.report || {}), blockAnswer: "no" } } : c)) };
    const { cleanerId, assignedBy } = pickCleaner(n, apt, c0.date, c0.time);
    n = { ...n, cleanings: n.cleanings.map((c) => (c.id === cleaningId ? { ...c, cleanerId, assignedBy, status: cleanerId ? "assegnata" : "da_assegnare", report: { ...(c.report || {}), blockAnswer: "si" } } : c)) };
    if (cleanerId) n = withNotify(n, `cleaner:${cleanerId}`, "turno", `Nuova pulizia assegnata: ${apt.name}, ${dmy(c0.date)}`, ref);
    else n = withNotify(n, "admin", "assegnare", `Pulizia da assegnare: ${apt.name}, ${dmy(c0.date)}`, ref);
    return n;
  });
}
// Pulizia passata segnata come fatta dalla lavanderia (es. l'addetta non l'ha chiusa dall'app o l'ha fatta qualcun altro)
export function markDoneByAdmin(cleaningId, { cleanerId = null, name = "" } = {}) {
  update((s) => ({
    ...s,
    cleanings: s.cleanings.map((c) => (c.id === cleaningId
      ? { ...c, status: "fatta", endedAt: c.endedAt || `${c.date}T12:00:00.000Z`, cleanerId: cleanerId || (name.trim() ? null : c.cleanerId), report: { ...(c.report || {}), manual: true, doneBy: name.trim() || s.cleaners.find((x) => x.id === cleanerId)?.name || "", by: cleanerId || null } }
      : c)),
  }));
}
export function removeHelper(cleaningId, cleanerId) {
  update((s) => ({ ...s, cleanings: s.cleanings.map((c) => (c.id === cleaningId ? { ...c, helpers: (c.helpers || []).filter((h) => h.cleanerId !== cleanerId) } : c)) }));
}
export function markRead(to, kinds) {
  update((s) => ({ ...s, notifications: s.notifications.map((n) => (n.to === to && (!kinds || kinds.includes(n.kind)) ? { ...n, read: true } : n)) }));
}
export function markNotificationRead(id) {
  update((s) => ({ ...s, notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) }));
}
export function unread(s, to, kinds) {
  return s.notifications.filter((n) => n.to === to && !n.read && (!kinds || kinds.includes(n.kind)));
}
export function tipLinkOpened(cleanerId, label, where) {
  if (state.guest) {
    db.callApi("/api/guida", { action: "mancia", apt: state.guest.apartmentId, cleanerId, label });
    return;
  }
  update((s) => withNotify(s, `cleaner:${cleanerId}`, "mancia", `${where} ha aperto il tuo link ${label} per lasciarti una mancia`));
}
// Simula la lettura dei calendari iCal: aggiunge le pulizie dei check-out futuri
export async function syncIcal(apartmentId) {
  if (state.demo) {
    update((s) => {
      const apt = s.apartments.find((a) => a.id === apartmentId);
      const existing = s.cleanings.filter((c) => c.apartmentId === apartmentId).map((c) => c.date);
      const day = [6, 9, 13].map(iso).find((d) => !existing.includes(d));
      const src = apt && activeLinks(apt)[0];
      if (!apt || !day || !src) return s;
      return createCleaning(s, apt, day, apt.cleaningFrom, src.platform.replace("Channel manager (", "").replace(")", ""));
    });
    return { ok: true };
  }
  // Prima salva i link appena inseriti, poi chiede al server di leggere i calendari
  const apt = state.apartments.find((a) => a.id === apartmentId);
  if (apt) {
    clearTimeout(timers[`apartments:${apt.id}`]);
    delete timers[`apartments:${apt.id}`];
    const key = `apartments:${apt.id}`;
    const err = pendingInsert.has(key) ? await db.insertRow("apartments", apt) : await db.updateRow("apartments", apt);
    pendingInsert.delete(key);
    if (err) return { ok: false, error: err.message };
  }
  const res = await db.callApi("/api/ical-sync", { apartmentId });
  if (res.ok) await loadFromDb();
  return res;
}

// ---------- Host ----------
// Pulizie fatte dalla stessa addetta per questo host, non ancora coperte da una valutazione
export function pendingReview(s, clientId) {
  const aptIds = s.apartments.filter((a) => a.clientId === clientId).map((a) => a.id);
  for (const cl of s.cleaners) {
    const done = s.cleanings.filter((c) => aptIds.includes(c.apartmentId) && c.cleanerId === cl.id && c.status === "fatta").length;
    const covered = s.reviews.filter((r) => r.clientId === clientId && r.cleanerId === cl.id).reduce((t, r) => t + r.covered, 0);
    if (done - covered >= s.settings.reviewEvery) return { cleaner: cl, count: done - covered };
  }
  return null;
}
export function addReview({ clientId, clientName, cleanerId, rating, guests, note, covered }) {
  update((s) => {
    const bonus = rating === 5 ? s.settings.bonusPerFive : 0;
    let n = { ...s, reviews: [...s.reviews, { id: nextId("rv"), clientId, clientName, cleanerId, date: iso(0), rating, guests, note, covered, bonus }] };
    n = withNotify(n, `cleaner:${cleanerId}`, "voto", `${clientName} ti ha dato ${rating} stell${rating === 1 ? "a" : "e"}${bonus ? ` · premio di ${bonus} € in arrivo` : ""}`);
    if (bonus) n = withNotify(n, "admin", "premio", `Premio di ${bonus} € da pagare a ${s.cleaners.find((c) => c.id === cleanerId)?.name}`);
    return n;
  });
}
export function setReviewEvery(n) { update((s) => ({ ...s, settings: { ...s.settings, reviewEvery: n } })); }
// Pulizia inserita a mano (prenotazione diretta o da un canale senza iCal)
export function addManualCleaning({ apartmentId, date, time, note }) {
  update((s) => {
    const apt = s.apartments.find((a) => a.id === apartmentId);
    return createCleaning(s, apt, date, time || apt.cleaningFrom, "Manuale", note);
  });
}
export function snoozeRating(clientId) {
  update((s) => ({ ...s, ratingSnoozed: { ...s.ratingSnoozed, [clientId]: true } }));
}
export function resetSession() {
  update((s) => ({ ...s, ratingSnoozed: {} }));
}
export function updateApartment(id, fields) {
  update((s) => ({ ...s, apartments: s.apartments.map((a) => (a.id === id ? { ...a, ...fields } : a)) }));
}
export function addApartment(clientId, name, address = "") {
  const id = nextId("apt");
  update((s) => ({
    ...s,
    apartments: [...s.apartments, { id, clientId, addressId: null, pulizieOff: false, guidaOff: false, name, address, icalLinks: [], checkoutTime: "10:00", cleaningFrom: "10:00", cleaningTo: "13:00", kit: "", autoOrder: true, preferredCleanerId: null, price: 0, info: {} }],
  }));
  return id;
}
// Gli appartamenti già registrati per la biancheria (strutture/indirizzi del cliente) diventano
// anche appartamenti per pulizie e guida. Si crea solo quello che manca; il nome resta modificabile.
export function syncFromAddresses(clientId, addresses) {
  if (!state.loaded || state.needsSqlUpdate) return;
  // Appartamenti già importati senza indirizzo: si copia quello della struttura
  const empty = state.apartments.filter((x) => x.clientId === clientId && x.addressId && !(x.address || "").trim());
  empty.forEach((x) => {
    const src = (addresses || []).find((a) => String(a.id) === String(x.addressId));
    if (src && src.address) updateApartment(x.id, { address: src.address });
  });
  const missing = (addresses || []).filter(
    (a) => !state.apartments.some((x) => x.clientId === clientId && String(x.addressId) === String(a.id))
  );
  if (!missing.length) return;
  update((s) => ({
    ...s,
    apartments: [
      ...s.apartments,
      ...missing.map((a) => ({
        id: `indirizzo-${a.id}`, clientId, addressId: String(a.id), name: a.label || a.address, address: a.address || "",
        icalLinks: [], checkoutTime: "10:00", cleaningFrom: "10:00", cleaningTo: "13:00", kit: "", autoOrder: true,
        preferredCleanerId: null, price: 0, pulizieOff: false, guidaOff: false, info: {},
      })),
    ],
  }));
}
// Esclude (o rimette) un appartamento dalle pulizie o dalla guida, senza cancellarlo
export function setAptExcluded(apartmentId, service, excluded) {
  updateApartment(apartmentId, { [service === "pulizie" ? "pulizieOff" : "guidaOff"]: excluded });
}
export function updateGuide(apartmentId, fields) {
  update((s) => ({ ...s, guides: { ...s.guides, [apartmentId]: { ...emptyGuide(), ...(s.guides[apartmentId] || {}), ...fields } } }));
}
export function emptyGuide() {
  return { welcome: "Benvenuti!", pin: "", sections: [], services: [], places: [], emergency: [] };
}
export function setRequestStatus(id, status) {
  update((s) => ({ ...s, requests: s.requests.map((r) => (r.id === id ? { ...r, status } : r)) }));
}

// Voci della checklist di una pulizia: quelle di base + i promemoria dell'host per l'appartamento
export function checklistFor(s, apt) {
  const base = (s.checklist || []).map((text, i) => ({ key: i, text }));
  const extra = ((apt && apt.info && apt.info.tasks) || []).map((text, i) => ({ key: `t${i}`, text, host: true }));
  return [...base, ...extra];
}
// ---------- Addetta ----------
export function toggleChecklist(cleaningId, idx) {
  update((s) => ({
    ...s,
    cleanings: s.cleanings.map((c) => c.id === cleaningId ? { ...c, checklist: { ...(c.checklist || {}), [idx]: !(c.checklist || {})[idx] } } : c),
  }));
}
// ---------- Kit, ore a forfait, posizione ----------
const dmy = (d) => String(d || "").split("-").reverse().slice(0, 2).join("/");
export function hm(min) { const h = Math.floor((min || 0) / 60), m = (min || 0) % 60; return h ? `${h}h${m ? ` ${String(m).padStart(2, "0")}m` : ""}` : `${m} min`; }
// Ore a forfait dell'appartamento, in minuti (null se non impostate)
export function flatMin(apt) { const h = Number(apt?.info?.hoursFlat); return h > 0 ? Math.round(h * 60) : null; }
// Link per aprire la posizione: punto GPS > link di Google Maps > indirizzo
export function mapsHref(apt) {
  const i = apt?.info || {};
  if (i.lat != null && i.lng != null && i.lat !== "" && i.lng !== "") return `https://www.google.com/maps/search/?api=1&query=${i.lat},${i.lng}`;
  if (i.mapUrl && /^https?:\/\//i.test(i.mapUrl)) return i.mapUrl;
  if ((apt?.address || "").trim()) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(apt.address)}`;
  return null;
}

// ---------- Letti, kit di biancheria e scorte in casa ----------
// Composizione standard (modificabile dalla lavanderia per ogni cliente), per pezzo del catalogo:
//   d = per ogni letto matrimoniale preparato, s = per ogni letto singolo, g = per ogni ospite (bagno), c = una volta a pulizia
export function defaultKit(catalog = []) {
  // Solo capi da camera e bagno (esclusi teli massaggio, spa, piscina…)
  const ok = catalog.filter((it) => !/massagg|spa\b|piscin|cucina|tovagl|accappat/i.test(it.name || ""));
  const find = (re) => ok.find((it) => re.test(it.name || ""));
  const comp = {};
  const put = (it, f) => { if (it) comp[it.id] = { name: it.name, d: 0, s: 0, g: 0, c: 0, ...(comp[it.id] || {}), ...f }; };
  put(find(/lenzuol.*matrim/i), { d: 2 });
  put(find(/lenzuol.*singol/i), { s: 2 });
  put(find(/federa/i), { d: 2, s: 1 });
  put(find(/asciugaman.*viso|viso/i), { g: 1 });
  put(find(/telo.*(doccia|bagno)/i), { g: 1 });
  put(find(/tappetin|scendibagno/i), { c: 1 });
  return { target: 4, oddExtra: true, comp };
}
export function kitOf(s, clientId) { return s.services[clientId]?.kit || null; }
export function setKitSettings(clientId, kit) {
  update((s) => ({ ...s, services: { ...s.services, [clientId]: { ...(s.services[clientId] || {}), kit } } }));
}
export function bedsOf(apt) { const b = apt?.info?.beds; return b && (b.double != null || b.single != null) ? { double: Number(b.double) || 0, single: Number(b.single) || 0 } : null; }
export function setBeds(aptId, beds) {
  const apt = state.apartments.find((a) => a.id === aptId);
  updateApartment(aptId, { info: { ...(apt?.info || {}), beds } });
}
// Letti da preparare per N ospiti: prima i matrimoniali (2 posti), poi i singoli.
// Con "ospiti dispari → letto in più" si prepara un posto in più (es. 3 ospiti con 1 matrimoniale + 2 singoli → tutti e 3 i letti).
export function bedsFor(guests, beds, oddExtra = true) {
  const g = Number(guests) || 0;
  if (!g || !beds) return null;
  const cap = beds.double * 2 + beds.single;
  let places = oddExtra && g % 2 ? g + 1 : g;
  places = Math.min(places, cap);
  let d = Math.min(beds.double, Math.floor(places / 2));
  let rem = places - d * 2;
  let sg = Math.min(beds.single, rem);
  if (rem > sg && d < beds.double) { d++; }
  return { d, s: sg, over: g > cap, cap };
}
// Pezzi per una pulizia: dai letti preparati (indicati dall'addetta o calcolati dagli ospiti) + set bagno per ospite
export function piecesFor(c, apt, kit) {
  if (!kit) return null;
  const r = c.report || {};
  const beds = bedsOf(apt);
  const b = r.beds || bedsFor(c.guests, beds, kit.oddExtra);
  const towels = r.towels != null ? Number(r.towels) : Number(c.guests) || null;
  if (!b || towels == null) return null;
  const out = {};
  Object.entries(kit.comp || {}).forEach(([id, x]) => {
    const n = (x.d || 0) * b.d + (x.s || 0) * b.s + (x.g || 0) * towels + (x.c || 0);
    if (n) out[id] = n;
  });
  return out;
}
// Un "kit" = cambio completo dell'appartamento pieno (tutti i letti + bagno per tutti i posti letto)
export function fullKit(apt, kit) {
  const beds = bedsOf(apt);
  if (!kit || !beds) return null;
  const cap = beds.double * 2 + beds.single;
  const out = {};
  Object.entries(kit.comp || {}).forEach(([id, x]) => {
    const n = (x.d || 0) * beds.double + (x.s || 0) * beds.single + (x.g || 0) * cap + (x.c || 0);
    if (n) out[id] = n;
  });
  return Object.keys(out).length ? out : null;
}
const kitsIn = (stock, full) => Math.min(...Object.keys(full).map((id) => (stock[id] || 0) / full[id]));
// Situazione dei kit in casa: scorte pezzo per pezzo, kit equivalenti, previsione sulle prossime pulizie
export function kitStatus(s, apt) {
  const kit = kitOf(s, apt.clientId);
  const full = fullKit(apt, kit);
  const ev = (s.kitEvents || []).filter((k) => k.apartmentId === apt.id).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const inv = [...ev].reverse().find((k) => k.kind === "inventario");
  const request = [...ev].reverse().find((k) => k.kind === "richiesta" && k.status !== "fatta" && k.status !== "annullata") || null;
  if (!full) return { ready: false, missingBeds: !bedsOf(apt), missingKit: !kit, inventory: inv || null, request };
  const since = inv ? String(inv.at) : "";
  const stock = {};
  Object.keys(full).forEach((id) => { stock[id] = inv ? Number((inv.items || {})[id]) || 0 : 0; });
  ev.filter((k) => k.kind === "consegna" && String(k.at) > since).forEach((k) => Object.entries(k.items || {}).forEach(([id, n]) => { stock[id] = (stock[id] || 0) + (Number(n) || 0); }));
  let unknown = 0;
  s.cleanings.filter((c) => c.apartmentId === apt.id && c.status === "fatta" && String(c.endedAt || `${c.date}T23:59`) > since).forEach((c) => {
    const p = piecesFor(c, apt, kit);
    if (!p) { unknown++; return; }
    Object.entries(p).forEach(([id, n]) => { stock[id] = (stock[id] || 0) - n; });
  });
  const known = !!inv || ev.some((k) => k.kind === "consegna");
  // Previsione: quante prossime prenotazioni copre la scorta (ospiti non indicati = appartamento pieno, stima prudente)
  const run = { ...stock };
  const beds = bedsOf(apt);
  const cap = beds.double * 2 + beds.single;
  const forecast = [];
  let lowAt = null;
  s.cleanings.filter((c) => c.apartmentId === apt.id && !["fatta", "annullata", "da_confermare"].includes(c.status)).sort((a, b) => a.date.localeCompare(b.date)).forEach((c) => {
    const est = !c.guests;
    const p = piecesFor(est ? { ...c, guests: cap } : c, apt, kit) || {};
    Object.entries(p).forEach(([id, n]) => { run[id] = (run[id] || 0) - n; });
    const left = kitsIn(run, full);
    forecast.push({ cleaning: c, kitsLeft: left, estimate: est });
    if (!lowAt && known && left <= 1) lowAt = c;
  });
  if (!known && forecast.length) lowAt = forecast[0].cleaning; // mai contati: inventario alla prossima pulizia
  const covered = forecast.filter((f) => f.kitsLeft >= 0).length;
  return { ready: true, kit, full, stock, kits: known ? kitsIn(stock, full) : null, inventory: inv || null, unknown, forecast, covered, lowAt, request, known };
}
// Mancanti per arrivare al numero di kit stabilito (es. 4), pezzo per pezzo
export function missingFor(apt, kit, counted) {
  const full = fullKit(apt, kit);
  if (!full) return {};
  const out = {};
  Object.entries(full).forEach(([id, n]) => { const m = (kit.target || 4) * n - (Number(counted[id]) || 0); if (m > 0) out[id] = m; });
  return out;
}
// Prossimo check-out dopo oggi (la pulizia di oggi è quella in cui si fa l'inventario)
const nextCheckout = (s, aptId) => s.cleanings.filter((c) => c.apartmentId === aptId && !["fatta", "annullata", "da_confermare"].includes(c.status) && c.date > iso(0)).sort((a, b) => a.date.localeCompare(b.date))[0];
// Inventario pezzo per pezzo (addetta o host): calcola cosa manca e programma la consegna al prossimo check-out
export function saveInventory(aptId, items, byName) {
  update((s) => {
    const apt = s.apartments.find((a) => a.id === aptId);
    const kit = kitOf(s, apt?.clientId);
    const now = new Date().toISOString();
    let n = { ...s, kitEvents: [...(s.kitEvents || []), { id: nextId(), apartmentId: aptId, kind: "inventario", items, by: byName, at: now }] };
    // Una richiesta aperta vecchia viene sostituita da quella nuova
    n.kitEvents = n.kitEvents.map((k) => (k.apartmentId === aptId && k.kind === "richiesta" && !["fatta", "annullata"].includes(k.status) ? { ...k, status: "annullata" } : k));
    // Inventario fatto: tolgo la richiesta dalle pulizie
    n.cleanings = n.cleanings.map((c) => (c.apartmentId === aptId && (c.report || {}).invAsk && c.status !== "fatta" ? { ...c, report: { ...(c.report || {}), invAsk: false, invDone: true } } : c));
    const miss = missingFor(apt, kit, items);
    const pieces = Object.values(miss).reduce((t, x) => t + x, 0);
    if (pieces > 0) {
      const next = nextCheckout(n, aptId);
      const req = { id: nextId(), apartmentId: aptId, kind: "richiesta", items: miss, due: next ? next.date : null, status: "aperta", by: byName, at: new Date(Date.now() + 1).toISOString() };
      n.kitEvents = [...n.kitEvents, req];
      n = withNotify(n, "admin", "kit", `Consegna kit da preparare · ${apt?.name || ""}${next ? ` · entro il ${dmy(next.date)}` : ""} (${pieces} pezzi)`, `apt:${aptId}`);
    } else {
      n = withNotify(n, "admin", "kit", `Inventario fatto · ${apt?.name || ""}: kit completi, nessuna consegna`, `apt:${aptId}`);
    }
    return n;
  });
}
// La lavanderia segna la consegna: i pezzi entrano nella scorta
export function markKitDelivered(requestId) {
  update((s) => {
    const r = (s.kitEvents || []).find((k) => k.id === requestId);
    if (!r) return s;
    return { ...s, kitEvents: [...s.kitEvents.map((k) => (k.id === requestId ? { ...k, status: "fatta" } : k)), { id: nextId(), apartmentId: r.apartmentId, kind: "consegna", items: r.items, by: "Lavanderia", at: new Date().toISOString() }] };
  });
}
export function addKitDelivery(aptId, items) {
  update((s) => ({ ...s, kitEvents: [...(s.kitEvents || []), { id: nextId(), apartmentId: aptId, kind: "consegna", items, by: "Lavanderia", at: new Date().toISOString() }] }));
}
// Controllo automatico (gira quando si apre l'app): alla pulizia dopo la quale resterebbe 1 kit o meno
// si chiede all'addetta l'inventario pezzo per pezzo e si avvisa la lavanderia.
export function runKitPlanner() {
  if (!state.loaded) return;
  const todo = [];
  state.apartments.forEach((apt) => {
    if (!state.services[apt.clientId]?.pulizie || apt.pulizieOff) return;
    const st = kitStatus(state, apt);
    if (!st.ready || !st.lowAt || st.request) return;
    const c = st.lowAt;
    if ((c.report || {}).invAsk || (c.report || {}).invDone) return;
    todo.push({ apt, c, kits: st.forecast.find((f) => f.cleaning.id === c.id)?.kitsLeft });
  });
  if (!todo.length) return;
  update((s) => {
    let n = s;
    todo.forEach(({ apt, c }) => {
      n = { ...n, cleanings: n.cleanings.map((x) => (x.id === c.id ? { ...x, report: { ...(x.report || {}), invAsk: true } } : x)) };
      if (c.cleanerId) n = withNotify(n, `cleaner:${c.cleanerId}`, "turno", `${apt.name} ${dmy(c.date)}: stanno finendo i kit, alla pulizia fai l'inventario pezzo per pezzo`, `cleaning:${c.id}`);
      n = withNotify(n, "admin", "kit", `Kit quasi finiti · ${apt.name}: inventario richiesto alla pulizia del ${dmy(c.date)}`, `apt:${apt.id}`);
    });
    return n;
  });
}

// Fine pulizia: l'addetta indica letti preparati e set bagno, l'eventuale lavoro straordinario (tempo extra motivato) e i danni.
// La lavanderia e l'host ricevono un avviso breve solo se ci sono straordinari o segnalazioni.
export function completeCleaning(cleaningId, { beds = null, towels = null, extraMin = 0, extraNote = "", damages = "", by = null } = {}) {
  update((s) => {
    const c0 = s.cleanings.find((c) => c.id === cleaningId);
    if (!c0) return s;
    const apt = s.apartments.find((a) => a.id === c0.apartmentId);
    const report = { ...(c0.report || {}), beds, towels, extraMin: Number(extraMin) || 0, extraNote: extraNote.trim(), damages: damages.trim(), by: by || c0.cleanerId };
    let n = { ...s, cleanings: s.cleanings.map((c) => (c.id === cleaningId ? { ...c, status: "fatta", endedAt: new Date().toISOString(), report } : c)) };
    const bits = [report.extraMin ? `straordinario di ${hm(report.extraMin)}` : "", report.damages ? "danni segnalati" : ""].filter(Boolean);
    if (bits.length) {
      const txt = `${apt?.name || ""} ${dmy(c0.date)}: ${bits.join(" e ")}`;
      n = withNotify(n, "admin", "fatta", txt, `cleaning:${cleaningId}`);
      n = withNotify(n, `client:${apt?.clientId}`, "segnalazione", txt, `cleaning:${cleaningId}`);
    }
    return n;
  });
}
// ---------- Ore e buste paga ----------
// Ogni pulizia vale le ore a forfait dell'appartamento (anche per chi aiuta) + il tempo extra segnalato da chi lo ha fatto.
// Le pulizie vecchie senza forfait usano la durata registrata con "Inizia pulizia".
export function hoursFor(s, cleanerId, month) {
  const rows = [];
  s.cleanings.forEach((c) => {
    if (c.status !== "fatta" || !c.date.startsWith(month)) return;
    const role = c.cleanerId === cleanerId ? "principale" : (c.helpers || []).some((h) => h.cleanerId === cleanerId) ? "aiuto" : null;
    if (!role) return;
    const apt = s.apartments.find((a) => a.id === c.apartmentId);
    const flat = flatMin(apt);
    const r = c.report || {};
    const extra = r.by === cleanerId || (!r.by && role === "principale") ? Number(r.extraMin) || 0 : 0;
    const base = flat != null ? flat : c.durationMin || 0;
    rows.push({ id: c.id, date: c.date, label: apt?.name || "", role, minutes: base + extra, base, extra, extraNote: extra ? r.extraNote : "", noFlat: flat == null, kind: "pulizia" });
  });
  s.hourAdjustments.filter((h) => h.cleanerId === cleanerId && h.date.startsWith(month)).forEach((h) => rows.push({ id: h.id, date: h.date, label: h.note || "Ore extra", minutes: h.minutes, kind: "extra" }));
  rows.sort((a, b) => b.date.localeCompare(a.date));
  const cleanRows = rows.filter((r) => r.kind === "pulizia");
  const baseMin = cleanRows.reduce((t, r) => t + r.base, 0);
  const strao = cleanRows.reduce((t, r) => t + r.extra, 0) + rows.filter((r) => r.kind === "extra").reduce((t, r) => t + r.minutes, 0);
  return { rows, cleaningMin: baseMin, extraMin: strao, totalMin: baseMin + strao, count: cleanRows.length };
}
export function addHourAdjustment(cleanerId, date, minutes, note) {
  update((s) => ({ ...s, hourAdjustments: [...s.hourAdjustments, { id: nextId("h"), cleanerId, date, minutes, note }] }));
}
export function removeHourAdjustment(id) {
  update((s) => ({ ...s, hourAdjustments: s.hourAdjustments.filter((h) => h.id !== id) }));
}
export async function addPayslip(cleanerId, month, file) {
  if (file.size > 3 * 1024 * 1024) return { ok: false, error: "Il file supera i 3 MB: carica un PDF più leggero." };
  const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const base64 = String(dataUrl).split(",")[1] || "";
  const row = { id: nextId(), cleanerId, month, fileName: file.name, mime: file.type || "application/pdf" };
  if (!state.demo) {
    const err = await db.insertPayslip({ ...row, fileData: base64 });
    if (err) return { ok: false, error: "Caricamento non riuscito: " + (err.message || "") };
  }
  update((s) => {
    const others = s.payslips.filter((p) => !(p.cleanerId === cleanerId && p.month === month));
    const n = { ...s, payslips: [...others, { ...row, url: state.demo ? URL.createObjectURL(file) : null }] };
    const [y, m] = month.split("-");
    const mesi = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
    return withNotify(n, `cleaner:${cleanerId}`, "paga", `È disponibile la tua busta paga di ${mesi[Number(m) - 1]} ${y}`);
  });
  return { ok: true };
}
// Apre la busta paga (scaricata dal database solo quando serve)
export async function openPayslip(p) {
  const win = window.open("", "_blank");
  if (p.url) { if (win) win.location = p.url; return; }
  const res = await db.payslipFile(p.id);
  if (!res.ok) { if (win) win.close(); reportSaveError(res.error); return; }
  const bytes = Uint8Array.from(atob(res.data), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: res.mime }));
  if (win) win.location = url; else window.location.href = url;
}
// Foto caricate dall'addetta durante il turno (nell'app vera: salvate nello spazio file del database)
export function setTipLinks(cleanerId, tipLinks) {
  update((s) => ({ ...s, cleaners: s.cleaners.map((c) => (c.id === cleanerId ? { ...c, tipLinks } : c)) }));
}

// ---------- Ospite ----------
export function addRequest(apartmentId, type, text) {
  if (state.guest) {
    db.callApi("/api/guida", { action: "richiesta", apt: apartmentId, type, text });
    return;
  }
  update((s) => ({ ...s, requests: [{ id: nextId("r"), apartmentId, type, text, createdAt: new Date().toISOString(), status: "nuova" }, ...s.requests] }));
}

// ---------- Calcoli ----------
export function cleanerStats(s, cleanerId) {
  const rated = s.reviews.filter((r) => r.cleanerId === cleanerId);
  const avg = rated.length ? rated.reduce((t, c) => t + c.rating, 0) / rated.length : 0;
  const fives = rated.filter((c) => c.rating === 5).length;
  return { count: rated.length, avg, fives, rated };
}
export function lastCleanerFor(s, apartmentId) {
  const done = s.cleanings.filter((c) => c.apartmentId === apartmentId && c.status === "fatta" && c.cleanerId).sort((a, b) => b.date.localeCompare(a.date));
  return done[0] ? s.cleaners.find((c) => c.id === done[0].cleanerId) : null;
}
export const todayISO = () => iso(0);

// Video già caricati da un cliente in tutte le sue guide (escluso l'elemento che sta modificando)
export function videosUsed(s, aptId, excludeSectionId) {
  return ((s.guides[aptId]?.sections) || []).filter((x) => x.videoFile && x.id !== excludeSectionId).length;
}
// Limiti dei video per la guida di un appartamento (impostati dalla lavanderia; altrimenti 2 video da 50 MB)
export function videoLimitsOf(s, apt) {
  const i = apt?.info || {};
  return { max: i.videoMax ?? s.settings.videoMaxPerClient ?? 2, maxMb: i.videoMaxMb ?? s.settings.videoMaxMb ?? 50 };
}

// Account addetta: nell'app vera lo dice il database (pz_whoami); nell'anteprima si usa l'email
export function cleanerForUser(user) {
  if (!user) return null;
  if (!state.demo) return state.me && state.me.role === "addetta" ? state.cleaners.find((c) => c.id === state.me.cleanerId) || { id: state.me.cleanerId } : null;
  return state.cleaners.find((c) => c.userId === user.id || (user.email && c.email === user.email)) || null;
}
export const claimCleaner = () => db.claimCleaner();
