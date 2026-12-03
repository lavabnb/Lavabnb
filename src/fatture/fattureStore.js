// Fatture create dall'app.
// Salvate su Neon nelle tabelle pz_company e pz_invoices (solo la lavanderia può leggerle e crearle).
import { useSyncExternalStore } from "react";
import { neon } from "../neonClient";

let state = {
  // Dati della tua azienda (cedente/prestatore), da completare una volta
  company: {
    denominazione: "Lavabnb di Yegor Horbach",
    partitaIva: "",
    codiceFiscale: "",
    indirizzo: "",
    cap: "",
    comune: "",
    provincia: "",
    regimeFiscale: "RF01", // ordinario: IVA 22% in fattura
    iban: "",
  },
  nextNumber: 1,
  invoices: [],
  loaded: false,
  demo: false,
  error: "",
};

const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
function update(fn) { state = fn(state); emit(); }
export function useFatture() {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state);
}
export function useDemoInvoices() { state = { ...state, demo: true, loaded: true }; emit(); }

const fromRow = (r) => ({
  id: r.id, numero: r.numero, data: r.data, clientId: r.client_id, buyer: r.buyer, seller: r.seller, lines: r.lines,
  imponibile: Number(r.imponibile), iva: Number(r.iva), totale: Number(r.totale), orderIds: r.order_ids || [], cleaningIds: r.cleaning_ids || [],
});
export async function loadInvoices() {
  if (state.demo) return;
  const [c, inv] = await Promise.all([
    neon.from("pz_company").select("*").eq("id", 1),
    neon.from("pz_invoices").select("*").order("created_at", { ascending: false }),
  ]);
  if (c.error || inv.error) {
    state = { ...state, loaded: true, error: (c.error || inv.error).message };
    emit();
    return;
  }
  const row = (c.data || [])[0] || {};
  const year = new Date().getFullYear();
  state = {
    ...state,
    loaded: true,
    error: "",
    company: { ...state.company, ...(row.data || {}) },
    nextNumber: row.year === year ? row.next_number || 1 : 1,
    invoices: (inv.data || []).map(fromRow),
  };
  emit();
}
let saveTimer = null;
function saveCompany() {
  if (state.demo) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const { error } = await neon.from("pz_company").update({ data: state.company }).eq("id", 1);
    if (error) { state = { ...state, error: "Dati aziendali non salvati: " + error.message }; emit(); }
  }, 600);
}
export function setNextNumber(n) {
  const v = Math.max(1, Number(n) || 1);
  update((s) => ({ ...s, nextNumber: v }));
  if (!state.demo) neon.from("pz_company").update({ next_number: v, year: new Date().getFullYear() }).eq("id", 1).then(({ error }) => {
    if (error) { state = { ...state, error: "Numero fattura non salvato: " + error.message }; emit(); }
  });
}
export function setCompany(fields) { update((s) => ({ ...s, company: { ...s.company, ...fields } })); saveCompany(); }
export function invoicedOrderIds(s) { return new Set(s.invoices.flatMap((i) => i.orderIds)); }
export function invoicedCleaningIds(s) { return new Set(s.invoices.flatMap((i) => i.cleaningIds)); }

export const IVA = 0.22;
const r2 = (n) => Math.round(n * 100) / 100;

// Righe della fattura. Biancheria: una riga per ordine (predefinito, fattura più snella)
// oppure raggruppata per tipo di pezzo. Pulizie: raggruppate per appartamento.
const dmy = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
export function buildLines({ orders, cleanings, apartments, linenMode = "ordine" }) {
  const lines = [];
  if (linenMode === "ordine") {
    [...orders].sort((a, b) => (a.deliveryDate || "").localeCompare(b.deliveryDate || "")).forEach((o) => {
      lines.push({ descrizione: `Servizio di lavaggio e noleggio biancheria come da ordine n. ${o.id} del ${dmy(o.deliveryDate)}`, quantita: 1, prezzo: r2(o.total + (o.deliveryFee || 0)) });
    });
  }
  const linen = {};
  if (linenMode === "pezzi") orders.forEach((o) => o.items.forEach((it) => {
    const k = `${it.name}|${it.price}`;
    linen[k] = linen[k] || { descrizione: `Noleggio e lavaggio biancheria: ${it.name}`, quantita: 0, prezzo: it.price };
    linen[k].quantita += it.qty;
  }));
  Object.values(linen).forEach((l) => lines.push(l));
  const fees = linenMode === "pezzi" ? orders.filter((o) => o.deliveryFee > 0) : [];
  if (fees.length) lines.push({ descrizione: "Consegna a domicilio", quantita: fees.length, prezzo: fees[0].deliveryFee });
  const byApt = {};
  cleanings.forEach((c) => {
    const a = apartments.find((x) => x.id === c.apartmentId);
    const k = `${a.id}|${a.price}`;
    byApt[k] = byApt[k] || { descrizione: `Servizio di pulizia appartamento: ${a.name}`, quantita: 0, prezzo: a.price };
    byApt[k].quantita += 1;
  });
  Object.values(byApt).forEach((l) => lines.push(l));
  return lines.map((l) => ({ ...l, totale: r2(l.quantita * l.prezzo) }));
}
export function totals(lines) {
  const imponibile = r2(lines.reduce((t, l) => t + l.totale, 0));
  const iva = r2(imponibile * IVA);
  return { imponibile, iva, totale: r2(imponibile + iva) };
}

