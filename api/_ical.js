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
// Numero di eventi presenti nel file, anche quelli senza date leggibili
export const rawEventCount = (text) => (text.match(/BEGIN:VEVENT/g) || []).length;

export function parseIcs(text) {
  const events = [];
  let cur = null;
  for (const line of unfold(text).split("\n")) {
    if (line.startsWith("BEGIN:VEVENT")) cur = {};
    else if (line.startsWith("END:VEVENT")) {
      if (cur && !cur.end && cur.start) cur.end = addDays(cur.start, cur.days || 1);
      if (cur && cur.end) events.push(cur);
      cur = null;
    } else if (cur) {
      const i = line.indexOf(":");
      if (i < 0) continue;
      const key = line.slice(0, i).split(";")[0].toUpperCase();
      const val = line.slice(i + 1).trim();
      if (key === "DTSTART") cur.start = toDate(val);
      else if (key === "DTEND") cur.end = toDate(val);
      else if (key === "SUMMARY") cur.summary = val;
      else if (key === "DURATION") { const d = /P(\d+)D/.exec(val); if (d) cur.days = +d[1]; }
      else if (key === "STATUS") cur.status = val;
    }
  }
  return events;
}

// Date di check-out delle prenotazioni tra oggi e i prossimi "days" giorni.
// Airbnb esporta le date bloccate come "Airbnb (Not available)": quelle si saltano.
// Booking esporta tutto come "CLOSED - Not available": lì non si possono distinguere, quindi si tengono.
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
