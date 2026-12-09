// Guida ospiti pubblica (si apre dal QR code, senza accesso).
// GET  /api/guida?apt=<id>[&pin=<pin>]  → dati della guida (sezioni protette solo con il PIN giusto)
// POST /api/guida {action:"richiesta", apt, type, text}  → segnalazione o richiesta di servizio all'host
// POST /api/guida {action:"mancia", apt, cleanerId, label} → avvisa l'addetta che un ospite ha aperto il link mance
import { q, uuid } from "./_db.js";

async function loadApartment(apt) {
  const rows = await (q(
    `select a.id, a.name, a.address, a.client_id, coalesce(s.guida, false) and not a.guida_off as guida
       from pz_apartments a left join pz_services s on s.client_id = a.client_id
      where a.id = $1`,
    [apt]
  ).catch(() => q(
    `select a.id, a.name, a.address, a.client_id, coalesce(s.guida, false) as guida
       from pz_apartments a left join pz_services s on s.client_id = a.client_id
      where a.id = $1`,
    [apt]
  )));
  return rows[0];
}
async function lastCleaner(apt) {
  const rows = await q(
    `select c.date::text as date, cl.id, cl.name, cl.tip_links
       from pz_cleanings c join pz_cleaners cl on cl.id = c.cleaner_id
      where c.apartment_id = $1 and c.status = 'fatta'
      order by c.date desc limit 1`,
    [apt]
  );
  return rows[0];
}

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const apt = String(req.query.apt || "");
      const a = apt && (await loadApartment(apt));
      if (!a || !a.guida) return res.status(404).json({ error: "Guida non disponibile" });
      const g = ((await q(`select data from pz_guides where apartment_id = $1`, [apt]))[0] || {}).data || {};
      const pinOk = !!g.pin && String(req.query.pin || "") === String(g.pin);
      const sections = (g.sections || []).map((s) =>
        s.locked && !pinOk ? { id: s.id, icon: s.icon, title: s.title, locked: true, text: "", video: "", videoFile: null } : s
      );
      const last = await lastCleaner(apt);
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({
        pinOk,
        apartment: { id: a.id, name: a.name, address: a.address },
        guide: { welcome: g.welcome || "", sections, services: g.services || [], places: g.places || [], emergency: g.emergency || [] },
        cleaner: last ? { id: last.id, name: last.name, tipLinks: last.tip_links || [] } : null,
        lastCleaningDate: last ? last.date : null,
      });
    }

    if (req.method === "POST") {
      const b = req.body || {};
      const a = b.apt && (await loadApartment(String(b.apt)));
      if (!a || !a.guida) return res.status(404).json({ error: "Guida non disponibile" });
      if (b.action === "richiesta") {
        const text = String(b.text || "").trim().slice(0, 1000);
        const type = b.type === "servizio" ? "servizio" : "segnalazione";
        if (!text) return res.status(400).json({ error: "Testo mancante" });
        await q(`insert into pz_requests (id, apartment_id, type, text) values ($1, $2, $3, $4)`, [uuid(), a.id, type, text]);
        await q(`insert into pz_notifications (id, recipient, kind, text) values ($1, $2, 'richiesta', $3)`, [
          uuid(), `client:${a.client_id}`, `${type === "servizio" ? "Richiesta servizio" : "Segnalazione"} da un ospite di ${a.name}: ${text.slice(0, 120)}`,
        ]);
        return res.status(200).json({ ok: true });
      }
      if (b.action === "mancia") {
        const last = await lastCleaner(a.id);
        if (!last || last.id !== b.cleanerId) return res.status(200).json({ ok: true });
        const label = String(b.label || "").slice(0, 40);
        await q(`insert into pz_notifications (id, recipient, kind, text) values ($1, $2, 'mancia', $3)`, [
          uuid(), `cleaner:${last.id}`, `Un ospite di ${a.name} ha aperto il tuo link ${label} per lasciarti una mancia`,
        ]);
        return res.status(200).json({ ok: true });
      }
      return res.status(400).json({ error: "Azione non valida" });
    }
    return res.status(405).json({ error: "Metodo non consentito" });
  } catch (e) {
    console.error("api/guida", e);
    return res.status(500).json({ error: "Errore del server" });
  }
}
