// Lettura dei calendari iCal (Airbnb, Booking, Vrbo, channel manager).
// Restituisce le date di check-out (DTEND) delle prenotazioni.

// Riunisce le righe spezzate (RFC 5545: una riga che inizia con spazio continua la precedente)
function unfold(text) {
  return text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
}
// "20261205" | "20261205T100000Z" | "20261205T100000" → "2026-12-05" (data locale italiana se con orario UTC)
function toDate(value) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/.exec(value || "");
  if (!m) return null;
  if (m[4] && m[7]) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
    return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
  }
  return `${m[1]}-${m[2]}-${m[3]}`;
}

// Eventi che sono solo date bloccate dall'host, non prenotazioni
const BLOCKED = /not available|non disponibile|blocked|bloccat/i;

function addDays(iso, n) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// Numero ospiti dalla descrizione (Smoobu e altri channel manager): "Adults: 2", "Children: 1", "Ospiti: 3"...
const num = (re, t) => { const m = re.exec(t); return m ? +m[1] : null; };
export function guestsOf(e) {
  const t = `${e.description || ""}\n${e.summary || ""}`;
  const total = num(/(?:^|\n|\s)(?:guests?|ospiti|persons?|persone|personen|g(?:ä|ae)ste|pax|number of guests|n\.? ?ospiti)\s*[:=]\s*(\d{1,2})\b/i, t);
  const adults = num(/(?:adults?|adulti|erwachsene)\s*[:=]\s*(\d{1,2})\b/i, t);
  const kids = num(/(?:children|child|kids|bambini|kinder)\s*[:=]\s*(\d{1,2})\b/i, t);
  if (total != null && total > 0) return total;
  if (adults != null || kids != null) return (adults || 0) + (kids || 0) || null;
  return null;
}
// Numero di eventi presenti nel file, anche quelli senza date leggibili
export const rawEventCount = (text) => (text.match(/BEGIN:VEVENT/g) || []).length;

export function parseIcs(text) {
  const events = [];
  let cur = null;
  for (const line of unfold(text).split("\n")) {
    if (line.startsWith("BEGIN:VEVENT")) cur = {};
    else if (line.startsWith("END:VEVENT")) {
      if (cur && !cur.end && cur.start) cur.end = addDays(cur.start, cur.days || 1);
      if (cur && cur.end) { cur.guests = guestsOf(cur); events.push(cur); }
      cur = null;
    } else if (cur) {
      const i = line.indexOf(":");
      if (i < 0) continue;
      const key = line.slice(0, i).split(";")[0].toUpperCase();
      const val = line.slice(i + 1).trim();
      if (key === "DTSTART") cur.start = toDate(val);
      else if (key === "DTEND") cur.end = toDate(val);
      else if (key === "SUMMARY") cur.summary = val;
      else if (key === "DESCRIPTION") cur.description = val.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";");
      else if (key === "DURATION") { const d = /P(\d+)D/.exec(val); if (d) cur.days = +d[1]; }
      else if (key === "STATUS") cur.status = val;
    }
  }
  return events;
}

// Date di check-out delle prenotazioni tra oggi e i prossimi "days" giorni.
// Airbnb esporta le date bloccate come "Airbnb (Not available)": quelle si saltano.
// Booking esporta tutto come "CLOSED - Not available": lì non si possono distinguere, quindi si tengono.
// Come checkoutDates ma con il numero ospiti per ogni data di check-out
export function checkoutGuests(text, url = "", days = 120) {
  const ok = new Set(checkoutDates(text, url, days));
  const out = {};
  parseIcs(text).forEach((e) => { if (ok.has(e.end) && e.guests && (e.status || "").toUpperCase() !== "CANCELLED") out[e.end] = e.guests; });
  return out;
}
// Data bloccata (manutenzione, uso personale…) e non prenotazione: il channel manager lo scrive nella descrizione
// (Smoobu: "Portal: Blocked") o nel titolo ("Blocked", "Bloccato", "Closed"). Non vale per i link diretti di Airbnb/Booking.
export function isBlock(e) {
  const d = String(e.description || "");
  const t = String(e.summary || "").trim();
  if (/(^|\n)\s*(portal|portale|channel|canale|source|fonte)\s*:\s*(blocked|bloccat\w*|blocco|closed|chiuso)\s*($|\n)/i.test(d)) return true;
  return /^(blocked|bloccat\w*|blocco|closed|chiuso|manutenzione|maintenance|owner block|uso proprietario)$/i.test(t);
}
// Per ogni data di check-out: true se ci sono solo date bloccate, false se c'è almeno una prenotazione
export function checkoutKinds(text, url = "", days = 120) {
  const ok = new Set(checkoutDates(text, url, days));
  const isPortal = /airbnb|booking\.com/i.test(url);
  const out = {};
  parseIcs(text).forEach((e) => {
    if (!ok.has(e.end) || (e.status || "").toUpperCase() === "CANCELLED") return;
    const block = !isPortal && isBlock(e);
    out[e.end] = out[e.end] === false ? false : block;
  });
  return out;
}
// Tutti i soggiorni del calendario (non cancellati): arrivo, partenza, notti, ospiti, se è una data bloccata
export function stays(text, url = "") {
  const isAirbnb = /airbnb/i.test(url);
  const isPortal = /airbnb|booking\.com/i.test(url);
  return parseIcs(text)
    .filter((e) => e.start && e.end && (e.status || "").toUpperCase() !== "CANCELLED")
    .map((e) => {
      const nights = Math.max(0, Math.round((Date.parse(`${e.end}T12:00:00Z`) - Date.parse(`${e.start}T12:00:00Z`)) / 864e5));
      const block = (!isPortal && isBlock(e)) || (isAirbnb && BLOCKED.test(e.summary || ""));
      return { start: e.start, end: e.end, nights, guests: block ? null : e.guests || null, block };
    });
}
// Prossimo arrivo dopo una pulizia (data di check-out): la prenotazione che inizia quel giorno o dopo
export function nextStay(list, date) {
  const after = list.filter((x) => x.start >= date).sort((a, b) => (a.start === b.start ? Number(a.block) - Number(b.block) : a.start < b.start ? -1 : 1));
  const n = after[0];
  return n ? { arrival: n.start, nights: n.nights, guests: n.guests, blocked: n.block } : { arrival: null, nights: null, guests: null, blocked: false };
}
export function checkoutDates(text, url = "", days = 120) {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
  const limit = new Date(Date.now() + days * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
  const isAirbnb = /airbnb/i.test(url);
  return [...new Set(
    parseIcs(text)
      .filter((e) => (e.status || "").toUpperCase() !== "CANCELLED")
      .filter((e) => !(isAirbnb && BLOCKED.test(e.summary || "")))
      .map((e) => e.end)
      .filter((d) => d && d >= today && d <= limit)
  )].sort();
}
