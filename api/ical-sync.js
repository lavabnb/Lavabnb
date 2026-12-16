// Legge i calendari iCal degli appartamenti e crea le pulizie per ogni check-out.
// - Tutti gli appartamenti: GET/POST /api/ical-sync?key=<CRON_SECRET>  (servizio esterno ogni 30 minuti, o cron di Vercel)
// - Un solo appartamento:   POST /api/ical-sync {apartmentId}           (pulsante "Aggiorna ora" nell'app)
// Se un appartamento ha un channel manager collegato, si usa solo quello.
// Se una prenotazione sparisce dai calendari, la pulizia futura viene annullata e l'addetta avvisata.
import { q, uuid } from "./_db.js";
import { checkoutDates, checkoutKinds, isBlock, nextStay, parseIcs, rawEventCount, stays } from "./_ical.js";

const isCM = (l) => String(l.platform || "").startsWith("Channel manager");
const short = (d) => d.split("-").reverse().slice(0, 2).join("/");

async function fetchIcs(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, cache: "no-store", headers: { "User-Agent": "Mozilla/5.0 (compatible; LavaBNB-Calendar/1.0)", Accept: "text/calendar, text/plain, */*", "Cache-Control": "no-cache", Pragma: "no-cache" } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

// Quando il portale ha generato il file (Smoobu: X-SMOOBU-GENERATED-AT, altri: DTSTAMP più recente)
function generatedAt(text) {
  const m = /^X-[A-Z-]*GENERATED-AT:(\d{8}T\d{6}Z?)/m.exec(text) || /^LAST-MODIFIED:(\d{8}T\d{6}Z?)/m.exec(text);
  if (!m) return null;
  const v = m[1];
  const d = new Date(Date.UTC(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8), +v.slice(9, 11), +v.slice(11, 13), +v.slice(13, 15)));
  return d.toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
const AUTO = " · annullata dal calendario";

const dm = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
function stayText(n) {
  if (!n.arrival) return "nessuna prenotazione dopo";
  if (n.blocked) return `arrivo ${dm(n.arrival)}: data bloccata`;
  return `arrivo ${dm(n.arrival)}, ${n.guests ? `${n.guests} ospiti` : "ospiti non indicati"} per ${n.nights} nott${n.nights === 1 ? "e" : "i"}`;
}
// Colonna "next" (prossimo arrivo) e "guests" (ospiti da preparare): se l'SQL non è aggiornato si salta
async function updateNextStays(apt, list) {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
  const rows = await q(
    `select id, date::text as date, cleaner_id, helpers, next from pz_cleanings
      where apartment_id = $1 and date >= $2 and status not in ('annullata', 'fatta')`,
    [apt.id, today]
  ).catch(() => null);
  if (!rows) return;
  for (const c of rows) {
    const d = String(c.date).slice(0, 10);
    const n = { ...nextStay(list, d), set: true };
    const old = c.next || {};
    const same = old.set && old.arrival === n.arrival && old.guests === n.guests && old.nights === n.nights && !!old.blocked === !!n.blocked;
    if (same) continue;
    await q(`update pz_cleanings set next = $2, guests = $3 where id = $1`, [c.id, JSON.stringify(n), n.guests]).catch(() => {});
    // Primo calcolo: nessun avviso. Poi si avvisa se arriva una prenotazione prima del previsto o cambiano gli ospiti
    if (!old.set || !n.arrival || n.blocked) continue;
    const earlier = !old.arrival || old.blocked || n.arrival < old.arrival;
    const changedGuests = old.arrival === n.arrival && old.guests !== n.guests;
    if (!earlier && !changedGuests) continue;
    const txt = `${apt.name} pulizia ${dm(d)}: ${earlier ? "nuova prenotazione prima del previsto" : "cambiano gli ospiti"} · ${stayText(n)}`;
    const ref = `cleaning:${c.id}`;
    await notify(`client:${apt.client_id}`, "prenotazione", txt, ref);
    await notify("admin", "prenotazione", txt, ref);
    const who = [c.cleaner_id, ...((c.helpers || []).map((h) => h.cleanerId))].filter(Boolean);
    for (const id of new Set(who)) await notify(`cleaner:${id}`, "turno", txt, ref);
  }
}

async function notify(recipient, kind, text, ref = "") {
  // "ref" (per il pulsante Vai) esiste solo dopo l'aggiornamento SQL: senza, si salva l'avviso semplice
  if (ref) {
    const ok = await q(`insert into pz_notifications (id, recipient, kind, text, ref) values ($1, $2, $3, $4, $5)`, [uuid(), recipient, kind, text, ref]).then(() => true, () => false);
    if (ok) return;
  }
  await q(`insert into pz_notifications (id, recipient, kind, text) values ($1, $2, $3, $4)`, [uuid(), recipient, kind, text]);
}

// Stessa regola dell'app: addetta preferita se libera a quell'ora, altrimenti l'addetta libera con meno pulizie quel giorno
// Chi gestisce le pulizie del cliente: "host" (sue addette) o "lavanderia" (se la colonna non c'è ancora: lavanderia)
async function modeOf(clientId) {
  const r = await q(`select mode from pz_services where client_id = $1`, [String(clientId)]).catch(() => []);
  return r[0]?.mode === "host" ? "host" : "lavanderia";
}
async function pickCleaner(settings, apt, date, time) {
  const mode = await modeOf(apt.client_id);
  const day = await q(`select cleaner_id, time, helpers from pz_cleanings where date = $1 and status <> 'annullata'`, [date]);
  const busy = (id) => day.some((c) => c.time === time && (c.cleaner_id === id || (c.helpers || []).some((h) => h.cleanerId === id)));
  // Solo le addette giuste: quelle dell'host se le gestisce lui, altrimenti quelle della lavanderia
  const all = await q(`select id, owner_client_id from pz_cleaners where archived_at is null`)
    .catch(() => q(`select id, owner_client_id from pz_cleaners`))
    .catch(() => q(`select id from pz_cleaners`));
  const cleaners = all.filter((c) => (mode === "host" ? String(c.owner_client_id || "") === String(apt.client_id) : !c.owner_client_id));
  // una sola addetta: sempre a lei (se libera a quell'ora)
  if (cleaners.length === 1) return busy(cleaners[0].id) ? { cleanerId: null, assignedBy: null } : { cleanerId: cleaners[0].id, assignedBy: "unica" };
  // "auto" = preferita, poi la più libera · "preferita" = solo la preferita · "manuale" = scelgo io
  const how = mode === "host" ? "auto" : settings.assignMode || (settings.autoAssign === false ? "manuale" : "auto");
  if (how === "manuale") return { cleanerId: null, assignedBy: null };
  const pref = apt.preferred_cleaner_id && cleaners.some((c) => c.id === apt.preferred_cleaner_id) ? apt.preferred_cleaner_id : null;
  if (pref && !busy(pref)) return { cleanerId: pref, assignedBy: "preferita" };
  if (how === "preferita") return { cleanerId: null, assignedBy: null };
  const load = (id) => day.filter((c) => c.cleaner_id === id).length;
  const free = cleaners.filter((c) => !busy(c.id)).sort((a, b) => load(a.id) - load(b.id));
  return free[0] ? { cleanerId: free[0].id, assignedBy: "auto" } : { cleanerId: null, assignedBy: null };
}

async function syncApartment(apt, settings) {
  const links = apt.ical_links || [];
  const active = links.some(isCM) ? links.filter(isCM) : links;
  if (!active.length) return { created: 0, cancelled: 0, errors: [], details: [] };
  const dates = new Set();
  const sources = {};
  const allStays = []; // soggiorni di tutti i calendari attivi, per sapere chi arriva dopo ogni pulizia
  const blocked = {}; // data → true se in quella data finisce solo un blocco (non una prenotazione)
  const errors = [];
  const details = [];
  for (const l of active) {
    try {
      const text = await fetchIcs(l.url);
      if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error("il link non restituisce un calendario iCal (controlla di aver copiato il link di esportazione)");
      // Sicurezza: un calendario senza nessun evento potrebbe essere un errore del portale; non si annulla nulla
      if (!/BEGIN:VEVENT/.test(text)) errors.push(`${l.platform}: calendario vuoto`);
      const src = String(l.platform || "iCal").replace("Channel manager (", "").replace(")", "");
      const found = checkoutDates(text, l.url);
      found.forEach((d) => { dates.add(d); sources[d] = sources[d] || src; });
      allStays.push(...stays(text, l.url));
      Object.entries(checkoutKinds(text, l.url)).forEach(([d, b]) => { blocked[d] = blocked[d] === false ? false : b; });
      // Per la diagnosi: le prenotazioni future presenti nel calendario (solo date, niente nomi)
      const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
      const upcoming = parseIcs(text).filter((e) => e.end >= today).sort((a, b) => (a.start < b.start ? -1 : 1)).slice(0, 15)
        .map((e) => ({ start: e.start, end: e.end, blocked: isBlock(e) || /not available|non disponibile/i.test(e.summary || ""), guests: e.guests || null, cancelled: (e.status || "").toUpperCase() === "CANCELLED" }));
      details.push({ platform: l.platform, ok: true, events: rawEventCount(text), readable: parseIcs(text).length, checkouts: found, upcoming, generatedAt: generatedAt(text), host: (() => { try { return new URL(l.url).host; } catch { return ""; } })() });
    } catch (e) {
      errors.push(`${l.platform}: ${e.message}`);
      details.push({ platform: l.platform, ok: false, error: e.name === "AbortError" ? "il calendario non risponde" : e.message });
    }
  }
  const ignored = links.filter((l) => !active.includes(l)).map((l) => l.platform);
  let created = 0;
  for (const date of [...dates].sort()) {
    const exists = await q(`select id, status, cleaner_id, source, time from pz_cleanings where apartment_id = $1 and date = $2`, [apt.id, date]);
    if (exists.length) {
      // Pulizia annullata in passato (es. link vecchio o sbagliato) ma la prenotazione c'è: si riattiva
      const old = exists[0];
      // Era una data bloccata da confermare e ora è una prenotazione vera: si assegna come le altre
      if (old.status === "da_confermare" && !blocked[date]) {
        const { cleanerId, assignedBy } = await pickCleaner(settings, apt, date, old.time || apt.cleaning_from || "10:00");
        await q(`update pz_cleanings set status = $2, cleaner_id = $3, assigned_by = $4, source = $5 where id = $1`, [old.id, cleanerId ? "assegnata" : "da_assegnare", cleanerId, assignedBy, sources[date]]);
        created++;
        if (cleanerId) await notify(`cleaner:${cleanerId}`, "turno", `Nuova pulizia assegnata: ${apt.name}, ${short(date)}`, `cleaning:${old.id}`);
        continue;
      }
      if (old.status === "annullata" && String(old.source || "").endsWith(AUTO)) {
        await q(`update pz_cleanings set status = $2, source = $3 where id = $1`, [old.id, old.cleaner_id ? "assegnata" : "da_assegnare", sources[date]]);
        created++;
        if (old.cleaner_id) await notify(`cleaner:${old.cleaner_id}`, "turno", `Pulizia di nuovo in programma: ${apt.name}, ${short(date)}`, `cleaning:${old.id}`);
        else await notify("admin", "assegnare", `Pulizia da assegnare: ${apt.name}, ${short(date)}`, `cleaning:${old.id}`);
      }
      continue;
    }
    const time = apt.cleaning_from || "10:00";
    // Data bloccata: non si assegna, la lavanderia o l'host confermano se la pulizia serve
    if (blocked[date]) {
      const ins = await q(
        `insert into pz_cleanings (id, apartment_id, date, time, source, status)
         values ($1, $2, $3, $4, $5, 'da_confermare') on conflict (apartment_id, date) do nothing returning id`,
        [uuid(), apt.id, date, time, `${sources[date]} · data bloccata`]
      );
      if (!ins.length) continue;
      created++;
      const txt = `${apt.name} ${short(date)}: data bloccata, la pulizia va fatta?`;
      await notify("admin", "conferma", txt, `cleaning:${ins[0].id}`);
      await notify(`client:${apt.client_id}`, "conferma", txt, `cleaning:${ins[0].id}`);
      continue;
    }
    const { cleanerId, assignedBy } = await pickCleaner(settings, apt, date, time);
    const ins = await q(
      `insert into pz_cleanings (id, apartment_id, date, time, source, cleaner_id, assigned_by, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (apartment_id, date) do nothing returning id`,
      [uuid(), apt.id, date, time, sources[date], cleanerId, assignedBy, cleanerId ? "assegnata" : "da_assegnare"]
    );
    if (!ins.length) continue;
    created++;
    if (cleanerId) await notify(`cleaner:${cleanerId}`, "turno", `Nuova pulizia assegnata: ${apt.name}, ${short(date)}`, `cleaning:${ins[0].id}`);
    else await notify("admin", "assegnare", `Pulizia da assegnare: ${apt.name}, ${short(date)}`, `cleaning:${ins[0].id}`);
  }
  // Chi arriva dopo ogni pulizia: ospiti da preparare, data di arrivo e notti. Se cambia (prenotazione arrivata
  // prima del previsto o ospiti diversi) si avvisano host, addette e lavanderia.
  if (!errors.length) await updateNextStays(apt, allStays);
  // Prenotazioni sparite (cancellate): solo se tutti i calendari sono stati letti senza errori
  let cancelled = 0;
  const cancelSkipped = errors.length ? "un calendario non è stato letto bene, quindi per sicurezza non è stata annullata nessuna pulizia" : "";
  if (!errors.length) {
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
    const future = await q(
      `select id, date::text as date, cleaner_id from pz_cleanings
        where apartment_id = $1 and date >= $2 and source <> 'Manuale' and status in ('assegnata', 'da_assegnare', 'da_confermare') and started_at is null`,
      [apt.id, today]
    );
    for (const c of future) {
      const d = String(c.date).slice(0, 10);
      if (dates.has(d)) continue;
      await q(`update pz_cleanings set status = 'annullata', source = left(source, 60) || $2 where id = $1`, [c.id, AUTO]);
      cancelled++;
      if (c.cleaner_id) await notify(`cleaner:${c.cleaner_id}`, "turno", `Pulizia annullata (prenotazione cancellata): ${apt.name}, ${short(d)}`);
    }
  }
  return { created, cancelled, errors, details, ignored, cancelSkipped };
}

// Lavori automatici fatti a ogni giro dell'aggiornamento (ogni 30 minuti)
const eur = (n) => Number(n).toLocaleString("it-IT", { style: "currency", currency: "EUR" });
async function dailyJobs() {
  // 1) Promemoria pagamento: 10 giorni prima della scadenza, una volta sola per fattura
  const co = ((await q(`select data from pz_company where id = 1`).catch(() => []))[0] || {}).data || {};
  if (co.promemoria !== false) {
    const days = Number(co.giorniPagamento) || 30;
    const rows = await q(
      `select id, numero, client_id, totale, coalesce(scadenza, data + $1::int)::text as scad from pz_invoices
        where deleted_at is null and paid_at is null and reminded_at is null and coalesce(scadenza, data + $1::int) <= current_date + 10`,
      [days]
    ).catch(() => []);
    for (const r of rows) {
      const d = r.scad.split("-").reverse().join("/");
      const msg = `Promemoria: la fattura n. ${r.numero} di ${eur(r.totale)} scade il ${d}.${co.iban ? ` Puoi pagarla con bonifico a IBAN ${co.iban}.` : ""} Se l'hai già pagata, ignora questo messaggio. Grazie!`;
      await q(`insert into notifications (client_id, message, audience) values ($1, $2, 'client')`, [r.client_id, msg]).catch(() => {});
      await notify("admin", "sollecito", `Promemoria inviato a ${r.numero}: scade il ${d} (${eur(r.totale)})`, `invoice:${r.id}`).catch(() => {});
      await q(`update pz_invoices set reminded_at = now() where id = $1`, [r.id]);
    }
  }
  // 2) Cestino: quello che è stato eliminato da più di 7 giorni si cancella per sempre
  await q(`delete from pz_invoices where deleted_at < now() - interval '7 days'`).catch(() => {});
  await q(`delete from pz_cleaners where archived_at < now() - interval '7 days'`).catch(() => {});
  await q(`delete from client_addresses where deleted_at < now() - interval '7 days'`).catch(() => {});
  await q(`delete from returns where order_id in (select id from orders where deleted_at < now() - interval '7 days') or applied_order_id in (select id from orders where deleted_at < now() - interval '7 days')`).catch(() => {});
  await q(`delete from orders where deleted_at < now() - interval '7 days'`).catch(() => {});
  await q(`delete from clients where deleted_at < now() - interval '7 days'`).catch(() => {});
}

export default async function handler(req, res) {
  try {
    const key = req.query.key || (req.headers.authorization || "").replace(/^Bearer /, "");
    const all = !!process.env.CRON_SECRET && key === process.env.CRON_SECRET;
    const apartmentId = (req.body && req.body.apartmentId) || null;
    if (!all && !apartmentId) return res.status(401).json({ error: "Chiave mancante o non valida" });

    const settings = ((await q(`select data from pz_settings where id = 1`))[0] || {}).data || {};
    // Se il database non ha ancora la colonna pulizie_off (file SQL non rieseguito) si usano tutti gli appartamenti
    const apts = await (all
      ? q(`select a.* from pz_apartments a join pz_services s on s.client_id = a.client_id where s.pulizie and not a.pulizie_off`)
          .catch(() => q(`select a.* from pz_apartments a join pz_services s on s.client_id = a.client_id where s.pulizie`))
      : q(`select * from pz_apartments where id = $1 and not pulizie_off`, [apartmentId])
          .catch(() => q(`select * from pz_apartments where id = $1`, [apartmentId])));
    // Clienti nel cestino: i loro calendari non si leggono
    const gone = new Set((await q(`select id::text as id from clients where deleted_at is not null`).catch(() => [])).map((r) => r.id));
    for (let i = apts.length - 1; i >= 0; i--) if (gone.has(String(apts[i].client_id))) apts.splice(i, 1);
    let created = 0, cancelled = 0, details = [], ignored = [], cancelSkipped = "";
    const errors = [];
    for (const apt of apts) {
      const r = await syncApartment(apt, settings);
      // Esito dell'ultima lettura, per il CRM (colonna "sync": se non c'è ancora si salta)
      const prev = apt.sync || {};
      const ok = !r.errors.length;
      // Calendario fermo: dopo 3 letture fallite di fila (circa 1 ora e mezza) avviso a te e all'host, una volta sola
      const fails = ok ? 0 : (Number(prev.fails) || 0) + 1;
      let alerted = ok ? false : !!prev.alerted;
      if (all && fails >= 3 && !alerted) {
        const txt = `Calendario fermo: ${apt.name} non si aggiorna da ${prev.lastOk ? new Date(prev.lastOk).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }) : "un po'"}. Le nuove prenotazioni potrebbero non arrivare. Errore: ${r.errors[0] || "sconosciuto"}`;
        await notify("admin", "calendario", txt, `apt:${apt.id}`).catch(() => {});
        await notify(`client:${apt.client_id}`, "calendario", `${apt.name}: il calendario delle prenotazioni non risponde. Controlla il link nelle impostazioni dell'appartamento o rigeneralo dal portale.`, `apt:${apt.id}`).catch(() => {});
        alerted = true;
      }
      if (ok && prev.alerted) await notify("admin", "calendario", `Calendario di nuovo a posto: ${apt.name}`, `apt:${apt.id}`).catch(() => {});
      const syncInfo = { at: new Date().toISOString(), ok, error: r.errors.join(" · ").slice(0, 300), created: r.created, links: (apt.ical_links || []).length, fails, alerted, lastOk: ok ? new Date().toISOString() : prev.lastOk || null };
      await q(`update pz_apartments set sync = $2 where id = $1`, [apt.id, JSON.stringify(syncInfo)]).catch(() => {});
      created += r.created;
      cancelled += r.cancelled;
      r.errors.forEach((e) => errors.push(`${apt.name} · ${e}`));
      if (!all) { details = r.details; ignored = r.ignored || []; cancelSkipped = r.cancelSkipped || ""; }
    }
    if (all) await dailyJobs().catch((e) => errors.push(`Promemoria/cestino: ${e.message || e}`));
    if (!all && !apts.length) return res.status(404).json({ error: "Appartamento non trovato: salva l'appartamento e riprova" });
    return res.status(200).json({ ok: true, apartments: apts.length, created, cancelled, errors, details, ignored, cancelSkipped });
  } catch (e) {
    console.error("api/ical-sync", e);
    return res.status(500).json({ error: e.message || "Errore del server" });
  }
}
