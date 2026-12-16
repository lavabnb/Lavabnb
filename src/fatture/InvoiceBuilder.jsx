import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, Check, FileText, Download, Copy, Pencil, X, Shirt, Sparkles } from "lucide-react";
import * as F from "./fattureStore";
import { printInvoice } from "./invoicePdf";
import { usePulizie } from "../pulizie/pulizieStore";

const euro = (n) => `€ ${Number(n).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dmy = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
function monthKey(d) { return d.slice(0, 7); }
function shiftMonth(key, n) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const monthLabel = (k) => `${MESI[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`;

function Head({ title, subtitle, onBack }) {
  return (
    <div className="mb-4">
      <button onClick={onBack} className="flex items-center gap-2 text-gray-900 mb-1">
        <ChevronLeft size={22} />
        <span className="text-2xl font-bold">{title}</span>
      </button>
      {subtitle && <p className="text-gray-500 text-sm mt-1">{subtitle}</p>}
    </div>
  );
}
function Check2({ on }) {
  return (
    <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${on ? "bg-gray-900 border-gray-900" : "border-gray-400"}`}>
      {on && <Check size={13} className="text-white" />}
    </span>
  );
}
function Inp({ label, ...p }) {
  return (
    <label className="block mb-2.5">
      <span className="block text-xs font-bold text-gray-700 mb-1">{label}</span>
      <input {...p} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
    </label>
  );
}