export async function createInvoice({ client, buyer, lines, orderIds, cleaningIds }) {
  const year = new Date().getFullYear();
  let progressivo = state.nextNumber;
  if (!state.demo) {
    // Il numero lo assegna il database: due fatture non possono avere lo stesso numero
    const { data, error } = await neon.rpc("pz_next_invoice_number");
    if (error) return { ok: false, error: "Numero fattura non assegnato: " + error.message };
    progressivo = data.numero;
  }
  const inv = {
    id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `inv-${Date.now()}`,
    numero: `${progressivo}/${year}`, data: new Date().toISOString().slice(0, 10), clientId: client.id,
    buyer, seller: { ...state.company }, lines, ...totals(lines), orderIds, cleaningIds,
  };
  if (!state.demo) {
    const { error } = await neon.from("pz_invoices").insert([{
      id: inv.id, numero: inv.numero, anno: year, progressivo, data: inv.data, client_id: String(client.id),
      buyer: inv.buyer, seller: inv.seller, lines: inv.lines, imponibile: inv.imponibile, iva: inv.iva, totale: inv.totale,
      order_ids: inv.orderIds, cleaning_ids: inv.cleaningIds,
    }]);
    if (error) return { ok: false, error: "Fattura non salvata: " + error.message };
  }
  update((s) => ({ ...s, nextNumber: progressivo + 1, invoices: [inv, ...s.invoices] }));
  return { ok: true, invoice: inv };
}

