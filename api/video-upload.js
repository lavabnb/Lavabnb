// Caricamento dei video delle guide ospiti su Vercel Blob.
// Richiede uno spazio Blob collegato al progetto (variabile BLOB_READ_WRITE_TOKEN, creata da Vercel).
// Controlla lato server: guida attiva, numero massimo di video e dimensione massima della guida di quell'appartamento.
import { handleUpload } from "@vercel/blob/client";
import { q } from "./_db.js";

export default async function handler(req, res) {
  try {
    const json = await handleUpload({
      body: req.body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const p = JSON.parse(clientPayload || "{}");
        const apt = (await (q(
          `select a.id, a.client_id, coalesce(s.guida, false) and not a.guida_off as guida
             from pz_apartments a left join pz_services s on s.client_id = a.client_id where a.id = $1`,
          [String(p.apartmentId || "")]
        ).catch(() => q(
          `select a.id, a.client_id, coalesce(s.guida, false) as guida
             from pz_apartments a left join pz_services s on s.client_id = a.client_id where a.id = $1`,
          [String(p.apartmentId || "")]
        ))))[0];
        if (!apt || !apt.guida) throw new Error("Guida non attiva per questo appartamento");
        const settings = ((await q(`select data from pz_settings where id = 1`))[0] || {}).data || {};
        // Limiti per la guida di questo appartamento (impostati dalla lavanderia), altrimenti quelli generali
        const info = (await q(`select info from pz_apartments where id = $1`, [apt.id]).catch(() => []))[0]?.info || {};
        const max = info.videoMax ?? settings.videoMaxPerClient ?? 2;
        const maxMb = info.videoMaxMb ?? settings.videoMaxMb ?? 50;
        const guides = await q(`select data from pz_guides where apartment_id = $1`, [apt.id]);
        const used = guides.reduce((t, g) => t + ((g.data && g.data.sections) || []).filter((s) => s.videoFile && s.id !== p.sectionId).length, 0);
        if (used >= max) throw new Error(`Limite di ${max} video raggiunto`);
        return {
          allowedContentTypes: ["video/*"],
          maximumSizeInBytes: maxMb * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {},
    });
    return res.status(200).json(json);
  } catch (e) {
    return res.status(400).json({ error: e.message || "Caricamento non consentito" });
  }
}