// Riduce il logo caricato (max 600×200) per non appesantire i dati
function readLogo(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = reject;
    r.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const k = Math.min(1, 600 / img.width, 200 / img.height);
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/png"));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

// Stato di una fattura: pagata, scaduta, in scadenza, da pagare
export function invoiceStatus(inv, company) {
  if (inv.paidAt) return ["Pagata", "bg-emerald-50 text-emerald-700"];
  const scad = F.scadenzaOf(inv, company);
  const today = new Date().toISOString().slice(0, 10);
  const days = Math.round((new Date(`${scad}T12:00:00`) - new Date(`${today}T12:00:00`)) / 864e5);
  if (days < 0) return [`Scaduta da ${-days} gg`, "bg-rose-50 text-rose-700"];
  if (days <= 10) return [`Scade tra ${days} gg`, "bg-amber-50 text-amber-800"];
  return [`Scade il ${dmy(scad)}`, "bg-gray-100 text-gray-600"];
}

// Cronologia delle fatture: PDF, XML, pagata, inviata allo SdI, elimina e rifai
export function InvoiceHistory({ invoices, onOpen, onRedo, compact }) {
  const fs = F.useFatture();
  const [msg, setMsg] = useState("");
  const [ask, setAsk] = useState(null);
  if (!invoices.length) return <p className="text-xs text-gray-500">Nessuna fattura ancora.</p>;
  const del = async (inv) => {
    const r = await F.deleteInvoice(inv.id);
    setAsk(null);
    if (!r.ok) return setMsg(r.error);
    setMsg(r.freed ? `Fattura ${inv.numero} eliminata: il numero è di nuovo libero, la prossima fattura lo riprende.` : `Fattura ${inv.numero} eliminata. Resta nel cestino per 7 giorni.`);
    if (onRedo) onRedo(inv);
  };
  return (
    <div>
      {msg && <div className="bg-blue-50 text-blue-900 text-xs rounded-lg px-3 py-2 mb-2">{msg}</div>}
      {invoices.map((inv) => {
        const [st, cls] = invoiceStatus(inv, fs.company);
        return (
          <div key={inv.id} className="border-t border-gray-100 first:border-0 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <button onClick={() => onOpen && onOpen(inv)} className="text-left min-w-0">
                <div className="text-sm font-bold text-gray-900">N. {inv.numero} · {euro(inv.totale)}</div>
                <div className="text-[11px] text-gray-500">{dmy(inv.data)}{!compact && inv.buyer ? ` · ${inv.buyer.denominazione}` : ""}</div>
              </button>
              <span className="flex gap-1 flex-wrap justify-end">
                <span className={`text-[10px] font-semibold rounded-full px-2 py-0.5 ${cls}`}>{st}</span>
                {inv.sdiSentAt && <span className="text-[10px] font-semibold rounded-full px-2 py-0.5 bg-blue-50 text-blue-700">SdI</span>}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              <button onClick={() => printInvoice(inv, fs.company, { scadenza: F.scadenzaOf(inv, fs.company) })} className="text-[11px] font-semibold border border-gray-300 rounded-full px-2.5 py-1">PDF</button>
              <button onClick={() => { try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([F.fatturaPaXml({ ...inv, scadenza: F.scadenzaOf(inv, fs.company) })], { type: "application/xml" })); a.download = F.xmlFileName(inv); a.click(); } catch (e) { setMsg("Download non disponibile qui"); } }} className="text-[11px] font-semibold border border-gray-300 rounded-full px-2.5 py-1">XML</button>
              <button onClick={() => F.setInvoicePaid(inv.id, !inv.paidAt)} className="text-[11px] font-semibold border border-gray-300 rounded-full px-2.5 py-1">{inv.paidAt ? "Segna da pagare" : "Segna pagata"}</button>
              <button onClick={() => F.setInvoiceSdiSent(inv.id, !inv.sdiSentAt)} className="text-[11px] font-semibold border border-gray-300 rounded-full px-2.5 py-1">{inv.sdiSentAt ? "Non inviata" : "Inviata allo SdI"}</button>
              {!inv.sdiSentAt && (ask === inv.id ? (
                <span className="flex gap-1"><button onClick={() => del(inv)} className="text-[11px] font-bold bg-rose-600 text-white rounded-full px-2.5 py-1">Sì, elimina e rifai</button><button onClick={() => setAsk(null)} className="text-[11px] font-semibold border border-gray-300 rounded-full px-2.5 py-1">No</button></span>
              ) : <button onClick={() => setAsk(inv.id)} className="text-[11px] font-semibold text-rose-600 px-1.5 py-1">Elimina</button>)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function parseAddress(a = "") {
  const parts = a.split(",").map((x) => x.trim());
  return { indirizzo: parts[0] || "", comune: parts[1] || "" };
}

export default function InvoiceBuilder({ client, orders, onBack }) {
  const ps = usePulizie();
  const fs = F.useFatture();
  useEffect(() => { F.loadInvoices(); }, []);
  const [creating, setCreating] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const [period, setPeriod] = useState("tutto");
  const [linenMode, setLinenMode] = useState("ordine");
  const doneOrders = useMemo(() => {
    const inv = F.invoicedOrderIds(fs);
    return orders.filter((o) => o.clientId === client.id && o.status === "consegnato" && !inv.has(o.id));
  }, [orders, client.id, fs]);
  // Pulizie gestite dall'host con le sue addette: la lavanderia non le fattura
  const aptIds = ps.services[client.id]?.mode === "host" ? [] : ps.apartments.filter((a) => a.clientId === client.id).map((a) => a.id);
  const doneCleanings = useMemo(() => {
    const inv = F.invoicedCleaningIds(fs);
    return ps.cleanings.filter((c) => aptIds.includes(c.apartmentId) && c.status === "fatta" && !inv.has(c.id));
  }, [ps.cleanings, aptIds.join(","), fs]);
  const inPeriod = (d) => period === "tutto" || (d && monthKey(d) === period);
  const ordersP = doneOrders.filter((o) => inPeriod(o.deliveryDate));
  const cleaningsP = doneCleanings.filter((c) => inPeriod(c.date)).sort((a, b) => a.date.localeCompare(b.date));
  const [selO, setSelO] = useState(null);
  const [selC, setSelC] = useState(null);
  const pickedO = selO ?? new Set(ordersP.map((o) => o.id));
  const pickedC = selC ?? new Set(cleaningsP.map((c) => c.id));
  const toggle = (set, setter, id) => { const n = new Set(set); n.has(id) ? n.delete(id) : n.add(id); setter(n); };

  // Dati del cliente: quelli dell'ultima fattura (CAP, codice SdI…) o dal profilo
  const [buyer, setBuyer] = useState(() => F.buyerOf(client));
  const [buyerTouched, setBuyerTouched] = useState(false);
  const editB = (v) => { setBuyerTouched(true); setBuyer(v); };
  useEffect(() => { if (fs.loaded && !buyerTouched) setBuyer(F.buyerOf(client)); }, [fs.loaded, fs.invoices.length]);
  const [editBuyer, setEditBuyer] = useState(false);
  const [editCompany, setEditCompany] = useState(false);
  const [invoice, setInvoice] = useState(null);
  const [showXml, setShowXml] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const selOrders = ordersP.filter((o) => pickedO.has(o.id));
  const selCleanings = cleaningsP.filter((c) => pickedC.has(c.id));
  const lines = F.buildLines({ orders: selOrders, cleanings: selCleanings, apartments: ps.apartments, linenMode });
  const tot = F.totals(lines);
  const nowKey = monthKey(today);
  const periods = [["tutto", "Tutto da fatturare"], [nowKey, monthLabel(nowKey)], [shiftMonth(nowKey, -1), monthLabel(shiftMonth(nowKey, -1))]];

  // ---------- Fattura creata ----------
  if (invoice) {
    const missing = F.missingForXml(invoice);
    const xml = F.fatturaPaXml(invoice);
    const download = () => {
      try {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([xml], { type: "application/xml" }));
        a.download = F.xmlFileName(invoice);
        a.click();
      } catch { setMsg("Download non disponibile qui: copia il testo."); }
    };
    return (
      <div className="px-6 pt-5 pb-8">
        <Head title={`Fattura ${invoice.numero}`} subtitle={`${client.name} · ${dmy(invoice.data)}`} onBack={onBack} />
        <div className="print-area border border-gray-200 rounded-2xl p-4 mb-4 text-xs text-gray-800">
          <div className="flex justify-between gap-3 mb-4">
            <div>
              <div className="font-bold text-sm text-gray-900">{invoice.seller.denominazione}</div>
              <div className="text-[11px] text-gray-500">Scadenza pagamento: {dmy(F.scadenzaOf(invoice, fs.company))}</div>
              <div>{invoice.seller.indirizzo}{invoice.seller.cap ? `, ${invoice.seller.cap}` : ""} {invoice.seller.comune} {invoice.seller.provincia && `(${invoice.seller.provincia})`}</div>
              <div>P.IVA {invoice.seller.partitaIva || "—"} · C.F. {invoice.seller.codiceFiscale || "—"}</div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-bold text-sm text-gray-900">FATTURA</div>
              <div>N. {invoice.numero}</div>
              <div>del {dmy(invoice.data)}</div>
            </div>
          </div>
          <div className="bg-gray-50 rounded-lg p-2.5 mb-4">
            <div className="text-[11px] text-gray-500 font-semibold">Cliente</div>
            <div className="font-bold text-gray-900">{invoice.buyer.denominazione}</div>
            <div>{invoice.buyer.indirizzo}{invoice.buyer.cap ? `, ${invoice.buyer.cap}` : ""} {invoice.buyer.comune}</div>
            <div>P.IVA {invoice.buyer.partitaIva || "—"}{invoice.buyer.codiceFiscale ? ` · C.F. ${invoice.buyer.codiceFiscale}` : ""}</div>
          </div>
          <table className="w-full mb-3" style={{ tableLayout: "fixed" }}>
            <thead>
              <tr className="text-[11px] text-gray-500 border-b border-gray-200">
                <th className="text-left font-semibold py-1.5" style={{ width: "52%" }}>Descrizione</th>
                <th className="text-right font-semibold">Q.tà</th>
                <th className="text-right font-semibold">Prezzo</th>
                <th className="text-right font-semibold">Importo</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((l, i) => (
                <tr key={i} className="border-b border-gray-100 align-top">
                  <td className="py-1.5 pr-2">{l.descrizione}</td>
                  <td className="text-right py-1.5">{l.quantita}</td>
                  <td className="text-right py-1.5 whitespace-nowrap">{euro(l.prezzo)}</td>
                  <td className="text-right py-1.5 whitespace-nowrap">{euro(l.totale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ml-auto w-48 space-y-1">
            <div className="flex justify-between"><span>Imponibile</span><span>{euro(invoice.imponibile)}</span></div>
            <div className="flex justify-between"><span>IVA 22%</span><span>{euro(invoice.iva)}</span></div>
            <div className="flex justify-between font-bold text-sm text-gray-900 border-t border-gray-200 pt-1"><span>Totale</span><span>{euro(invoice.totale)}</span></div>
          </div>
          {invoice.seller.iban && <div className="mt-3 text-[11px]">Pagamento con bonifico: IBAN {invoice.seller.iban}</div>}
        </div>

        {missing.length > 0 && (
          <div className="border border-amber-200 bg-amber-50 rounded-2xl p-3 mb-3 text-sm text-amber-900">
            <div className="font-bold mb-1">Prima di inviarla allo SdI completa:</div>
            <ul className="list-disc pl-5 text-xs space-y-0.5">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        )}
        <button onClick={() => setShowXml(!showXml)} className="w-full bg-gray-900 text-white rounded-xl py-3 font-bold mb-2 flex items-center justify-center gap-2">
          <FileText size={16} /> {showXml ? "Nascondi" : "File XML per lo SdI (fattura elettronica)"}
        </button>
        {showXml && (
          <div className="mb-3">
            <pre className="text-[10px] bg-gray-50 border border-gray-200 rounded-xl p-3 max-h-64 overflow-auto whitespace-pre">{xml}</pre>
            <div className="flex gap-2 mt-2">
              <button onClick={() => { navigator.clipboard?.writeText(xml).then(() => setMsg("XML copiato"), () => setMsg("Copia non riuscita")); }} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold flex items-center justify-center gap-1.5"><Copy size={14} /> Copia</button>
              <button onClick={download} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold flex items-center justify-center gap-1.5"><Download size={14} /> Scarica {F.xmlFileName(invoice)}</button>
            </div>
          </div>
        )}
        <button onClick={() => { const r = printInvoice(invoice, fs.company, { scadenza: F.scadenzaOf(invoice, fs.company) }); if (!r.ok) setMsg(r.error); }} className="w-full border border-gray-300 rounded-xl py-3 text-sm font-semibold mb-2 flex items-center justify-center gap-2">
          <Download size={15} /> PDF con il tuo logo (copia di cortesia)
        </button>
        <button onClick={() => setInvoice(null)} className="w-full text-sm font-semibold text-gray-600 py-2">Torna alle fatture di {client.name}</button>
        {msg && <p className="text-xs text-gray-600 text-center">{msg}</p>}
        <p className="text-[11px] text-gray-500 mt-3">La fattura valida ai fini fiscali è il file XML inviato allo SdI (dal portale "Fatture e Corrispettivi" dell'Agenzia delle Entrate o dal tuo intermediario). Il PDF è solo una copia di cortesia per il cliente.</p>
      </div>
    );
  }

  // ---------- Dati della tua azienda ----------
  if (editCompany) {
    const c = fs.company;
    const set = (k) => (e) => F.setCompany({ [k]: k === "provincia" ? e.target.value.toUpperCase().slice(0, 2) : e.target.value });
    return (
      <div className="px-6 pt-5 pb-8">
        <Head title="Dati della tua azienda" subtitle="Si inseriscono una volta sola e finiscono su ogni fattura." onBack={() => setEditCompany(false)} />
        <Inp label="Ragione sociale" value={c.denominazione} onChange={set("denominazione")} />
        <Inp label="Partita IVA" inputMode="numeric" value={c.partitaIva} onChange={set("partitaIva")} placeholder="11 cifre" />
        <Inp label="Codice fiscale" value={c.codiceFiscale} onChange={set("codiceFiscale")} />
        <Inp label="Indirizzo" value={c.indirizzo} onChange={set("indirizzo")} placeholder="Via Roma 1" />
        <div className="grid grid-cols-3 gap-2">
          <Inp label="CAP" inputMode="numeric" value={c.cap} onChange={set("cap")} />
          <Inp label="Comune" value={c.comune} onChange={set("comune")} />
          <Inp label="Prov." value={c.provincia} onChange={set("provincia")} placeholder="VE" />
        </div>
        <Inp label="IBAN per i pagamenti" value={c.iban} onChange={set("iban")} />
        <Inp label="Giorni per pagare (scadenza)" type="number" min="0" value={c.giorniPagamento ?? 30} onChange={(e) => F.setCompany({ giorniPagamento: Math.max(0, Number(e.target.value) || 0) })} />
        <label className="flex items-center justify-between gap-3 mb-3 text-sm">
          <span><b className="text-xs text-gray-700">Promemoria automatico</b><br /><span className="text-xs text-gray-500">10 giorni prima della scadenza il cliente riceve un avviso nell'app</span></span>
          <input type="checkbox" checked={c.promemoria !== false} onChange={(e) => F.setCompany({ promemoria: e.target.checked })} className="w-5 h-5" />
        </label>
        <div className="mb-3">
          <span className="block text-xs font-bold text-gray-700 mb-1">Logo sulla fattura</span>
          <div className="flex items-center gap-3 border border-gray-200 rounded-xl p-3">
            <img src={c.logo || "/logo.png"} alt="Logo" className="h-10 max-w-[140px] object-contain" />
            <label className="text-xs font-semibold border border-gray-300 rounded-lg px-3 py-1.5 cursor-pointer">Carica il tuo logo
              <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; try { F.setCompany({ logo: await readLogo(f) }); } catch (er) { /* immagine non valida */ } }} />
            </label>
            {c.logo && <button onClick={() => F.setCompany({ logo: "" })} className="text-xs text-gray-500">Usa LavaBNB</button>}
          </div>
        </div>
        <Inp label={`Numero della prossima fattura del ${new Date().getFullYear()}`} type="number" min="1" value={fs.nextNumber} onChange={(e) => F.setNextNumber(e.target.value)} />
        <p className="text-[11px] text-gray-600 -mt-1 mb-2.5">Deve continuare la numerazione che usi già: se la tua ultima fattura di quest'anno è la 23, scrivi 24.</p>
        <label className="block mb-2.5">
          <span className="block text-xs font-bold text-gray-700 mb-1">Regime fiscale</span>
          <select value={c.regimeFiscale} onChange={set("regimeFiscale")} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white">
            <option value="RF01">Ordinario (IVA 22% in fattura)</option>
            <option value="RF19">Forfettario (senza IVA)</option>
          </select>
        </label>
        {c.regimeFiscale === "RF19" && <p className="text-xs text-rose-700 mb-2">Nel regime forfettario l'IVA non si applica: questa fattura con IVA 22% non andrebbe bene. Verifica con il tuo commercialista.</p>}
        <button onClick={() => setEditCompany(false)} className="w-full bg-gray-900 text-white rounded-xl py-3 font-bold mt-2">Salva</button>
      </div>
    );
  }

  // ---------- Composizione fattura ----------
  const companyOk = /^\d{11}$/.test(fs.company.partitaIva);
  return (
    <div className="px-6 pt-5 pb-8">
      <Head title="Nuova fattura" subtitle={client.name} onBack={onBack} />
      {(() => {
        const mine = fs.invoices.filter((i) => String(i.clientId) === String(client.id));
        return mine.length > 0 && (
          <details className="border border-gray-200 rounded-2xl px-4 py-2 mb-4" open={mine.length <= 3}>
            <summary className="text-sm font-bold text-gray-900 cursor-pointer py-1">Fatture già create · {mine.length}</summary>
            <InvoiceHistory invoices={mine} compact onOpen={(inv) => setInvoice(inv)} onRedo={() => { setSelO(null); setSelC(null); }} />
          </details>
        );
      })()}

      <div className="flex gap-2 mb-4 overflow-x-auto no-scrollbar">
        {periods.map(([k, l]) => (
          <button key={k} onClick={() => { setPeriod(k); setSelO(null); setSelC(null); }} className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold border capitalize ${period === k ? "bg-gray-900 text-white border-gray-900" : "border-gray-300 text-gray-700"}`}>{l}</button>
        ))}
      </div>

      <div className="border border-gray-200 rounded-2xl p-4 mb-3">
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-bold text-gray-900 flex items-center gap-2"><Shirt size={15} /> Biancheria · {selOrders.length}/{ordersP.length}</div>
          {ordersP.length > 0 && <button onClick={() => setSelO(pickedO.size === ordersP.length ? new Set() : new Set(ordersP.map((o) => o.id)))} className="text-xs font-semibold text-gray-700 underline">{pickedO.size === ordersP.length ? "Togli tutti" : "Seleziona tutti"}</button>}
        </div>
        {ordersP.length > 0 && (
          <div className="flex bg-gray-100 rounded-full p-1 mb-2">
            {[["ordine", "Una riga per ordine"], ["pezzi", "Dettaglio pezzi"]].map(([k, l]) => (
              <button key={k} onClick={() => setLinenMode(k)} className={`flex-1 rounded-full py-1.5 text-xs font-semibold ${linenMode === k ? "bg-gray-900 text-white" : "text-gray-600"}`}>{l}</button>
            ))}
          </div>
        )}
        {ordersP.length === 0 && <p className="text-xs text-gray-500">Nessun ordine consegnato da fatturare in questo periodo.</p>}
        {ordersP.map((o) => (
          <button key={o.id} onClick={() => toggle(pickedO, setSelO, o.id)} className="w-full flex items-center gap-3 py-2 border-t border-gray-100 text-left">
            <Check2 on={pickedO.has(o.id)} />
            <span className="flex-1 text-sm text-gray-800">Ordine #{o.id} · {dmy(o.deliveryDate)}</span>
            <span className="text-sm font-semibold">{euro(o.total + (o.deliveryFee || 0))}</span>
          </button>
        ))}
      </div>

      {aptIds.length > 0 && (
        <div className="border border-gray-200 rounded-2xl p-4 mb-3">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-bold text-gray-900 flex items-center gap-2"><Sparkles size={15} /> Pulizie · {selCleanings.length}/{cleaningsP.length}</div>
            {cleaningsP.length > 0 && <button onClick={() => setSelC(pickedC.size === cleaningsP.length ? new Set() : new Set(cleaningsP.map((c) => c.id)))} className="text-xs font-semibold text-gray-700 underline">{pickedC.size === cleaningsP.length ? "Togli tutte" : "Seleziona tutte"}</button>}
          </div>
          {cleaningsP.length === 0 && <p className="text-xs text-gray-500">Nessuna pulizia da fatturare in questo periodo.</p>}
          {cleaningsP.map((c) => {
            const a = ps.apartments.find((x) => x.id === c.apartmentId);
            return (
              <button key={c.id} onClick={() => toggle(pickedC, setSelC, c.id)} className="w-full flex items-center gap-3 py-2 border-t border-gray-100 text-left">
                <Check2 on={pickedC.has(c.id)} />
                <span className="flex-1 text-sm text-gray-800">{a.name} · {dmy(c.date)}</span>
                <span className="text-sm font-semibold">{euro(a.price)}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="border border-gray-200 rounded-2xl p-4 mb-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-bold text-gray-900">Cliente: {buyer.denominazione}</div>
            <div className="text-xs text-gray-500">P.IVA {buyer.partitaIva || "—"} · {buyer.codiceDestinatario || buyer.pec ? `SdI ${buyer.codiceDestinatario || buyer.pec}` : "codice SdI mancante"}</div>
          </div>
          <button onClick={() => setEditBuyer(!editBuyer)} className="text-xs font-semibold border border-gray-300 rounded-full px-3 py-1 flex items-center gap-1">{editBuyer ? <X size={12} /> : <Pencil size={12} />}{editBuyer ? "Chiudi" : "Modifica"}</button>
        </div>
        {editBuyer && (
          <div className="mt-3">
            {[["denominazione", "Ragione sociale"], ["partitaIva", "Partita IVA"], ["codiceFiscale", "Codice fiscale (se privato)"], ["indirizzo", "Indirizzo"]].map(([k, l]) => (
              <Inp key={k} label={l} value={buyer[k]} onChange={(e) => editB({ ...buyer, [k]: e.target.value })} />
            ))}
            <div className="grid grid-cols-3 gap-2">
              <Inp label="CAP" value={buyer.cap} onChange={(e) => editB({ ...buyer, cap: e.target.value })} />
              <Inp label="Comune" value={buyer.comune} onChange={(e) => editB({ ...buyer, comune: e.target.value })} />
              <Inp label="Prov." value={buyer.provincia} onChange={(e) => editB({ ...buyer, provincia: e.target.value.toUpperCase().slice(0, 2) })} />
            </div>
            <Inp label="Codice destinatario SdI (7 caratteri)" value={buyer.codiceDestinatario} onChange={(e) => editB({ ...buyer, codiceDestinatario: e.target.value.toUpperCase().slice(0, 7) })} />
            <Inp label="Oppure PEC" value={buyer.pec} onChange={(e) => editB({ ...buyer, pec: e.target.value })} />
          </div>
        )}
      </div>

      <button onClick={() => setEditCompany(true)} className={`w-full rounded-2xl p-3 mb-3 text-left text-sm flex items-center justify-between ${companyOk ? "border border-gray-200 text-gray-800" : "border border-amber-200 bg-amber-50 text-amber-900"}`}>
        <span><b>Dati della tua azienda</b><br /><span className="text-xs">{companyOk ? `${fs.company.denominazione} · P.IVA ${fs.company.partitaIva}` : "Da completare: P.IVA, codice fiscale, indirizzo"}</span></span>
        <Pencil size={15} />
      </button>

      <div className="bg-gray-50 rounded-2xl p-4 mb-4 text-sm">
        {lines.map((l, i) => (
          <div key={i} className="flex justify-between gap-3 text-xs text-gray-700 py-0.5"><span className="truncate">{l.descrizione.includes(": ") ? `${l.quantita} × ${l.descrizione.split(": ")[1]}` : l.descrizione.replace("Servizio di lavaggio e noleggio biancheria come da ", "Biancheria, ")}</span><span className="shrink-0">{euro(l.totale)}</span></div>
        ))}
        <div className="flex justify-between mt-2 pt-2 border-t border-gray-200"><span>Imponibile</span><span>{euro(tot.imponibile)}</span></div>
        <div className="flex justify-between"><span>IVA 22%</span><span>{euro(tot.iva)}</span></div>
        <div className="flex justify-between font-bold text-gray-900 text-base mt-1"><span>Totale</span><span>{euro(tot.totale)}</span></div>
      </div>
      {err && <p className="text-sm text-rose-600 mb-2">{err}</p>}
      {fs.error && <p className="text-sm text-rose-600 mb-2">{fs.error}</p>}
      <button
        disabled={creating || !fs.loaded}
        onClick={async () => {
          if (!lines.length) return setErr("Seleziona almeno un ordine o una pulizia.");
          setErr("");
          setCreating(true);
          const r = await F.createInvoice({ client, buyer, lines, orderIds: selOrders.map((o) => o.id), cleaningIds: selCleanings.map((c) => c.id) });
          setCreating(false);
          if (!r.ok) return setErr(r.error);
          setInvoice(r.invoice);
        }}
        className="w-full bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-3.5 font-bold"
      >
        {creating ? "Creo la fattura…" : `Crea fattura N. ${fs.nextNumber}/${new Date().getFullYear()}`}
      </button>
    </div>
  );
}