// ---------- FatturaPA (XML per lo SdI) ----------
const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const f2 = (n) => Number(n).toFixed(2);
export function missingForXml(inv) {
  const m = [];
  const sv = inv.seller, bv = inv.buyer;
  if (!/^\d{11}$/.test(sv.partitaIva)) m.push("la tua partita IVA (11 cifre)");
  if (!sv.codiceFiscale) m.push("il tuo codice fiscale");
  if (!sv.indirizzo || !/^\d{5}$/.test(sv.cap) || !sv.comune || !/^[A-Z]{2}$/.test(sv.provincia)) m.push("il tuo indirizzo completo (via, CAP, comune, provincia)");
  if (!bv.partitaIva && !bv.codiceFiscale) m.push("P.IVA o codice fiscale del cliente");
  if (!bv.indirizzo || !/^\d{5}$/.test(bv.cap) || !bv.comune) m.push("l'indirizzo completo del cliente");
  if (!/^[A-Z0-9]{7}$/.test(bv.codiceDestinatario) && !bv.pec) m.push("codice destinatario SdI o PEC del cliente");
  return m;
}
export function fatturaPaXml(inv) {
  const s = inv.seller, b = inv.buyer;
  const vat = (b.partitaIva || "").replace(/^IT/i, "");
  return `<?xml version="1.0" encoding="UTF-8"?>
<p:FatturaElettronica versione="FPR12" xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2 http://www.fatturapa.gov.it/export/fatturazione/sdi/fatturapa/v1.2/Schema_del_file_xml_FatturaPA_versione_1.2.xsd">
  <FatturaElettronicaHeader>
    <DatiTrasmissione>
      <IdTrasmittente><IdPaese>IT</IdPaese><IdCodice>${esc(s.codiceFiscale)}</IdCodice></IdTrasmittente>
      <ProgressivoInvio>${esc(inv.numero.replace(/\D/g, "").slice(0, 10))}</ProgressivoInvio>
      <FormatoTrasmissione>FPR12</FormatoTrasmissione>
      <CodiceDestinatario>${esc(b.codiceDestinatario || "0000000")}</CodiceDestinatario>${b.pec ? `
      <PECDestinatario>${esc(b.pec)}</PECDestinatario>` : ""}
    </DatiTrasmissione>
    <CedentePrestatore>
      <DatiAnagrafici>
        <IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>${esc(s.partitaIva)}</IdCodice></IdFiscaleIVA>
        <CodiceFiscale>${esc(s.codiceFiscale)}</CodiceFiscale>
        <Anagrafica><Denominazione>${esc(s.denominazione)}</Denominazione></Anagrafica>
        <RegimeFiscale>${esc(s.regimeFiscale)}</RegimeFiscale>
      </DatiAnagrafici>
      <Sede><Indirizzo>${esc(s.indirizzo)}</Indirizzo><CAP>${esc(s.cap)}</CAP><Comune>${esc(s.comune)}</Comune><Provincia>${esc(s.provincia)}</Provincia><Nazione>IT</Nazione></Sede>
    </CedentePrestatore>
    <CessionarioCommittente>
      <DatiAnagrafici>${vat ? `
        <IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>${esc(vat)}</IdCodice></IdFiscaleIVA>` : ""}${b.codiceFiscale ? `
        <CodiceFiscale>${esc(b.codiceFiscale)}</CodiceFiscale>` : ""}
        <Anagrafica><Denominazione>${esc(b.denominazione)}</Denominazione></Anagrafica>
      </DatiAnagrafici>
      <Sede><Indirizzo>${esc(b.indirizzo)}</Indirizzo><CAP>${esc(b.cap)}</CAP><Comune>${esc(b.comune)}</Comune>${b.provincia ? `<Provincia>${esc(b.provincia)}</Provincia>` : ""}<Nazione>IT</Nazione></Sede>
    </CessionarioCommittente>
  </FatturaElettronicaHeader>
  <FatturaElettronicaBody>
    <DatiGenerali>
      <DatiGeneraliDocumento>
        <TipoDocumento>TD01</TipoDocumento>
        <Divisa>EUR</Divisa>
        <Data>${inv.data}</Data>
        <Numero>${esc(inv.numero)}</Numero>
        <ImportoTotaleDocumento>${f2(inv.totale)}</ImportoTotaleDocumento>
      </DatiGeneraliDocumento>
    </DatiGenerali>
    <DatiBeniServizi>
${inv.lines.map((l, i) => `      <DettaglioLinee>
        <NumeroLinea>${i + 1}</NumeroLinea>
        <Descrizione>${esc(l.descrizione)}</Descrizione>
        <Quantita>${f2(l.quantita)}</Quantita>
        <PrezzoUnitario>${f2(l.prezzo)}</PrezzoUnitario>
        <PrezzoTotale>${f2(l.totale)}</PrezzoTotale>
        <AliquotaIVA>22.00</AliquotaIVA>
      </DettaglioLinee>`).join("\n")}
      <DatiRiepilogo>
        <AliquotaIVA>22.00</AliquotaIVA>
        <ImponibileImporto>${f2(inv.imponibile)}</ImponibileImporto>
        <Imposta>${f2(inv.iva)}</Imposta>
        <EsigibilitaIVA>I</EsigibilitaIVA>
      </DatiRiepilogo>
    </DatiBeniServizi>${s.iban ? `
    <DatiPagamento>
      <CondizioniPagamento>TP02</CondizioniPagamento>
      <DettaglioPagamento>
        <ModalitaPagamento>MP05</ModalitaPagamento>
        <ImportoPagamento>${f2(inv.totale)}</ImportoPagamento>
        <IBAN>${esc(s.iban.replace(/\s/g, ""))}</IBAN>
      </DettaglioPagamento>
    </DatiPagamento>` : ""}
  </FatturaElettronicaBody>
</p:FatturaElettronica>
`;
}
// Nome file richiesto dallo SdI: IT + partita IVA + _ + progressivo
export function xmlFileName(inv) {
  return `IT${inv.seller.partitaIva || "00000000000"}_${inv.numero.replace(/\D/g, "").padStart(5, "0").slice(-5)}.xml`;
}
