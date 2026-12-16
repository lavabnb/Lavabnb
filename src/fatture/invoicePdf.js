// Copia di cortesia della fattura in PDF, con il tuo logo e una grafica curata.
// Si apre la finestra di stampa del telefono/computer: "Salva come PDF".
// La fattura valida ai fini fiscali resta il file XML trasmesso allo SdI.

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const eur = (n) => (Number(n) || 0).toLocaleString("it-IT", { style: "currency", currency: "EUR" });
const dmy = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");

export function invoiceHtml(inv, company = {}, { scadenza } = {}) {
  const s = inv.seller || {};
  const b = inv.buyer || {};
  const logo = company.logo || "/logo.png";
  const accent = "#FF5F8D";
  const forf = s.regimeFiscale === "RF19";
  const rows = (inv.lines || []).map((l, i) => `
    <tr class="${i % 2 ? "z" : ""}">
      <td>${esc(l.descrizione)}</td>
      <td class="n">${esc(l.quantita)}</td>
      <td class="n">${eur(l.prezzo)}</td>
      <td class="n b">${eur(l.totale)}</td>
    </tr>`).join("");
  return `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>Fattura ${esc(inv.numero)} - ${esc(b.denominazione)}</title>
<style>
@page { size: A4; margin: 14mm 14mm 16mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: -apple-system, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif; color: #111827; font-size: 11.5px; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { max-width: 760px; margin: 0 auto; padding: 8px 4px; }
.band { height: 6px; border-radius: 3px; background: linear-gradient(90deg, ${accent}, #FFB3C9); margin-bottom: 22px; }
.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
.logo { max-height: 54px; max-width: 220px; object-fit: contain; }
.seller { margin-top: 10px; color: #4b5563; }
.seller b { color: #111827; font-size: 13px; }
.doc { text-align: right; }
.doc .t { font-size: 26px; font-weight: 800; letter-spacing: .06em; color: ${accent}; }
.doc .m { margin-top: 6px; color: #4b5563; }
.doc .m b { color: #111827; }
.cards { display: flex; gap: 14px; margin: 24px 0 18px; }
.card { flex: 1; border: 1px solid #f1d5df; background: #fff7fa; border-radius: 12px; padding: 12px 14px; }
.card .h { font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${accent}; margin-bottom: 4px; }
.card .nm { font-size: 13px; font-weight: 700; }
table { width: 100%; border-collapse: collapse; font-size: inherit; }
thead th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: #6b7280; padding: 8px 10px; border-bottom: 2px solid #111827; }
td { padding: 9px 10px; border-bottom: 1px solid #f0f0f0; vertical-align: top; }
tr.z td { background: #fafafa; }
.n { text-align: right; white-space: nowrap; }
.b { font-weight: 700; }
.sum { display: flex; justify-content: space-between; gap: 24px; margin-top: 18px; align-items: flex-start; }
.pay { flex: 1; border: 1px dashed #d1d5db; border-radius: 12px; padding: 12px 14px; color: #374151; }
.pay .h { font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #6b7280; margin-bottom: 4px; }
.tot { width: 250px; }
.tot div { display: flex; justify-content: space-between; padding: 4px 0; }
.tot .big { margin-top: 6px; padding: 10px 12px; border-radius: 10px; background: #111827; color: #fff; font-size: 15px; font-weight: 800; }
.note { margin-top: 26px; font-size: 9.5px; color: #9ca3af; border-top: 1px solid #f0f0f0; padding-top: 10px; }
</style></head><body><div class="page">
<div class="band"></div>
<div class="top">
  <div>
    <img class="logo" src="${esc(logo)}" alt="">
    <div class="seller"><b>${esc(s.denominazione)}</b><br>
      ${esc(s.indirizzo)}${s.cap ? `, ${esc(s.cap)}` : ""} ${esc(s.comune)} ${s.provincia ? `(${esc(s.provincia)})` : ""}<br>
      P.IVA ${esc(s.partitaIva || "—")} · C.F. ${esc(s.codiceFiscale || "—")}</div>
  </div>
  <div class="doc">
    <div class="t">FATTURA</div>
    <div class="m">N. <b>${esc(inv.numero)}</b><br>del <b>${dmy(inv.data)}</b>${scadenza ? `<br>scadenza <b>${dmy(scadenza)}</b>` : ""}</div>
  </div>
</div>
<div class="cards">
  <div class="card"><div class="h">Cliente</div><div class="nm">${esc(b.denominazione)}</div>
    ${esc(b.indirizzo)}${b.cap ? `, ${esc(b.cap)}` : ""} ${esc(b.comune)} ${b.provincia ? `(${esc(b.provincia)})` : ""}<br>
    ${b.partitaIva ? `P.IVA ${esc(b.partitaIva)}` : ""}${b.codiceFiscale ? ` · C.F. ${esc(b.codiceFiscale)}` : ""}</div>
  <div class="card"><div class="h">Recapito fattura elettronica</div>
    ${b.codiceDestinatario ? `Codice destinatario <b>${esc(b.codiceDestinatario)}</b>` : b.pec ? `PEC <b>${esc(b.pec)}</b>` : "—"}</div>
</div>
<table>
  <thead><tr><th>Descrizione</th><th class="n">Q.tà</th><th class="n">Prezzo</th><th class="n">Importo</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="sum">
  <div class="pay"><div class="h">Pagamento</div>
    ${s.iban ? `Bonifico bancario<br>IBAN <b>${esc(s.iban)}</b>` : "Come concordato"}${scadenza ? `<br>Entro il <b>${dmy(scadenza)}</b>` : ""}
    ${forf ? `<br><br>Operazione effettuata ai sensi dell'art. 1, commi 54-89, L. 190/2014 (regime forfettario).` : ""}</div>
  <div class="tot">
    <div><span>Imponibile</span><span>${eur(inv.imponibile)}</span></div>
    <div><span>IVA 22%</span><span>${eur(inv.iva)}</span></div>
    <div class="big"><span>Totale</span><span>${eur(inv.totale)}</span></div>
  </div>
</div>
<div class="note">Copia di cortesia. Il documento valido ai fini fiscali è la fattura elettronica trasmessa tramite il Sistema di Interscambio (SdI).</div>
</div></body></html>`;
}

// Apre la stampa (Salva come PDF) in una cornice nascosta
export function printInvoice(inv, company, opts) {
  const html = invoiceHtml(inv, company, opts);
  try {
    const f = document.createElement("iframe");
    f.setAttribute("aria-hidden", "true");
    f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    document.body.appendChild(f);
    const d = f.contentWindow.document;
    d.open(); d.write(html); d.close();
    const go = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { /* */ } setTimeout(() => f.remove(), 60000); };
    const img = d.querySelector("img");
    if (img && !img.complete) { img.onload = go; img.onerror = go; } else setTimeout(go, 150);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: "Stampa non disponibile qui" };
  }
}
