import React, { useState, useEffect, useCallback, useRef, useLayoutEffect } from "react";
import CrmApp from "./crm/CrmApp";
import { WithOnboarding, HelpButton, Coach, FirstSteps } from "./help/Onboarding";
import { DeliveryRoute } from "./route/DeliveryRoute";
import { useFatture, loadInvoices } from "./fatture/fattureStore";
import { logChange } from "./crm/audit";
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Clock,
  MessageSquare,
  Minus,
  Bell,
  Shirt,
  Euro,
  Loader2,
  Users,
  Calendar as CalendarIcon,
  BarChart3,
  Home,
  Check,
  Trash2,
  LogOut,
  ChevronDown,
  ChevronUp,
  Settings,
  X,
  Sparkles,
  BookOpen,
  Search,
  Phone,
  MapPin,
} from "lucide-react";
import * as api from "./api";
import BiancheriaRfidScreen, { RfidNavIcon } from "./rfid/BiancheriaRfidScreen.jsx";
import * as rfidApi from "./rfid/rfidApi";
import {
  ServiziExtraCard,
  PulizieAdminScreen,
  PulizieHostScreen,
  RatingPrompt,
  GuidaHostScreen,
  AddettaView,
  GuidaOspiteView,
} from "./pulizie/PulizieScreens.jsx";
import InvoiceBuilder from "./fatture/InvoiceBuilder.jsx";
import {
  usePulizie,
  cleanerForUser,
  resetSession,
  pendingReview,
  bonusesOf,
  loadFromDb,
  resetStore,
  claimCleaner,
  loadGuest,
  refreshIfIdle,
  syncFromAddresses,
  runKitPlanner,
} from "./pulizie/pulizieStore";

// ---------- Date helpers ----------
// Nota: le date sono sempre gestite come data LOCALE (ora italiana).
// toISOString() convertirebbe in UTC e, in Italia, sposterebbe la data al giorno prima.
function localISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function isoToday() {
  return localISO(new Date());
}
function addDaysISO(iso, n) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return localISO(d);
}
function formatIT(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
// "09:00" -> "09:00–10:00" (le fasce scelte dal cliente sono di un'ora)
function formatSlotTime(time) {
  if (!time) return "—";
  const [h, m] = time.split(":");
  if (m !== "00") return time;
  return `${time}–${String(parseInt(h, 10) + 1).padStart(2, "0")}:00`;
}
// L'indirizzo è modificabile dal cliente finché la consegna non è stata programmata.
const ADDRESS_EDITABLE_STATUSES = ["nuovo", "pronto"];
function canClientEditAddress(order) {
  return ADDRESS_EDITABLE_STATUSES.includes(order.status);
}
// Confronta la consegna programmata con le fasce richieste dal cliente.
// Una fascia "15:00" vale dalle 15:00 alle 16:00: un orario dentro la fascia è considerato uguale.
function timeToMin(t) {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}
function scheduleChange(slots, date, time) {
  if (!slots || slots.length === 0 || !date) return null;
  const t = timeToMin(time);
  const inBand = (s) => {
    const start = timeToMin(s.time);
    return t !== null && start !== null && t >= start && t < start + 60;
  };
  if (slots.some((s) => s.date === date && inBand(s))) return null;
  const dateOk = slots.some((s) => s.date === date);
  const timeOk = slots.some((s) => inBand(s));
  if (dateOk) return "orario";
  if (timeOk) return "data";
  return "data e orario";
}
// Fasce orarie selezionabili dal cliente (stesse del Nuovo Ordine)
const CLIENT_HOUR_SLOTS = ["09:00", "10:00", "11:00", "12:00", "13:00"];
// Chiave che identifica la programmazione attuale: se la lavanderia riprogramma, l'avviso ricompare
function scheduleNoticeKey(order) {
  return `${order.deliveryDate || ""}|${order.deliveryTime || ""}`;
}
function needsScheduleNotice(order) {
  if (order.status !== "programmato" || !order.deliveryDate) return false;
  if (!scheduleChange(order.preferredSlots, order.deliveryDate, order.deliveryTime)) return false;
  return order.scheduleNoticeDismissed !== scheduleNoticeKey(order);
}
// Pezzo del listino -> itemId; pezzo creato solo per un ordine -> customKey
function itemKey(it) {
  return it.itemId ?? it.customKey ?? `c:${it.name}`;
}
// Peso di un pezzo: quello indicato sul pezzo libero, altrimenti quello del catalogo
function itemWeight(it, catalog) {
  if (it.weightKg != null) return it.weightKg;
  return catalog.find((c) => c.id === it.itemId)?.weightKg || 0;
}
function weekdayIT(iso) {
  return new Date(iso + "T00:00:00").toLocaleDateString("it-IT", { weekday: "long" });
}
function toNumber(str) {
  if (typeof str !== "string") return Number(str) || 0;
  const n = parseFloat(str.replace(",", "."));
  return isNaN(n) ? 0 : n;
}
function formatDateTimeIT(isoDateTime) {
  const d = new Date(isoDateTime);
  return d.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
function isoFromYMD(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function monthLabel(date) {
  const s = date.toLocaleDateString("it-IT", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function buildMonthGrid(date) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // lunedì = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(isoFromYMD(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}
function minAllowedSlot() {
  return new Date(Date.now() + 24 * 60 * 60 * 1000);
}
function isSlotValid(date, time) {
  if (!date || !time) return false;
  const dt = new Date(`${date}T${time}:00`);
  return dt.getTime() >= minAllowedSlot().getTime();
}
function earliestSlotMs(order) {
  if (!order.preferredSlots || order.preferredSlots.length === 0) return Infinity;
  return Math.min(
    ...order.preferredSlots.map((s) => new Date(`${s.date}T${s.time}:00`).getTime())
  );
}
function isUrgentOrder(order) {
  if (order.status !== "nuovo" && order.status !== "pronto") return false;
  const earliest = earliestSlotMs(order);
  if (earliest === Infinity) return false;
  return earliest - Date.now() < 48 * 60 * 60 * 1000;
}
function dueMs(order) {
  if (order.status === "programmato" && order.deliveryDate) {
    return new Date(`${order.deliveryDate}T${order.deliveryTime}:00`).getTime();
  }
  return earliestSlotMs(order);
}
function getClientName(clients, id) {
  return clients.find((c) => c.id === id)?.name || "—";
}

function isDeliverySoon(order) {
  if (order.status !== "programmato" || !order.deliveryDate) return false;
  const dt = new Date(`${order.deliveryDate}T${order.deliveryTime}:00`).getTime();
  return dt - Date.now() < 72 * 60 * 60 * 1000;
}
function hasClientMessage(order) {
  const messages = order.messages || [];
  const last = messages[messages.length - 1];
  return !!last && last.sender === "client" && order.status !== "consegnato";
}

// ---------- Catalogo & clienti (seed) ----------
const CATEGORY_ORDER = ["Lenzuola", "Asciugamani", "Coperte", "Tavola"];
const CATEGORY_ICON = { Lenzuola: "🛏️", Asciugamani: "🧺", Coperte: "🛋️", Tavola: "🍽️" };

const STATUS = {
  nuovo: { label: "Nuovo", color: "bg-blue-500" },
  pronto: { label: "Pronto", color: "bg-purple-500" },
  programmato: { label: "Programmato", color: "bg-amber-500" },
  consegnato: { label: "Consegnato", color: "bg-slate-400" },
};

const CLIENT_STATUS = {
  nuovo: { label: "Nuovo", color: "bg-blue-500" },
  pronto: { label: "Confermato", color: "bg-purple-500" },
  programmato: { label: "Confermato", color: "bg-purple-500" },
  consegnato: { label: "Consegnato", color: "bg-slate-400" },
};

const REASON_LABELS = {
  lavaggio: "Lavaggio",
  cliente: "Cliente",
  qualita: "Qualità prodotto",
  altro: "Altro",
};

// ---------- UI helpers ----------
function Pill({ children, active, onClick, icon }) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 flex items-center justify-center gap-2 rounded-full py-2.5 text-sm font-semibold transition-colors ${
        active ? "bg-gray-900 text-white" : "text-gray-500"
      }`}
    >
      <span>{icon}</span>
      {children}
    </button>
  );
}

function StatCard({ value, label, valueClass = "text-gray-900", icon, onClick }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className="flex-1 border border-gray-200 rounded-2xl p-4 text-left">
      <div className="flex items-center justify-between">
        <span className="text-gray-500 text-xs">{label}</span>
        {icon}
      </div>
      <div className={`text-2xl font-bold mt-1 ${valueClass}`}>{value}</div>
    </Tag>
  );
}

function StatusDot({ status, forClient }) {
  const s = (forClient ? CLIENT_STATUS : STATUS)[status];
  return (
    <span className="inline-flex items-center gap-2 text-sm font-medium text-gray-800">
      <span className={`w-2.5 h-2.5 rounded-full ${s.color}`} />
      {s.label}
    </span>
  );
}

function BottomNav({ items, active, onChange }) {
  return (
    <div className="shrink-0 bg-white border-t border-gray-100 px-2 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-around">
      {items.map((it) => (
        <button
          key={it.key}
          onClick={() => onChange(it.key)}
          className={`relative flex flex-col items-center gap-1 text-[11px] font-semibold px-2 ${
            active === it.key ? "text-gray-900" : "text-gray-400"
          }`}
        >
          {it.icon}
          {it.label}
          {it.badge > 0 && (
            <span className="absolute -top-1.5 right-0 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
              {it.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

function ScreenHeader({ title, subtitle, onBack }) {
  return (
    <div className="mb-4">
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
  );
}

// Intestazione compatta per le schermate di lavoro (lascia più spazio al contenuto)
function CompactHeader({ title, onBack }) {
  return (
    <button onClick={onBack} className="flex items-center gap-1.5 text-gray-900 mb-2">
      <ChevronLeft size={20} />
      <span className="text-lg font-bold">{title}</span>
    </button>
  );
}

// Quantità: si può scrivere il numero oppure usare − e +
function QtyStepper({ value, onChange, max = 9999 }) {
  const [text, setText] = useState(String(value || 0));
  useEffect(() => { setText(String(value || 0)); }, [value]);
  const commit = (raw) => {
    const n = Math.max(0, Math.min(max, parseInt(String(raw).replace(/\D/g, ""), 10) || 0));
    setText(String(n));
    if (n !== (value || 0)) onChange(n);
  };
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        onClick={() => onChange(Math.max(0, (value || 0) - 1))}
        className="w-9 h-9 border border-gray-300 rounded-lg flex items-center justify-center"
        aria-label="Togli un pezzo"
      >
        <Minus size={16} />
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, "").slice(0, 4);
          setText(t);
          if (t !== "") onChange(Math.min(max, parseInt(t, 10)));
        }}
        onBlur={(e) => commit(e.target.value)}
        className={`w-14 h-9 border rounded-lg text-center font-bold text-base ${value ? "border-gray-900 text-gray-900" : "border-gray-300 text-gray-500"}`}
        aria-label="Numero di pezzi"
      />
      <button
        onClick={() => onChange(Math.min(max, (value || 0) + 1))}
        className="w-9 h-9 border border-gray-300 rounded-lg flex items-center justify-center"
        aria-label="Aggiungi un pezzo"
      >
        <Plus size={16} />
      </button>
    </div>
  );
}

// Riga di un capo nell'ordine: nome e prezzo a sinistra, quantità a destra
function OrderItemRow({ item, price, qty, onChange }) {
  return (
    <div className={`border rounded-2xl px-4 py-3 mb-2.5 flex items-center gap-3 ${qty ? "border-gray-900 bg-gray-50" : "border-gray-200"}`}>
      <div className="flex-1 min-w-0">
        <div className="font-bold text-gray-900 leading-tight">{item.name}</div>
        <div className="text-xs text-gray-500 mt-0.5">€{price.toFixed(2)}/pezzo{qty ? ` · €${(qty * price).toFixed(2)}` : ""}</div>
      </div>
      <QtyStepper value={qty} onChange={onChange} />
    </div>
  );
}

// ================= CLIENTI (lato Lavanderia) =================
function ClientiListScreen({ clients, orders, onOpen }) {
  const [q, setQ] = useState("");
  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const shown = q.trim() ? clients.filter((c) => norm(`${c.name} ${c.email || ""} ${c.phone || ""}`).includes(norm(q.trim()))) : clients;
  return (
    <div className="px-6 pt-5">
      <ScreenHeader title="Clienti" subtitle="Gestisci i listini concordati con ogni cliente" />
      <p className="text-xs text-gray-400 mb-3">
        I clienti compaiono qui automaticamente quando si registrano dall'app.
      </p>
      {clients.length > 0 && (
        <div className="relative mb-4">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Cerca tra ${clients.length} clienti`}
            className="w-full border border-gray-300 rounded-xl pl-9 pr-9 py-2.5 text-sm"
          />
          {q && (
            <button onClick={() => setQ("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" aria-label="Cancella ricerca">
              <X size={15} />
            </button>
          )}
        </div>
      )}
      {q && shown.length === 0 && <p className="text-gray-400 text-sm py-6 text-center">Nessun cliente trovato.</p>}

      {clients.length === 0 && (
        <p className="text-gray-400 text-sm py-8 text-center">
          Nessun cliente registrato ancora.
        </p>
      )}
      {shown.map((c) => {
        const nItems = Object.keys(c.pricing).length;
        const activeOrders = orders.filter(
          (o) => o.clientId === c.id && o.status !== "consegnato"
        ).length;
        return (
          <button
            key={c.id}
            onClick={() => onOpen(c.id)}
            className="w-full text-left border border-gray-200 rounded-2xl p-5 mb-4"
          >
            <div className="font-bold text-gray-900">{c.name}</div>
            <div className="text-sm text-gray-500 mt-1">
              {nItems} {nItems === 1 ? "tipologia" : "tipologie"} in listino • {activeOrders}{" "}
              ordini attivi
            </div>
          </button>
        );
      })}
    </div>
  );
}

function ClientDetailScreen({
  client,
  catalog,
  addresses,
  onBack,
  onSetPrice,
  onRemoveItem,
  onAddNewItem,
  onUpdateWeight,
  onDeleteCatalogItem,
  onDeleteClient,
  onSetPaymentMethod,
  onSetDelivery,
  onAddCredit,
  onAddAddress,
  onEditAddress,
  onDeleteAddress,
  phone = false,
}) {
  if (phone) return <ClientQuickScreen client={client} addresses={addresses} onBack={onBack} />;
  return <ClientDetailFull {...{ client, catalog, addresses, onBack, onSetPrice, onRemoveItem, onAddNewItem, onUpdateWeight, onDeleteCatalogItem, onDeleteClient, onSetPaymentMethod, onSetDelivery, onAddCredit, onAddAddress, onEditAddress, onDeleteAddress }} />;
}

// App del telefono (lavanderia): scheda cliente semplice per il lavoro di tutti i giorni.
// Listino, servizi, kit, pagamento, consegna, credito e fatture si impostano dal CRM sul computer.
function ClientQuickScreen({ client, addresses, onBack }) {
  const acc = client.account || {};
  const tel = String(acc.phone || "").replace(/[^0-9+]/g, "");
  const maps = (a) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`;
  const Quick = ({ href, label, icon }) => (
    <a href={href} target="_blank" rel="noreferrer" className={`flex-1 flex flex-col items-center gap-1 border border-gray-200 rounded-2xl py-3 text-xs font-semibold ${href ? "text-gray-900" : "text-gray-300 pointer-events-none"}`}>{icon}{label}</a>
  );
  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader title={client.name} subtitle={client.clientType === "azienda" ? "Azienda" : "Privato"} onBack={onBack} />
      <div className="flex gap-2 mb-4">
        <Quick href={tel ? `tel:${tel}` : ""} label="Chiama" icon={<Phone size={18} />} />
        <Quick href={tel ? `https://wa.me/${tel.replace(/^\+/, "")}` : ""} label="WhatsApp" icon={<MessageSquare size={18} />} />
        <Quick href={acc.deliveryAddress ? maps(acc.deliveryAddress) : ""} label="Naviga" icon={<MapPin size={18} />} />
      </div>
      <div className="border border-gray-200 rounded-2xl p-4 mb-4 text-sm text-gray-600 space-y-1">
        <div className="font-bold text-gray-900 mb-1">Contatti</div>
        <div>{acc.email}</div>
        <div>{acc.phone || "Telefono non indicato"}</div>
        <div>{acc.deliveryAddress}</div>
      </div>
      <div className="text-sm font-bold text-gray-900 mb-2">Strutture</div>
      {addresses.length === 0 && <p className="text-xs text-gray-400 mb-4">Nessuna struttura.</p>}
      {addresses.map((a) => (
        <a key={a.id} href={maps(a.address)} target="_blank" rel="noreferrer" className="block border border-gray-200 rounded-2xl p-3 mb-2">
          <div className="text-sm font-bold text-gray-900 flex items-center justify-between">{a.label}<MapPin size={15} className="text-gray-400" /></div>
          <div className="text-xs text-gray-500">{a.address}</div>
          <div className="text-[11px] text-gray-400">{[a.floor && `Piano ${a.floor}`, a.unit && `Int. ${a.unit}`, a.intercom && `Citofono ${a.intercom}`].filter(Boolean).join(" · ")}{a.notes ? ` · ${a.notes}` : ""}</div>
        </a>
      ))}
      <div className="rounded-2xl p-4 mt-4 text-sm" style={{ background: "#FFE3EC" }}>
        <div className="font-bold text-gray-900">Impostazioni nel CRM</div>
        <p className="text-xs text-gray-700 mt-1">Listino, servizi (pulizie, guida, kit), pagamento, consegna, credito, fatture e nuove strutture si modificano dal CRM sul computer.</p>
        <a href="/crm" target="_blank" rel="noreferrer" className="inline-block mt-2 text-xs font-bold bg-gray-900 text-white rounded-full px-3 py-1.5">Apri il CRM</a>
      </div>
    </div>
  );
}

function ClientDetailFull({
  client,
  catalog,
  addresses,
  onBack,
  onSetPrice,
  onRemoveItem,
  onAddNewItem,
  onUpdateWeight,
  onDeleteCatalogItem,
  onDeleteClient,
  onSetPaymentMethod,
  onSetDelivery,
  onAddCredit,
  onAddAddress,
  onEditAddress,
  onDeleteAddress,
}) {
  const [addingItem, setAddingItem] = useState(null); // category or null
  const [newName, setNewName] = useState("");
  const [newWeight, setNewWeight] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState(null);
  const [confirmDeleteClient, setConfirmDeleteClient] = useState(false);
  const [addingCredit, setAddingCredit] = useState(false);
  const [creditAmount, setCreditAmount] = useState("");
  const [creditNote, setCreditNote] = useState("");
  const [creditAdded, setCreditAdded] = useState(false);
  const [deliveryFeeInput, setDeliveryFeeInput] = useState(String(client.deliveryFee || 0));
  const [deliveryEnabled, setDeliveryEnabled] = useState(!!client.deliveryEnabled);
  const [deliverySaving, setDeliverySaving] = useState(false);
  const [deliveryError, setDeliveryError] = useState("");
  const [deliverySaved, setDeliverySaved] = useState(false);

  useEffect(() => {
    setDeliveryEnabled(!!client.deliveryEnabled);
    setDeliveryFeeInput(String(client.deliveryFee || 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client.deliveryEnabled, client.deliveryFee]);

  const saveDelivery = async (enabled, fee) => {
    setDeliveryError("");
    setDeliverySaved(false);
    setDeliverySaving(true);
    const res = await onSetDelivery(client.id, enabled, fee);
    setDeliverySaving(false);
    if (res && res.ok === false) {
      setDeliveryError(res.error || "Non è stato possibile salvare.");
    } else {
      setDeliverySaved(true);
    }
  };

  const submitCredit = async () => {
    const amount = toNumber(creditAmount);
    if (amount <= 0) return;
    await onAddCredit(client.id, amount, creditNote.trim());
    setCreditAmount("");
    setCreditNote("");
    setAddingCredit(false);
    setCreditAdded(true);
  };

  const submitNewItem = (category) => {
    if (!newName.trim() || !newWeight || !newPrice) return;
    onAddNewItem(client.id, {
      name: newName.trim(),
      category,
      weightKg: toNumber(newWeight),
      price: toNumber(newPrice),
    });
    setNewName("");
    setNewWeight("");
    setNewPrice("");
    setAddingItem(null);
  };

  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader title={client.name} subtitle="Listino concordato: prezzo per pezzo" onBack={onBack} />

      {client.account ? (
        <div className="border border-gray-200 rounded-2xl p-4 mb-6 text-sm text-gray-600 space-y-1">
          <div className="font-bold text-gray-900 mb-1">Dati cliente</div>
          <div>Tipo: {client.clientType === "azienda" ? "Azienda" : "Privato"}</div>
          <div>Email: {client.account.email}</div>
          <div>Telefono referente: {client.account.phone}</div>
          <div>Indirizzo di consegna: {client.account.deliveryAddress}</div>
          {client.clientType === "azienda" && (
            <>
              <div>
                Fatturazione: {client.account.billingName} — {client.account.billingVat}
              </div>
              <div>Indirizzo di fatturazione: {client.account.billingAddress}</div>
            </>
          )}
        </div>
      ) : (
        <div className="border border-dashed border-gray-300 rounded-2xl p-4 mb-6 text-sm text-gray-400">
          Cliente aggiunto manualmente: non ha ancora registrato un account in app.
        </div>
      )}

      <ServiziExtraCard client={client} addresses={addresses} catalog={catalog} />

      <div className="border border-gray-200 rounded-2xl p-4 mb-6">
        <div className="text-sm font-bold text-gray-900 mb-2">Metodo di pagamento preferito</div>
        <p className="text-xs text-gray-400 mb-3">
          Usato per i nuovi ordini. Cambiarlo non modifica gli ordini già creati.
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => onSetPaymentMethod(client.id, "contanti")}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold border ${
              client.paymentMethod === "contanti"
                ? "bg-gray-900 text-white border-gray-900"
                : "border-gray-300 text-gray-700"
            }`}
          >
            Contanti
          </button>
          <button
            onClick={() => onSetPaymentMethod(client.id, "carta")}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold border ${
              client.paymentMethod === "carta"
                ? "bg-gray-900 text-white border-gray-900"
                : "border-gray-300 text-gray-700"
            }`}
          >
            Carta
          </button>
        </div>
      </div>

      <div className="border border-gray-200 rounded-2xl p-4 mb-6">
        <div className="text-sm font-bold text-gray-900 mb-2">Consegna richiesta</div>
        <p className="text-xs text-gray-400 mb-3">
          Se "Sì", il costo indicato viene aggiunto automaticamente al totale di ogni nuovo ordine di questo
          cliente. Cambiarlo non modifica gli ordini già creati.
        </p>
        {deliveryError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-600 text-sm rounded-xl px-3 py-2 mb-3">
            {deliveryError}
          </div>
        )}
        {deliverySaved && !deliveryError && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm rounded-xl px-3 py-2 mb-3">
            ✔ Consegna salvata
          </div>
        )}
        <div className="flex gap-2 mb-3">
          <button
            disabled={deliverySaving}
            onClick={() => {
              setDeliveryEnabled(false);
              saveDelivery(false, toNumber(deliveryFeeInput));
            }}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold border disabled:opacity-50 ${
              !deliveryEnabled ? "bg-gray-900 text-white border-gray-900" : "border-gray-300 text-gray-700"
            }`}
          >
            No
          </button>
          <button
            disabled={deliverySaving}
            onClick={() => setDeliveryEnabled(true)}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold border disabled:opacity-50 ${
              deliveryEnabled ? "bg-gray-900 text-white border-gray-900" : "border-gray-300 text-gray-700"
            }`}
          >
            Sì
          </button>
        </div>
        {deliveryEnabled && (
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={deliveryFeeInput}
              onChange={(e) => {
                setDeliveryFeeInput(e.target.value);
                setDeliverySaved(false);
              }}
              className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
            <button
              disabled={deliverySaving}
              onClick={() => saveDelivery(true, toNumber(deliveryFeeInput))}
              className="border border-gray-300 rounded-lg px-4 py-2 text-sm font-semibold text-gray-800 disabled:opacity-50"
            >
              {deliverySaving ? "Salvataggio..." : "Salva"}
            </button>
          </div>
        )}
      </div>

      <div className="border border-gray-200 rounded-2xl p-4 mb-6">
        <div className="text-sm font-bold text-gray-900 mb-2">Credito cliente</div>
        {creditAdded && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm rounded-xl px-3 py-2 mb-3">
            ✔ Reso aggiunto alla lista dei resi da applicare
          </div>
        )}
        {!addingCredit ? (
          <button
            onClick={() => {
              setAddingCredit(true);
              setCreditAdded(false);
            }}
            className="w-full border border-dashed border-gray-300 text-gray-700 rounded-xl py-2.5 text-sm font-semibold"
          >
            + Aggiungi credito manuale
          </button>
        ) : (
          <div>
            <p className="text-xs text-gray-400 mb-2">
              Resterà disponibile finché non lo applichi tu a un ordine, dalla sezione Resi.
            </p>
            <input
              type="text"
              inputMode="decimal"
              placeholder="Importo €"
              value={creditAmount}
              onChange={(e) => setCreditAmount(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
            />
            <input
              placeholder="Motivo (es. reso ordine precedente)"
              value={creditNote}
              onChange={(e) => setCreditNote(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
            />
            <div className="flex gap-2">
              <button
                onClick={submitCredit}
                className="flex-1 bg-gray-900 text-white rounded-lg py-2 text-sm font-semibold"
              >
                Aggiungi
              </button>
              <button
                onClick={() => {
                  setAddingCredit(false);
                  setCreditAmount("");
                  setCreditNote("");
                }}
                className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold"
              >
                Annulla
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="mb-6">
        <div className="text-sm font-bold text-gray-900 mb-2">Strutture del cliente</div>
        <AddressList
          addresses={addresses}
          onAdd={(fields) => onAddAddress(client.id, fields)}
          onEdit={onEditAddress}
          onDelete={onDeleteAddress}
          addLabel="+ Aggiungi struttura per questo cliente"
        />
      </div>

      {CATEGORY_ORDER.map((cat) => {
        const items = catalog.filter((it) => it.category === cat && it.clientId === client.id);
        return (
          <div key={cat} className="mb-6">
            <div className="flex items-center gap-2 mb-2 text-sm font-bold text-gray-700">
              <span>{CATEGORY_ICON[cat]}</span> {cat}
            </div>
            {items.map((it) => {
              const enabled = client.pricing[it.id] !== undefined;
              const confirmingDelete = confirmDeleteItemId === it.id;
              return (
                <div key={it.id} className="border border-gray-200 rounded-xl px-4 py-3 mb-2">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-3 flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) =>
                          e.target.checked
                            ? onSetPrice(client.id, it.id, 0)
                            : onRemoveItem(client.id, it.id)
                        }
                        className="w-4 h-4 accent-gray-900 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-gray-900 truncate">{it.name}</div>
                        <div className="flex items-center gap-1 text-xs text-gray-400 mt-0.5">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={it.weightKg}
                            onChange={(e) => onUpdateWeight(it.id, toNumber(e.target.value))}
                            className="w-12 border border-gray-200 rounded px-1 py-0.5 text-xs text-right"
                          />
                          <span>kg/pz</span>
                        </div>
                      </div>
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      {enabled && (
                        <div className="flex items-center gap-1">
                          <span className="text-gray-400 text-sm">€</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={client.pricing[it.id]}
                            onChange={(e) => onSetPrice(client.id, it.id, toNumber(e.target.value))}
                            className="w-16 border border-gray-300 rounded-lg px-2 py-1 text-sm text-right"
                          />
                        </div>
                      )}
                      {!confirmingDelete && (
                        <button
                          onClick={() => setConfirmDeleteItemId(it.id)}
                          className="text-gray-300 hover:text-rose-500"
                          title="Elimina tipologia dal catalogo"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                  {confirmingDelete && (
                    <div className="mt-2 bg-rose-50 border border-rose-200 rounded-lg p-2 flex items-center justify-between">
                      <span className="text-xs text-rose-600 font-medium">
                        Eliminare "{it.name}" dal catalogo per tutti i clienti?
                      </span>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          onClick={() => {
                            onDeleteCatalogItem(it.id);
                            setConfirmDeleteItemId(null);
                          }}
                          className="bg-rose-600 text-white text-xs font-semibold rounded-lg px-2.5 py-1"
                        >
                          Sì
                        </button>
                        <button
                          onClick={() => setConfirmDeleteItemId(null)}
                          className="border border-gray-300 text-xs font-semibold rounded-lg px-2.5 py-1"
                        >
                          No
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {addingItem === cat ? (
              <div className="border border-gray-200 rounded-xl p-3 mt-2">
                <input
                  autoFocus
                  placeholder="Nome capo"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm mb-2"
                />
                <div className="flex gap-2 mb-2">
                  <input
                    placeholder="Peso kg"
                    type="text"
                    inputMode="decimal"
                    value={newWeight}
                    onChange={(e) => setNewWeight(e.target.value)}
                    className="w-1/2 border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                  <input
                    placeholder="Prezzo €"
                    type="text"
                    inputMode="decimal"
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    className="w-1/2 border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => submitNewItem(cat)}
                    className="flex-1 bg-gray-900 text-white rounded-lg py-1.5 text-sm font-semibold"
                  >
                    Aggiungi
                  </button>
                  <button
                    onClick={() => setAddingItem(null)}
                    className="flex-1 border border-gray-300 rounded-lg py-1.5 text-sm font-semibold"
                  >
                    Annulla
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setAddingItem(cat)}
                className="text-sm font-semibold text-gray-600 flex items-center gap-1.5 mt-1"
              >
                <Plus size={14} /> Nuova tipologia in {cat.toLowerCase()}
              </button>
            )}
          </div>
        );
      })}

      <div className="mt-8 pt-6 border-t border-gray-100">
        {!confirmDeleteClient ? (
          <button
            onClick={() => setConfirmDeleteClient(true)}
            className="w-full border border-rose-200 text-rose-600 rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Trash2 size={14} /> Elimina cliente
          </button>
        ) : (
          <div className="border border-rose-200 rounded-xl p-3">
            <div className="text-sm text-rose-600 font-semibold mb-2">
              Eliminare definitivamente {client.name}? Verranno eliminati anche tutti i suoi ordini
              e lo storico. L'operazione non è reversibile.
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => onDeleteClient(client.id)}
                className="flex-1 bg-rose-600 text-white rounded-lg py-1.5 text-sm font-semibold"
              >
                Sì, elimina definitivamente
              </button>
              <button
                onClick={() => setConfirmDeleteClient(false)}
                className="flex-1 border border-gray-300 rounded-lg py-1.5 text-sm font-semibold"
              >
                Annulla
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ================= ORDINI / DASHBOARD (lato Lavanderia) =================
function ScheduleForm({ order, onConfirm, onCancel }) {
  const firstSlot = order.preferredSlots && order.preferredSlots[0];
  const [date, setDate] = useState(firstSlot ? firstSlot.date : addDaysISO(isoToday(), 2));
  const [time, setTime] = useState(firstSlot ? firstSlot.time : "10:00");
  return (
    <div className="mt-4 bg-gray-50 rounded-xl p-3">
      <div className="text-sm font-semibold text-gray-700 mb-2">Programma consegna</div>
      {order.preferredSlots && order.preferredSlots.length > 0 && (
        <div className="mb-3">
          <div className="text-xs text-gray-500 mb-1.5">Orari richiesti dal cliente:</div>
          <div className="flex flex-wrap gap-1.5">
            {order.preferredSlots.map((s, i) => (
              <button
                key={i}
                onClick={() => {
                  setDate(s.date);
                  setTime(s.time);
                }}
                className={`text-xs px-2.5 py-1 rounded-full border ${
                  date === s.date && time === s.time
                    ? "bg-gray-900 text-white border-gray-900"
                    : "border-gray-300 text-gray-700"
                }`}
              >
                {formatIT(s.date)} • {s.time}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="flex gap-2 mb-3">
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="flex-1 border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
        />
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="w-28 border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
        />
      </div>
      {scheduleChange(order.preferredSlots, date, time) && (
        <div className="mb-3 bg-amber-50 border border-amber-200 text-amber-700 text-xs rounded-lg p-2">
          ⚠️ {scheduleChange(order.preferredSlots, date, time) === "data e orario"
            ? "Data e orario diversi"
            : scheduleChange(order.preferredSlots, date, time) === "data"
            ? "Data diversa"
            : "Orario diverso"}{" "}
          da quanto richiesto dal cliente: il cliente riceverà un avviso con la modifica.
        </div>
      )}
      <div className="flex gap-2">
        <button
          onClick={() => onConfirm(order.id, date, time)}
          className="flex-1 bg-gray-900 text-white rounded-lg py-1.5 text-sm font-semibold"
        >
          Conferma
        </button>
        <button
          onClick={onCancel}
          className="flex-1 border border-gray-300 rounded-lg py-1.5 text-sm font-semibold"
        >
          Annulla
        </button>
      </div>
    </div>
  );
}

function ConfirmDeliverButton({ orderId, onConfirm, className }) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-xs text-gray-500 whitespace-nowrap">Sicuro?</span>
        <button
          onClick={() => onConfirm(orderId)}
          className="bg-rose-600 text-white text-xs font-semibold rounded-lg px-2.5 py-1.5"
        >
          Sì
        </button>
        <button
          onClick={() => setConfirming(false)}
          className="border border-gray-300 text-xs font-semibold rounded-lg px-2.5 py-1.5 text-gray-700"
        >
          No
        </button>
      </div>
    );
  }
  return (
    <button
      onClick={() => setConfirming(true)}
      className={
        className ||
        "border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-800 flex items-center gap-1 shrink-0"
      }
    >
      <Check size={12} /> Consegnato
    </button>
  );
}

// ---------- Ordini lavanderia: consegna in evidenza ----------
function deliveryInfo(order) {
  if ((order.status === "programmato" || order.status === "consegnato") && order.deliveryDate) {
    return {
      label: order.status === "consegnato" ? "Consegnato il" : "Consegna programmata",
      date: formatIT(order.deliveryDate),
      time: order.deliveryTime || "",
      extra: "",
    };
  }
  const slots = [...(order.preferredSlots || [])].sort((a, b) =>
    `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)
  );
  if (slots.length > 0) {
    return {
      label: "Consegna richiesta",
      date: formatIT(slots[0].date),
      time: formatSlotTime(slots[0].time),
      extra: slots.length > 1 ? `+${slots.length - 1} ${slots.length === 2 ? "altra fascia" : "altre fasce"}` : "",
    };
  }
  return { label: "Consegna", date: "Da programmare", time: "", extra: "" };
}

function DeliveryHighlight({ order, total, className = "" }) {
  const info = deliveryInfo(order);
  return (
    <div className={`flex items-center justify-between gap-3 bg-gray-50 rounded-xl px-3 py-2.5 ${className}`}>
      <div className="min-w-0">
        <div className="text-[11px] font-bold text-gray-400 uppercase">{info.label}</div>
        <div className="text-base font-bold text-gray-900">
          {info.date}
          {info.time && <span> • {info.time}</span>}
        </div>
        {info.extra && <div className="text-[11px] text-gray-400">{info.extra}</div>}
      </div>
      <div className="text-right shrink-0">
        <div className="text-[11px] font-bold text-gray-400 uppercase">Totale</div>
        <div className="text-base font-bold text-gray-900">€{Number(total || 0).toFixed(2)}</div>
      </div>
    </div>
  );
}

// Colore del bordo nelle liste ordini, stessa regola per lavanderia e cliente:
// blu = nuovo messaggio dall'altra parte, rosso = urgente (solo lavanderia),
// verde = consegna programmata (solo bordo), grigio = normale.
function orderListBorder(order, viewer) {
  const last = (order.messages || [])[(order.messages || []).length - 1];
  const otherSide = viewer === "staff" ? "client" : "staff";
  if (order.status !== "consegnato" && last && last.sender === otherSide) {
    return "border-blue-300 bg-blue-50/30";
  }
  if (viewer === "staff" && isUrgentOrder(order)) return "border-rose-300";
  if (order.status === "programmato") return "border-emerald-400";
  return "border-gray-200";
}

// Riga compatta per le liste ordini: solo data di consegna e struttura. Tocca per aprire i dettagli.
function OrderCompactRow({ order, fallbackName, onOpen, borderClass = "border-gray-200" }) {
  const info = deliveryInfo(order);
  return (
    <button
      onClick={() => onOpen(order.id)}
      className={`w-full text-left border rounded-2xl px-4 py-3 mb-3 flex items-center justify-between gap-3 ${borderClass}`}
    >
      <div className="min-w-0">
        <div className="text-[11px] font-bold text-gray-400 uppercase">
          <span className="text-gray-700">Ordine #{order.id}</span> • {info.label}
        </div>
        <div className="text-base font-bold text-gray-900">
          {info.date}
          {info.time && <span> • {info.time}</span>}
        </div>
        <div className="text-sm text-gray-600 truncate">📍 {order.addressLabel || fallbackName || "—"}</div>
      </div>
      <ChevronDown size={18} className="text-gray-400 -rotate-90 shrink-0" />
    </button>
  );
}

function CreatedDateFooter({ order, className = "" }) {
  if (!order.createdDate) return null;
  return (
    <div className={`text-[11px] text-gray-400 ${className}`}>
      Ordine creato il {formatIT(order.createdDate)}
    </div>
  );
}

// Pulsante "Segna come pronto" con stato di salvataggio ed eventuale errore visibile
function MarkReadyButton({ orderId, onMarkReady, className }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div>
      <button
        disabled={busy}
        onClick={async () => {
          setError("");
          setBusy(true);
          const res = await onMarkReady(orderId);
          setBusy(false);
          if (res && res.ok === false) setError(res.error || "Non è stato possibile aggiornare l'ordine.");
        }}
        className={className}
      >
        {busy ? "Salvataggio..." : "Segna come pronto"}
      </button>
      {error && <div className="text-xs text-rose-600 mt-1">{error}</div>}
    </div>
  );
}

function OrderRecentCard({ order, clientName, onOpenDetail }) {
  // Vista compatta: data di consegna + struttura. Tutte le azioni sono nei dettagli.
  return (
    <OrderCompactRow
      order={order}
      fallbackName={clientName}
      onOpen={onOpenDetail}
      borderClass={orderListBorder(order, "staff")}
    />
  );
}

function ReturnForm({ order, onSubmit, onCancel }) {
  const [itemName, setItemName] = useState(order.items[0]?.name || "");
  const [qty, setQty] = useState(1);
  const [amount, setAmount] = useState(order.items[0] ? order.items[0].price.toFixed(2) : "0");
  const [reason, setReason] = useState("lavaggio");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const REASONS = [
    { value: "lavaggio", label: "Lavaggio" },
    { value: "cliente", label: "Cliente" },
    { value: "qualita", label: "Qualità prodotto" },
    { value: "altro", label: "Altro" },
  ];

  const selectItem = (name) => {
    setItemName(name);
    const it = order.items.find((i) => i.name === name);
    if (it) setAmount((it.price * qty).toFixed(2));
  };

  const submit = async () => {
    setError("");
    const numQty = parseInt(qty, 10) || 1;
    const numAmount = toNumber(String(amount));
    if (!itemName || numQty <= 0 || numAmount < 0) {
      setError("Controlla i dati inseriti.");
      return;
    }
    setBusy(true);
    const res = await onSubmit({
      itemName,
      qty: numQty,
      amount: numAmount,
      reason,
      note: note.trim(),
    });
    setBusy(false);
    if (res && res.ok === false) setError(res.error);
  };

  return (
    <div className="border border-gray-200 rounded-xl p-3 mb-4">
      <div className="text-sm font-bold text-gray-900 mb-2">Segnala reso</div>
      {error && <div className="text-xs text-rose-600 mb-2">{error}</div>}
      <div className="text-xs font-semibold text-gray-500 mb-1">Capo</div>
      <select
        value={itemName}
        onChange={(e) => selectItem(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
      >
        {order.items.map((it) => (
          <option key={itemKey(it)} value={it.name}>
            {it.name}
          </option>
        ))}
      </select>
      <div className="flex gap-2 mb-2">
        <div className="flex-1">
          <div className="text-xs font-semibold text-gray-500 mb-1">Quantità</div>
          <input
            type="text"
            inputMode="numeric"
            value={qty}
            onChange={(e) => setQty(e.target.value.replace(/[^0-9]/g, ""))}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>
        <div className="flex-1">
          <div className="text-xs font-semibold text-gray-500 mb-1">Importo a credito €</div>
          <input
            type="text"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>
      </div>
      <div className="text-xs font-semibold text-gray-500 mb-1">Causale</div>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {REASONS.map((r) => (
          <button
            key={r.value}
            onClick={() => setReason(r.value)}
            className={`text-xs px-3 py-1.5 rounded-full border font-medium ${
              reason === r.value
                ? "bg-gray-900 text-white border-gray-900"
                : "border-gray-300 text-gray-700"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (facoltativo)"
        rows={2}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
      />
      <div className="flex gap-2">
        <button
          disabled={busy}
          onClick={submit}
          className="flex-1 bg-gray-900 disabled:bg-gray-300 text-white rounded-lg py-2 text-sm font-semibold"
        >
          Registra reso
        </button>
        <button
          onClick={onCancel}
          className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold"
        >
          Annulla
        </button>
      </div>
    </div>
  );
}

function EditReturnForm({ ret, onSubmit, onCancel }) {
  const [qty, setQty] = useState(ret.qty);
  const [amount, setAmount] = useState(ret.amount.toFixed(2));
  const [reason, setReason] = useState(ret.reason);
  const [note, setNote] = useState(ret.note || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const REASONS = [
    { value: "lavaggio", label: "Lavaggio" },
    { value: "cliente", label: "Cliente" },
    { value: "qualita", label: "Qualità prodotto" },
    { value: "altro", label: "Altro" },
  ];

  const submit = async () => {
    setError("");
    const numQty = parseInt(qty, 10) || 1;
    const numAmount = toNumber(String(amount));
    setBusy(true);
    const res = await onSubmit({ qty: numQty, amount: numAmount, reason, note: note.trim() });
    setBusy(false);
    if (res && res.ok === false) setError(res.error);
  };

  return (
    <div className="border border-gray-200 rounded-xl p-3 mt-2">
      <div className="text-sm font-bold text-gray-900 mb-2">Modifica reso — {ret.itemName}</div>
      {error && <div className="text-xs text-rose-600 mb-2">{error}</div>}
      <div className="flex gap-2 mb-2">
        <div className="flex-1">
          <div className="text-xs font-semibold text-gray-500 mb-1">Quantità</div>
          <input
            type="text"
            inputMode="numeric"
            value={qty}
            onChange={(e) => setQty(e.target.value.replace(/[^0-9]/g, ""))}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>
        <div className="flex-1">
          <div className="text-xs font-semibold text-gray-500 mb-1">Importo a credito €</div>
          <input
            type="text"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>
      </div>
      <div className="text-xs font-semibold text-gray-500 mb-1">Causale</div>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {REASONS.map((r) => (
          <button
            key={r.value}
            onClick={() => setReason(r.value)}
            className={`text-xs px-3 py-1.5 rounded-full border font-medium ${
              reason === r.value
                ? "bg-gray-900 text-white border-gray-900"
                : "border-gray-300 text-gray-700"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (facoltativo)"
        rows={2}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
      />
      <div className="flex gap-2">
        <button
          disabled={busy}
          onClick={submit}
          className="flex-1 bg-gray-900 disabled:bg-gray-300 text-white rounded-lg py-2 text-sm font-semibold"
        >
          Salva modifiche
        </button>
        <button
          onClick={onCancel}
          className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold"
        >
          Annulla
        </button>
      </div>
    </div>
  );
}

function OrderDetailAdminScreen({
  order,
  clientName,
  client,
  catalog,
  returns,
  onBack,
  onUpdateItems,
  onSetNote,
  onMarkReady,
  onSchedule,
  onMarkDelivered,
  onUnschedule,
  onDelete,
  onSendMessage,
  onCreateReturn,
  onUpdateReturn,
  onApplyCredit,
  onConfirmPayment,
}) {
  const [noteDraft, setNoteDraft] = useState(order.note || "");
  const [scheduling, setScheduling] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [draftItems, setDraftItems] = useState(() => order.items.map((it) => ({ ...it })));
  const [dirty, setDirty] = useState(false);
  const [savingItems, setSavingItems] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [selectedCredits, setSelectedCredits] = useState([]);
  const [paymentError, setPaymentError] = useState("");
  const [applyingCredit, setApplyingCredit] = useState(false);
  const urgent = isUrgentOrder(order);
  const isConsegnato = order.status === "consegnato";
  const availableCredits = (returns || []).filter((r) => r.clientId === order.clientId && !r.applied);
  const reportedOnThisOrder = (returns || []).filter((r) => r.orderId === order.id);
  const appliedToThisOrder = (returns || []).filter((r) => r.appliedOrderId === order.id);
  const [editingReturnId, setEditingReturnId] = useState(null);

  useEffect(() => {
    setDraftItems(order.items.map((it) => ({ ...it })));
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id]);

  const setDraftQty = (key, newQty) => {
    setDraftItems((items) =>
      items.map((it) => (itemKey(it) === key ? { ...it, qty: Math.max(0, newQty) } : it))
    );
    setDirty(true);
  };
  // Pezzo creato solo per questo ordine (non entra nel listino)
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const [customWeight, setCustomWeight] = useState("");
  const [customQty, setCustomQty] = useState(1);
  const [customError, setCustomError] = useState("");
  const addCustomItem = () => {
    const name = customName.trim();
    const price = toNumber(customPrice);
    const weight = toNumber(customWeight);
    if (!name) return setCustomError("Scrivi il nome del pezzo.");
    if (!(price >= 0) || customPrice.trim() === "") return setCustomError("Indica il prezzo per pezzo.");
    if (!(weight > 0)) return setCustomError("Indica il peso approssimativo (es. 0,5).");
    if (draftItems.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
      return setCustomError("C'è già un pezzo con questo nome nell'ordine.");
    }
    setDraftItems((items) => [
      ...items,
      { itemId: null, customKey: `new-${Date.now()}`, name, qty: Math.max(1, customQty), price, weightKg: weight },
    ]);
    setCustomName("");
    setCustomPrice("");
    setCustomWeight("");
    setCustomQty(1);
    setCustomError("");
    setDirty(true);
    setAddingItem(false);
  };

  const addDraftItem = (catalogItem) => {
    setDraftItems((items) => [
      ...items,
      { itemId: catalogItem.id, name: catalogItem.name, qty: 1, price: client.pricing[catalogItem.id] },
    ]);
    setDirty(true);
    setAddingItem(false);
  };

  const [itemsError, setItemsError] = useState("");
  const saveItems = async () => {
    setSavingItems(true);
    setItemsError("");
    const res = await onUpdateItems(order.id, draftItems);
    setSavingItems(false);
    if (res && res.ok === false) {
      setItemsError(res.error || "Non è stato possibile salvare i pezzi.");
      return;
    }
    setDraftItems((items) => items.filter((it) => it.qty > 0));
    setDirty(false);
  };

  const draftTotal = draftItems.reduce((s, it) => s + it.qty * it.price, 0);
  const availableToAdd = client
    ? catalog.filter(
        (it) => client.pricing[it.id] !== undefined && !draftItems.some((d) => d.itemId === it.id)
      )
    : [];

  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader title={`Ordine #${order.id}`} subtitle={clientName} onBack={onBack} />

      {order.addressSnapshot && (
        <div className="border border-gray-200 rounded-xl px-4 py-3 mb-5">
          <div className="text-xs font-bold text-gray-400 uppercase mb-1">Consegna presso</div>
          <div className="text-sm font-semibold text-gray-900">{order.addressLabel}</div>
          <div className="text-sm text-gray-600">{order.addressSnapshot}</div>
          <div className="text-xs text-gray-400 mt-0.5">
            {[
              order.addressFloor && `Piano ${order.addressFloor}`,
              order.addressUnit && `Interno ${order.addressUnit}`,
              order.addressIntercom && `Citofono: ${order.addressIntercom}`,
            ]
              .filter(Boolean)
              .join(" • ")}
          </div>
          {order.addressNotes && (
            <div className="text-xs text-gray-400 mt-1">{order.addressNotes}</div>
          )}
        </div>
      )}

      {order.deliveryFee > 0 && (
        <div className="text-xs text-gray-400 -mt-3 mb-5">
          Include un costo di consegna di €{order.deliveryFee.toFixed(2)}
        </div>
      )}

      <div className="flex items-center gap-3 mb-5 flex-wrap">
        <StatusDot status={order.status} />
        {urgent && (
          <span className="bg-rose-600 text-white text-[11px] font-bold px-2 py-1 rounded-full">
            URGENTE
          </span>
        )}
      </div>

      <DeliveryHighlight order={order} total={order.total} className="mb-5" />

      {order.preferredSlots && order.preferredSlots.length > 0 && (
        <div className="-mt-3 mb-5">
          <RequestedSlotsBox order={order} title="Data e orario richiesti dal cliente" />
        </div>
      )}

      <div className="font-bold text-gray-900 mb-3">Capi ordinati</div>
      <div className="border border-gray-200 rounded-2xl divide-y divide-gray-100 mb-2">
        {draftItems.map((it) => (
          <div
            key={itemKey(it)}
            className={`flex items-center justify-between px-4 py-3 ${it.qty === 0 ? "opacity-40" : ""}`}
          >
            <div className="min-w-0">
              <div className="text-sm font-medium text-gray-900 truncate">{it.name}</div>
              <div className="text-xs text-gray-400">
                €{it.price.toFixed(2)}/pezzo
                {!it.itemId && (
                  <span className="ml-1.5 text-[10px] font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded-full px-1.5 py-px">
                    solo questo ordine{it.weightKg ? ` • ~${String(it.weightKg).replace(".", ",")} kg` : ""}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setDraftQty(itemKey(it), it.qty - 1)}
                className="w-8 h-8 border border-gray-300 rounded-lg flex items-center justify-center"
              >
                <Minus size={14} />
              </button>
              <span className="w-6 text-center font-semibold text-sm">{it.qty}</span>
              <button
                onClick={() => setDraftQty(itemKey(it), it.qty + 1)}
                className="w-8 h-8 border border-gray-300 rounded-lg flex items-center justify-center"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        ))}
        {reportedOnThisOrder.map((r) => (
          <div key={r.id} className="flex items-center justify-between px-4 py-3 bg-rose-50/40">
            <div className="min-w-0">
              <div className="text-sm font-medium text-rose-700 truncate">↩ Reso: {r.itemName}</div>
              <div className="text-xs text-rose-400">{REASON_LABELS[r.reason] || r.reason}</div>
            </div>
            <span className="text-sm font-semibold text-rose-700 shrink-0">
              -{r.qty}× (-€{r.amount.toFixed(2)})
            </span>
          </div>
        ))}
        {draftItems.length === 0 && reportedOnThisOrder.length === 0 && (
          <div className="px-4 py-6 text-center text-sm text-gray-400">
            Nessun capo in questo ordine.
          </div>
        )}
      </div>

      {itemsError && <div className="text-xs text-rose-600 mb-2">{itemsError}</div>}
      {client &&
        (addingItem ? (
          <div className="border border-gray-200 rounded-xl p-3 mb-4">
            <div className="text-xs font-semibold text-gray-500 mb-2">
              Scegli un prodotto dal listino del cliente
            </div>
            {availableToAdd.length === 0 ? (
              <p className="text-xs text-gray-400 mb-2">
                Tutti i prodotti del listino sono già in questo ordine.
              </p>
            ) : (
              <div className="divide-y divide-gray-100 mb-2">
                {availableToAdd.map((it) => (
                  <button
                    key={it.id}
                    onClick={() => addDraftItem(it)}
                    className="w-full flex items-center justify-between py-2 text-sm text-left"
                  >
                    <span>
                      {CATEGORY_ICON[it.category]} {it.name}
                    </span>
                    <span className="text-gray-400">€{client.pricing[it.id].toFixed(2)}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="border-t border-gray-100 pt-3 mt-1 mb-2">
              <div className="text-xs font-semibold text-gray-500 mb-1">Oppure crea un pezzo nuovo</div>
              <p className="text-[11px] text-gray-400 mb-2">
                Resta solo in questo ordine: non viene aggiunto al listino del cliente.
              </p>
              <input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Nome (es. Copripiumino a fiori)"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-base sm:text-sm mb-2"
              />
              <div className="grid grid-cols-3 gap-2 mb-2">
                <label className="text-[11px] text-gray-500">
                  Prezzo €/pz
                  <input
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    inputMode="decimal"
                    placeholder="0,00"
                    className="w-full border border-gray-300 rounded-lg px-2 py-2 text-base sm:text-sm mt-0.5"
                  />
                </label>
                <label className="text-[11px] text-gray-500">
                  Peso kg/pz
                  <input
                    value={customWeight}
                    onChange={(e) => setCustomWeight(e.target.value)}
                    inputMode="decimal"
                    placeholder="0,5"
                    className="w-full border border-gray-300 rounded-lg px-2 py-2 text-base sm:text-sm mt-0.5"
                  />
                </label>
                <label className="text-[11px] text-gray-500">
                  Quantità
                  <input
                    type="number"
                    min="1"
                    value={customQty}
                    onChange={(e) => setCustomQty(parseInt(e.target.value, 10) || 1)}
                    className="w-full border border-gray-300 rounded-lg px-2 py-2 text-base sm:text-sm mt-0.5"
                  />
                </label>
              </div>
              {customError && <div className="text-xs text-rose-600 mb-2">{customError}</div>}
              <button
                onClick={addCustomItem}
                className="w-full bg-gray-900 text-white rounded-lg py-2 text-sm font-semibold"
              >
                Aggiungi all'ordine
              </button>
            </div>
            <button
              onClick={() => setAddingItem(false)}
              className="text-xs font-semibold text-gray-500"
            >
              Chiudi
            </button>
          </div>
        ) : (
          <button
            onClick={() => setAddingItem(true)}
            className="w-full border border-dashed border-gray-300 text-gray-700 rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2 mb-4"
          >
            <Plus size={14} /> Aggiungi prodotto
          </button>
        ))}

      <div className="flex items-center justify-between px-1 mb-4">
        <span className="font-semibold text-gray-700">Totale</span>
        <span className="font-bold text-xl text-gray-900">€{draftTotal.toFixed(2)}</span>
      </div>

      {dirty && (
        <button
          disabled={savingItems}
          onClick={saveItems}
          className="w-full bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-2.5 text-sm font-bold mb-6"
        >
          {savingItems ? "Salvataggio..." : "Salva modifiche ai capi"}
        </button>
      )}

      <div className="font-bold text-gray-900 mb-2">Note</div>
      <textarea
        value={noteDraft}
        onChange={(e) => setNoteDraft(e.target.value)}
        onBlur={() => onSetNote(order.id, noteDraft)}
        placeholder="Aggiungi note interne su questo ordine..."
        rows={4}
        className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm mb-6"
      />

      {reportedOnThisOrder.length > 0 && (
        <div className="border border-gray-200 rounded-xl p-3 mb-6">
          <div className="text-sm font-bold text-gray-900 mb-2">Resi segnalati su questo ordine</div>
          {reportedOnThisOrder.map((r) => (
            <div key={r.id} className="border-t border-gray-100 pt-2 mt-2 first:border-0 first:pt-0 first:mt-0">
              <div className="flex items-center justify-between">
                <div className="text-sm text-gray-700">
                  {r.qty}× {r.itemName} — €{r.amount.toFixed(2)} ({REASON_LABELS[r.reason] || r.reason})
                  {r.applied && <span className="text-emerald-600 font-medium"> · applicato</span>}
                </div>
                <button
                  onClick={() => setEditingReturnId(editingReturnId === r.id ? null : r.id)}
                  className="text-xs font-semibold text-gray-500 underline shrink-0 ml-2"
                >
                  Modifica
                </button>
              </div>
              {r.note && <div className="text-xs text-gray-400 mt-0.5">{r.note}</div>}
              {editingReturnId === r.id && (
                <EditReturnForm
                  ret={r}
                  onSubmit={async (fields) => {
                    const res = await onUpdateReturn(r.id, fields);
                    if (res && res.ok !== false) setEditingReturnId(null);
                    return res;
                  }}
                  onCancel={() => setEditingReturnId(null)}
                />
              )}
            </div>
          ))}
        </div>
      )}

      {appliedToThisOrder.length > 0 && (
        <div className="border border-emerald-200 bg-emerald-50 rounded-xl p-3 mb-6">
          <div className="text-sm font-bold text-emerald-800 mb-2">
            Credito reso applicato a questo ordine
          </div>
          {appliedToThisOrder.map((r) => (
            <div key={r.id} className="text-sm text-emerald-800 py-0.5">
              -€{r.amount.toFixed(2)} su {r.qty}× {r.itemName} ({REASON_LABELS[r.reason] || r.reason})
            </div>
          ))}
        </div>
      )}

      {availableCredits.length > 0 && (
        <div className="border border-emerald-200 bg-emerald-50 rounded-xl p-3 mb-6">
          <div className="text-sm font-bold text-emerald-800 mb-2">
            Crediti resi disponibili per questo cliente
          </div>
          {availableCredits.map((r) => (
            <label key={r.id} className="flex items-center gap-2 py-1 text-sm text-emerald-800">
              <input
                type="checkbox"
                checked={selectedCredits.includes(r.id)}
                onChange={(e) =>
                  setSelectedCredits((ids) =>
                    e.target.checked ? [...ids, r.id] : ids.filter((id) => id !== r.id)
                  )
                }
                className="w-4 h-4"
              />
              {r.qty}× {r.itemName} — €{r.amount.toFixed(2)} ({REASON_LABELS[r.reason] || r.reason})
            </label>
          ))}
          <button
            disabled={selectedCredits.length === 0 || applyingCredit}
            onClick={async () => {
              setApplyingCredit(true);
              await onApplyCredit(selectedCredits, order.id);
              setSelectedCredits([]);
              setApplyingCredit(false);
            }}
            className="w-full bg-emerald-700 disabled:bg-emerald-300 text-white rounded-lg py-2 text-sm font-semibold mt-2"
          >
            Applica credito selezionato a questo ordine
          </button>
        </div>
      )}

      {isConsegnato && (
        <div className="border border-gray-200 rounded-xl p-3 mb-6">
          <div className="text-sm font-bold text-gray-900 mb-2">Stato pagamento</div>
          <div className="text-xs text-gray-400 mb-2">
            Metodo: {order.paymentMethod === "carta" ? "Carta" : "Contanti"}
          </div>
          {order.paymentMethod === "carta" && (
            <div className="mb-3">
              <div className="text-sm text-gray-700">Totale servizi: €{order.total.toFixed(2)}</div>
              <div className="text-xs text-gray-400">IVA 22%: €{(order.total * 0.22).toFixed(2)}</div>
              <div className="text-sm font-bold text-gray-900 mt-0.5">
                Totale: €{(order.total * 1.22).toFixed(2)}
              </div>
            </div>
          )}
          {order.paymentStatus === "saldato" ? (
            <div className="text-sm text-emerald-600 font-medium">✔ Saldato</div>
          ) : (
            <>
              <div className="text-sm text-gray-500 mb-2">Ancora da saldare.</div>
              {paymentError && (
                <div className="text-xs text-rose-600 mb-2">{paymentError}</div>
              )}
              <button
                onClick={async () => {
                  setPaymentError("");
                  const res = await onConfirmPayment(order.id);
                  if (res && res.ok === false) setPaymentError(res.error);
                }}
                className="w-full border border-gray-300 rounded-lg py-2 text-sm font-semibold text-gray-800"
              >
                Segna come saldato
              </button>
            </>
          )}
        </div>
      )}

      {isConsegnato && (
        <div className="mb-6">
          {!showReturnForm ? (
            <button
              onClick={() => setShowReturnForm(true)}
              className="w-full border border-dashed border-gray-300 text-gray-700 rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Plus size={14} /> Segnala reso
            </button>
          ) : (
            <ReturnForm
              order={order}
              onSubmit={async (fields) => {
                const res = await onCreateReturn({
                  clientId: order.clientId,
                  orderId: order.id,
                  ...fields,
                });
                if (res && res.ok !== false) setShowReturnForm(false);
                return res;
              }}
              onCancel={() => setShowReturnForm(false)}
            />
          )}
        </div>
      )}

      <OrderChat order={order} sender="staff" onSend={onSendMessage} readOnly={isConsegnato} />

      <div className="mt-6" />

      {order.status === "nuovo" && (
        <div className="mb-3">
          <MarkReadyButton
            orderId={order.id}
            onMarkReady={onMarkReady}
            className="w-full border border-gray-300 rounded-xl py-2.5 text-sm font-semibold text-gray-800 disabled:opacity-50"
          />
        </div>
      )}

      {order.status === "pronto" && onSchedule && (
        <div className="mb-3">
          {!scheduling ? (
            <button
              onClick={() => setScheduling(true)}
              className="w-full border border-gray-300 rounded-xl py-2.5 text-sm font-semibold text-gray-800"
            >
              Programma consegna
            </button>
          ) : (
            <ScheduleForm
              order={order}
              onConfirm={(id, date, time) => {
                onSchedule(id, date, time);
                setScheduling(false);
              }}
              onCancel={() => setScheduling(false)}
            />
          )}
        </div>
      )}

      {order.status === "programmato" && onMarkDelivered && (
        <div className="mb-3 flex justify-center">
          <ConfirmDeliverButton
            orderId={order.id}
            onConfirm={onMarkDelivered}
            className="w-full border border-gray-300 rounded-xl py-2.5 text-sm font-semibold text-gray-800 flex items-center justify-center gap-1"
          />
        </div>
      )}

      {order.status === "programmato" && (
        <button
          onClick={() => onUnschedule(order.id)}
          className="w-full border border-gray-300 rounded-xl py-2.5 text-sm font-semibold text-gray-800 mb-3"
        >
          Annulla programmazione (torna tra i pronti)
        </button>
      )}

      {!confirmingDelete ? (
        <button
          onClick={() => setConfirmingDelete(true)}
          className="w-full border border-rose-200 text-rose-600 rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Trash2 size={14} /> Elimina ordine definitivamente
        </button>
      ) : (
        <div className="border border-rose-200 rounded-xl p-3">
          <div className="text-sm text-rose-600 font-semibold mb-2">
            Sei sicuro? L'operazione non è reversibile.
          </div>
          {deleteError && (
            <div className="text-xs text-rose-600 mb-2">{deleteError}</div>
          )}
          <div className="flex gap-2">
            <button
              disabled={deleting}
              onClick={async () => {
                setDeleteError("");
                setDeleting(true);
                const res = await onDelete(order.id);
                setDeleting(false);
                if (res && res.ok === false) setDeleteError(res.error);
              }}
              className="flex-1 bg-rose-600 disabled:bg-rose-300 text-white rounded-lg py-1.5 text-sm font-semibold"
            >
              {deleting ? "Eliminazione..." : "Sì, elimina"}
            </button>
            <button
              onClick={() => setConfirmingDelete(false)}
              className="flex-1 border border-gray-300 rounded-lg py-1.5 text-sm font-semibold"
            >
              Annulla
            </button>
          </div>
        </div>
      )}
      <CreatedDateFooter order={order} className="mt-6 text-center" />
    </div>
  );
}

function DashboardScreen({
  orders,
  clients,
  returns,
  onSchedule,
  onMarkReady,
  onMarkDelivered,
  onGoArchive,
  onOpenDetail,
  onNewOrder,
  onLogout,
  onMarkReturnSeen,
}) {
  const clientName = (id) => getClientName(clients, id);
  const today = isoToday();
  const recenti = orders
    .filter((o) => o.status !== "consegnato")
    .sort((a, b) => {
      const da = dueMs(a);
      const db = dueMs(b);
      if (da !== db) return da - db;
      return a.createdDate.localeCompare(b.createdDate) || a.id - b.id;
    });
  const urgentPending = recenti.filter(isUrgentOrder).length;
  const pendingMessages = orders.filter(hasClientMessage);
  const pendingReturns = (returns || []).filter((r) => !r.staffSeen);
  const clientNameForReturn = (id) => clients.find((c) => c.id === id)?.name || "—";

  return (
    <div className="px-6 pt-5">
      <div className="flex justify-center mb-4">
        <img src="/logo.png" alt="LavaBNB" className="h-7" />
      </div>
      <div className="flex items-start justify-between">
        <ScreenHeader title="Dashboard Lavanderia" subtitle="Gestisci tutti gli ordini e comunicazioni" />
        <button
          onClick={onLogout}
          className="text-xs font-semibold text-gray-400 flex items-center gap-1 shrink-0 mt-1"
        >
          <LogOut size={13} /> Esci
        </button>
      </div>

      <button
        onClick={onNewOrder}
        className="w-full border border-dashed border-gray-300 text-gray-700 rounded-xl py-3 font-semibold flex items-center justify-center gap-2 mb-5"
      >
        <Plus size={16} /> Nuovo Ordine per un cliente
      </button>

      <div className="border border-gray-200 rounded-2xl pb-2 mb-5">
        <CalendarioScreen embedded orders={orders} clients={clients} onMarkDelivered={onMarkDelivered} onOpenDetail={onOpenDetail} />
      </div>

      {pendingMessages.length > 0 && (
        <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4 mb-5">
          <div className="flex items-center gap-2 text-blue-700 font-semibold mb-2">
            <MessageSquare size={16} /> Nuovi messaggi dai clienti
          </div>
          {pendingMessages.map((o) => {
            const msgs = o.messages || [];
            const last = msgs[msgs.length - 1];
            return (
              <div
                key={o.id}
                className="py-1.5 border-t border-blue-100 first:border-0"
              >
                <div className="text-sm text-blue-800 min-w-0">
                  <div className="font-semibold truncate">
                    {clientName(o.clientId)} — Ordine #{o.id}
                  </div>
                  {last && <div className="text-xs text-blue-600 truncate">{last.message}</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pendingReturns.length > 0 && (
        <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4 mb-5">
          <div className="flex items-center gap-2 text-amber-700 font-semibold mb-2">
            <Bell size={16} /> Resi segnalati dai clienti
          </div>
          {pendingReturns.map((r) => (
            <div key={r.id} className="flex items-center justify-between py-1.5 text-sm text-amber-700">
              <span>
                {clientNameForReturn(r.clientId)}: {r.qty}× {r.itemName} (-€{r.amount.toFixed(2)})
              </span>
              <button
                onClick={() => onMarkReturnSeen(r.id)}
                className="hover:bg-amber-100 rounded-full p-1 shrink-0 ml-2"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {urgentPending > 0 && (
        <div className="bg-rose-50 border border-rose-100 rounded-2xl p-4 mb-5">
          <div className="flex items-center gap-2 text-rose-600 font-semibold">
            <Bell size={16} /> Attenzione Richiesta
          </div>
          <div className="text-rose-500 text-sm mt-1">
            {urgentPending} ordini urgenti: mancano meno di 48h dall'orario richiesto e non sono
            ancora programmati
          </div>
        </div>
      )}

      <div className="flex items-center justify-between mb-3">
        <h3 className="text-lg font-bold text-gray-900">Ordini Recenti</h3>
        <button
          onClick={onGoArchive}
          className="flex items-center gap-1.5 text-sm font-semibold text-gray-600"
        >
          <Clock size={16} /> Tutti
        </button>
      </div>
      <p className="text-xs text-gray-400 mb-3">
        Restano qui finché non vengono consegnati, ordinati per data di consegna
      </p>

      {recenti.length === 0 && (
        <p className="text-gray-400 text-sm py-8 text-center">
          Nessun ordine da lavorare al momento.
        </p>
      )}
      {recenti.map((o) => (
        <OrderRecentCard
          key={o.id}
          order={o}
          clientName={clientName(o.clientId)}
          onMarkReady={onMarkReady}
          onSchedule={onSchedule}
          onMarkDelivered={onMarkDelivered}
          onOpenDetail={onOpenDetail}
        />
      ))}
    </div>
  );
}

function AdminNewOrderScreen({ clients, catalog, returns, addresses, onAddAddress, onBack, onCreate, initial }) {
  const eligibleClients = clients.filter((c) => Object.keys(c.pricing).length > 0);
  const [clientId, setClientId] = useState(initial?.clientId ?? eligibleClients[0]?.id ?? "");
  // Ordine precompilato (es. consegna kit programmata dal servizio pulizie): si applica una volta, dopo il cliente
  const initialApplied = useRef(false);
  const [category, setCategory] = useState("");
  const [qty, setQty] = useState({});
  const [scheduleNow, setScheduleNow] = useState(false);
  const [date, setDate] = useState(addDaysISO(isoToday(), 1));
  const [time, setTime] = useState("10:00");
  const [selectedReturnIds, setSelectedReturnIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [addingAddress, setAddingAddress] = useState(false);
  const [showTotals, setShowTotals] = useState(false);

  const client = clients.find((c) => c.id === clientId);
  const availableReturns = (returns || []).filter((r) => r.clientId === clientId && !r.applied);
  const selectedReturnsTotal = availableReturns
    .filter((r) => selectedReturnIds.includes(r.id))
    .reduce((s, r) => s + r.amount, 0);
  const clientAddresses = (addresses || []).filter((a) => a.clientId === clientId);
  const categories = client
    ? CATEGORY_ORDER.filter((cat) =>
        catalog.some((it) => it.category === cat && client.pricing[it.id] !== undefined)
      )
    : [];

  useEffect(() => {
    if (categories.length > 0 && !categories.includes(category)) {
      setCategory(categories[0]);
    }
    setQty({});
    setSelectedReturnIds([]);
    const clientAddrs = (addresses || []).filter((a) => a.clientId === clientId);
    setSelectedAddressId(clientAddrs.find((a) => a.isDefault)?.id || clientAddrs[0]?.id || null);
    setAddingAddress(clientAddrs.length === 0);
    if (initial && !initialApplied.current && clientId === initial.clientId) {
      initialApplied.current = true;
      const cl = clients.find((c) => c.id === clientId);
      const q0 = {};
      Object.entries(initial.items || {}).forEach(([id, n]) => {
        const it = catalog.find((x) => String(x.id) === String(id));
        if (it && cl && cl.pricing[it.id] !== undefined) q0[it.id] = Number(n) || 0;
      });
      setQty(q0);
      if (initial.date) { setScheduleNow(true); setDate(initial.date); }
      const a = clientAddrs.find((x) => String(x.id) === String(initial.addressId));
      if (a) setSelectedAddressId(a.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  if (eligibleClients.length === 0) {
    return (
      <div className="px-6 pt-5">
        <ScreenHeader title="Nuovo Ordine" onBack={onBack} />
        <p className="text-gray-400 text-sm py-8 text-center">
          Nessun cliente ha ancora un listino configurato. Vai su Clienti per crearne uno prima.
        </p>
      </div>
    );
  }

  const items = client
    ? catalog.filter((it) => it.category === category && client.pricing[it.id] !== undefined)
    : [];
  const allEnabled = client ? catalog.filter((it) => client.pricing[it.id] !== undefined) : [];
  const total = allEnabled.reduce((s, it) => s + (qty[it.id] || 0) * client.pricing[it.id], 0);
  const itemCount = Object.values(qty).reduce((a, b) => a + b, 0);
  const setItemQtyTo = (id, n) => setQty((q) => ({ ...q, [id]: Math.max(0, n) }));

  return (
    <div className="flex flex-col h-full">
      <div className="px-6 pt-4">
        <CompactHeader title="Nuovo ordine" onBack={onBack} />
        <div className="grid grid-cols-2 gap-2 mb-2">
          <label className="min-w-0">
            <span className="block text-[11px] font-semibold text-gray-500 mb-0.5">Cliente</span>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm bg-white"
            >
              {eligibleClients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {!addingAddress && (
            <label className="min-w-0">
              <span className="flex items-center justify-between text-[11px] font-semibold text-gray-500 mb-0.5">
                Consegna presso
                <button type="button" onClick={() => setAddingAddress(true)} className="underline">+ nuova</button>
              </span>
              <select
                value={selectedAddressId || ""}
                onChange={(e) => setSelectedAddressId(Number(e.target.value))}
                className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm bg-white"
              >
                {clientAddresses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="mb-2">
          {addingAddress && (
            <AddressForm
              initial={null}
              onSave={async (fields) => {
                const res = await onAddAddress(clientId, fields);
                if (res && res.ok !== false) setAddingAddress(false);
                return res;
              }}
              onCancel={() => clientAddresses.length > 0 && setAddingAddress(false)}
            />
          )}
        </div>
      </div>

      <div className="px-6 flex gap-1 border-b border-gray-100 overflow-x-auto no-scrollbar">
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap mb-2 ${
              category === c ? "bg-gray-900 text-white" : "text-gray-500"
            }`}
          >
            <span>{CATEGORY_ICON[c]}</span>
            {c}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-3">
        {items.map((item) => (
          <OrderItemRow
            key={item.id}
            item={item}
            price={client.pricing[item.id]}
            qty={qty[item.id] || 0}
            onChange={(n) => setItemQtyTo(item.id, n)}
          />
        ))}

        <label className="flex items-center gap-2 mt-2 mb-3 select-none">
          <input
            type="checkbox"
            checked={scheduleNow}
            onChange={(e) => setScheduleNow(e.target.checked)}
            className="w-4 h-4 accent-gray-900"
          />
          <span className="text-sm text-gray-700">Programma subito la consegna</span>
        </label>
        {scheduleNow && (
          <div className="flex gap-2 mb-4">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="flex-1 border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
            />
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-28 border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
            />
          </div>
        )}
      </div>

      {availableReturns.length > 0 && (
        <div className="px-6 pb-4">
          <div className="border border-emerald-200 bg-emerald-50 rounded-2xl p-4">
            <div className="font-bold text-emerald-800 mb-2">Resi disponibili per questo cliente</div>
            {availableReturns.map((r) => (
              <label key={r.id} className="flex items-center gap-2 py-1.5 text-sm text-emerald-800">
                <input
                  type="checkbox"
                  checked={selectedReturnIds.includes(r.id)}
                  onChange={(e) =>
                    setSelectedReturnIds((ids) =>
                      e.target.checked ? [...ids, r.id] : ids.filter((id) => id !== r.id)
                    )
                  }
                  className="w-4 h-4"
                />
                {r.qty}× {r.itemName} — €{r.amount.toFixed(2)} ({REASON_LABELS[r.reason] || r.reason})
              </label>
            ))}
            {selectedReturnIds.length > 0 && (
              <div className="flex items-center justify-between mt-2 pt-2 border-t border-emerald-200 text-sm font-bold text-emerald-800">
                <span>Credito selezionato</span>
                <span>€{selectedReturnsTotal.toFixed(2)}</span>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="px-6 pb-4 pt-2 border-t border-gray-100">
        <button onClick={() => setShowTotals((v) => !v)} className="w-full flex items-center justify-between text-sm mb-2">
          <span className="text-gray-600">{itemCount} capi · <span className="underline">{showTotals ? "nascondi dettagli" : "dettagli"}</span></span>
          <span className="font-bold text-gray-900">
            Totale €
            {Math.max(0, total + (client.deliveryEnabled ? client.deliveryFee : 0) - selectedReturnsTotal).toFixed(2)}
          </span>
        </button>
        {showTotals && (
        <div className="bg-gray-50 rounded-xl px-3 py-2 mb-2">
        <div className="flex items-center justify-between mb-2 text-xs">
          <span className="text-gray-500">Consegna</span>
          {client.deliveryEnabled ? (
            <span className="font-semibold text-emerald-600">Attiva (€{client.deliveryFee.toFixed(2)})</span>
          ) : (
            <span className="font-semibold text-gray-400">Non prevista</span>
          )}
        </div>
        <div className="flex items-center justify-between mb-1 text-sm text-gray-600">
          <span>{itemCount} capi selezionati</span>
          <span className="text-gray-900">€{total.toFixed(2)}</span>
        </div>
        {client.deliveryEnabled && (
          <div className="flex items-center justify-between mb-1 text-sm text-gray-600">
            <span>Costo di consegna</span>
            <span className="text-gray-900">€{client.deliveryFee.toFixed(2)}</span>
          </div>
        )}
        <div className="flex items-center justify-between mb-1 text-sm text-gray-600">
          <span>Imponibile</span>
          <span className="text-gray-900">
            €{(total + (client.deliveryEnabled ? client.deliveryFee : 0)).toFixed(2)}
          </span>
        </div>
        {client.paymentMethod === "carta" && (
          <div className="flex items-center justify-between mb-1 text-sm text-gray-600">
            <span>IVA 22% (informativa)</span>
            <span className="text-gray-900">
              €{((total + (client.deliveryEnabled ? client.deliveryFee : 0)) * 0.22).toFixed(2)}
            </span>
          </div>
        )}
        {selectedReturnIds.length > 0 && (
          <div className="flex items-center justify-between mb-1 text-sm text-emerald-700">
            <span>Credito applicato</span>
            <span className="font-semibold">
              -€{Math.min(total + (client.deliveryEnabled ? client.deliveryFee : 0), selectedReturnsTotal).toFixed(2)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between mb-1 text-sm font-bold text-gray-900">
          <span>Totale finale</span>
          <span>
            €
            {Math.max(
              0,
              total + (client.deliveryEnabled ? client.deliveryFee : 0) - selectedReturnsTotal
            ).toFixed(2)}
          </span>
        </div>
        {client.paymentMethod === "carta" && (
          <div className="text-xs text-gray-400 text-right mb-2">
            Totale con IVA: €
            {(
              Math.max(0, total + (client.deliveryEnabled ? client.deliveryFee : 0) - selectedReturnsTotal) *
              1.22
            ).toFixed(2)}
          </div>
        )}
        </div>
        )}
        {submitError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-600 text-sm rounded-xl px-3 py-2 mb-2">
            {submitError}
          </div>
        )}
        <button
          disabled={itemCount === 0 || !clientId || !selectedAddressId || submitting}
          onClick={async () => {
            setSubmitError("");
            setSubmitting(true);
            const orderItems = allEnabled
              .filter((it) => (qty[it.id] || 0) > 0)
              .map((it) => ({
                itemId: it.id,
                name: it.name,
                qty: qty[it.id],
                price: client.pricing[it.id],
              }));
            const res = await onCreate({
              clientId,
              items: orderItems,
              total,
              deliveryDate: scheduleNow ? date : null,
              deliveryTime: scheduleNow ? time : null,
              paymentMethod: client.paymentMethod,
              returnIds: selectedReturnIds,
              address: clientAddresses.find((a) => a.id === selectedAddressId) || null,
              deliveryFee: client.deliveryEnabled ? client.deliveryFee : 0,
            });
            setSubmitting(false);
            if (res && res.ok === false) {
              setSubmitError(res.error || "Non è stato possibile creare l'ordine. Riprova.");
            }
          }}
          className="w-full bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-2.5 font-bold"
        >
          {submitting ? "Creazione in corso..." : "Crea Ordine"}
        </button>
      </div>
    </div>
  );
}

function ArchivioScreen({ orders, clients, onBack, onOpenDetail }) {
  const clientName = (id) => getClientName(clients, id);
  const [query, setQuery] = useState("");
  const consegnati = orders
    .filter((o) => o.status === "consegnato")
    .filter((o) => {
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      return String(o.id).includes(q) || clientName(o.clientId).toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const da = `${a.deliveryDate}T${a.deliveryTime || "00:00"}`;
      const db = `${b.deliveryDate}T${b.deliveryTime || "00:00"}`;
      return db.localeCompare(da);
    });

  return (
    <div className="px-6 pt-5">
      <ScreenHeader title="Tutti" subtitle="Consegne già effettuate, per data e ora" onBack={onBack} />
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Cerca per numero ordine o cliente..."
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-4"
      />
      {consegnati.length === 0 && (
        <p className="text-gray-400 text-sm py-8 text-center">
          {query.trim() ? "Nessun ordine trovato." : "Nessuna consegna archiviata ancora."}
        </p>
      )}
      {consegnati.map((o) => (
        <div
          key={o.id}
          className={`border rounded-2xl p-5 mb-4 ${hasClientMessage(o) ? "border-blue-300 bg-blue-50/30" : "border-gray-200"}`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-bold text-gray-900">#{o.id}</span>
              {o.paymentStatus === "saldato" ? (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600">
                  SALDATO
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-600">
                  DA SALDARE
                </span>
              )}
              {hasClientMessage(o) && (
                <span className="bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                  <MessageSquare size={10} /> MESSAGGIO
                </span>
              )}
            </div>
            <span className="text-sm text-gray-500">
              {formatIT(o.deliveryDate)} • {o.deliveryTime}
            </span>
          </div>
          <div className="text-sm text-gray-500 mt-1">{clientName(o.clientId)}</div>
          {o.addressLabel && (
            <div className="text-xs text-gray-400 mt-0.5">📍 {o.addressLabel}</div>
          )}
          <div className="flex items-center justify-between mt-1">
            <span className="text-sm text-gray-500">€{o.total.toFixed(2)}</span>
            <button
              onClick={() => onOpenDetail(o.id)}
              className="border border-gray-300 rounded-lg px-3 py-1 text-xs font-semibold text-gray-800"
            >
              Dettagli
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ================= CALENDARIO =================
// Vista "Giorno": consegne da fare e fatte in un giorno, senza prezzi (diventerà la vista autista)
function DeliveryDayView({ orders, clients, onMarkDelivered, onOpenDetail }) {
  const [day, setDay] = useState(isoToday());
  const [asRoute, setAsRoute] = useState(false);
  const pzState = usePulizie();
  const fs = useFatture();
  useEffect(() => { loadInvoices(); }, []);
  const co = fs.company || {};
  const startAddr = [co.indirizzo, [co.cap, co.comune].filter(Boolean).join(" "), co.provincia].filter(Boolean).join(", ");
  // Indirizzo e pezzi si aprono solo su richiesta, così la lista resta corta
  const [openIds, setOpenIds] = useState({});
  const today = isoToday();
  const clientName = (id) => getClientName(clients, id);
  const dayOrders = orders
    .filter((o) => o.deliveryDate === day && (o.status === "programmato" || o.status === "consegnato"))
    .sort(
      (a, b) =>
        (a.status === "consegnato") - (b.status === "consegnato") ||
        (a.deliveryTime || "").localeCompare(b.deliveryTime || "")
    );
  const daFare = dayOrders.filter((o) => o.status === "programmato").length;
  const fatte = dayOrders.length - daFare;
  const dayLabel =
    day === today ? "Oggi" : day === addDaysISO(today, 1) ? "Domani" : day === addDaysISO(today, -1) ? "Ieri" : "";
  const weekday = weekdayIT(day);

  return (
    <div>
      <div className="flex items-center justify-between gap-2 border border-gray-200 rounded-2xl px-2 py-2 mb-3">
        <button
          onClick={() => setDay((d) => addDaysISO(d, -1))}
          aria-label="Giorno precedente"
          className="w-11 h-11 rounded-xl flex items-center justify-center text-gray-700"
        >
          <ChevronLeft size={20} />
        </button>
        <div className="text-center min-w-0">
          <div className="text-lg font-bold text-gray-900 leading-tight">
            {dayLabel || weekday.charAt(0).toUpperCase() + weekday.slice(1)}
          </div>
          <div className="text-xs text-gray-500">
            {dayLabel ? `${weekday} ` : ""}
            {formatIT(day)}
          </div>
        </div>
        <button
          onClick={() => setDay((d) => addDaysISO(d, 1))}
          aria-label="Giorno successivo"
          className="w-11 h-11 rounded-xl flex items-center justify-center text-gray-700"
        >
          <ChevronRight size={20} />
        </button>
      </div>
      <div className="flex items-center justify-between mb-4 px-1">
        <span className="text-sm text-gray-600">
          <b className="text-gray-900">{daFare}</b> da consegnare • <b className="text-emerald-700">{fatte}</b>{" "}
          {fatte === 1 ? "consegnata" : "consegnate"}
        </span>
        {day !== today && (
          <button
            onClick={() => setDay(today)}
            className="text-xs font-semibold text-gray-700 border border-gray-300 rounded-full px-3 py-1"
          >
            Torna a oggi
          </button>
        )}
      </div>

      {daFare > 1 && (
        <div className="flex bg-gray-100 rounded-full p-1 mb-3">
          {[[false, "Per orario"], [true, "Giro ottimizzato"]].map(([v, l]) => (
            <button key={l} onClick={() => setAsRoute(v)} className={`flex-1 rounded-full py-1.5 text-xs font-semibold ${asRoute === v ? "bg-gray-900 text-white" : "text-gray-600"}`}>{l}</button>
          ))}
        </div>
      )}
      {asRoute && daFare > 1 && (
        <DeliveryRoute orders={dayOrders} apartments={pzState.apartments} start={startAddr || null} startLabel={startAddr || "Lavanderia"} clientName={clientName} onDelivered={onMarkDelivered} onOpen={(o) => onOpenDetail && onOpenDetail(o.id)} />
      )}
      {dayOrders.length === 0 && (
        <p className="text-gray-400 text-sm py-8 text-center">Nessuna consegna in questo giorno.</p>
      )}
      {!(asRoute && daFare > 1) && dayOrders.map((o) => {
        const done = o.status === "consegnato";
        const extra = [
          o.addressFloor && `Piano ${o.addressFloor}`,
          o.addressUnit && `Int. ${o.addressUnit}`,
          o.addressIntercom && `Citofono ${o.addressIntercom}`,
        ].filter(Boolean);
        const pezzi = o.items.reduce((s, it) => s + it.qty, 0);
        return (
          <div
            key={o.id}
            className={`border rounded-2xl p-4 mb-3 ${done ? "border-gray-200 opacity-60" : "border-emerald-400"}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xl font-bold text-gray-900 leading-tight">{o.deliveryTime || "—"}</div>
                <div className="text-sm font-semibold text-gray-900 truncate">
                  {o.addressLabel || clientName(o.clientId)}
                </div>
                <div className="text-xs text-gray-500">
                  Ordine #{o.id} • {clientName(o.clientId)}
                </div>
              </div>
              <span
                className={`text-[11px] font-bold rounded-full px-2 py-1 shrink-0 ${
                  done ? "bg-gray-100 text-gray-600" : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {done ? "✓ Consegnato" : "Da consegnare"}
              </span>
            </div>
            {openIds[o.id] && (
              <>
                {o.addressSnapshot && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.addressSnapshot)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="block mt-2 text-sm text-gray-700 underline decoration-gray-300"
                  >
                    {o.addressSnapshot}
                  </a>
                )}
                {extra.length > 0 && <div className="text-xs text-gray-500">{extra.join(" • ")}</div>}
                {o.addressNotes && <div className="text-xs text-gray-500 mt-0.5">Note: {o.addressNotes}</div>}
                <div className="mt-3 bg-gray-50 rounded-xl px-3 py-2">
                  {o.items.map((it) => (
                    <div key={itemKey(it)} className="flex justify-between text-sm py-0.5">
                      <span className="text-gray-700">{it.name}</span>
                      <span className="font-semibold text-gray-900">×{it.qty}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
            <button
              onClick={() => setOpenIds((m) => ({ ...m, [o.id]: !m[o.id] }))}
              className="mt-2 text-xs font-semibold text-gray-600 flex items-center gap-1"
            >
              {openIds[o.id] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              {openIds[o.id] ? "Nascondi indirizzo e pezzi" : `Indirizzo e pezzi (${pezzi})`}
            </button>
            <div className="flex gap-2 mt-3">
              {!done && (
                <ConfirmDeliverButton
                  orderId={o.id}
                  onConfirm={onMarkDelivered}
                  className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold text-gray-800 flex items-center justify-center gap-1.5"
                />
              )}
              <button
                onClick={() => onOpenDetail(o.id)}
                className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold text-gray-800"
              >
                Dettagli
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CalendarioScreen({ orders, clients, onMarkDelivered, onOpenDetail, embedded }) {
  const [view, setView] = useState("giorno");
  const [month, setMonth] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d;
  });
  const [selected, setSelected] = useState(isoToday());
  const clientName = (id) => getClientName(clients, id);

  const cells = buildMonthGrid(month);
  const deliveriesByDay = {};
  orders
    .filter((o) => o.deliveryDate)
    .forEach((o) => {
      deliveriesByDay[o.deliveryDate] = (deliveriesByDay[o.deliveryDate] || 0) + 1;
    });

  const dayOrders = orders
    .filter((o) => o.deliveryDate === selected)
    .sort((a, b) => (a.deliveryTime || "").localeCompare(b.deliveryTime || ""));

  return (
    <div className={embedded ? "px-4 pt-4" : "px-6 pt-5"}>
      {embedded ? (
        <div className="font-bold text-gray-900 mb-3">Calendario consegne</div>
      ) : (
        <ScreenHeader title="Calendario Consegne" subtitle="Organizza le consegne programmate" />
      )}

      <div className="flex bg-gray-100 rounded-xl p-1 mb-4">
        {[
          ["giorno", "Giorno"],
          ["calendario", "Calendario"],
        ].map(([v, label]) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`flex-1 text-sm font-semibold rounded-lg py-1.5 ${
              view === v ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "giorno" ? (
        <DeliveryDayView
          orders={orders}
          clients={clients}
          onMarkDelivered={onMarkDelivered}
          onOpenDetail={onOpenDetail}
        />
      ) : (
      <>
      <div className="border border-gray-200 rounded-2xl p-4 mb-5">
        <div className="flex items-center justify-between mb-3">
          <button onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}>
            <ChevronLeft size={18} />
          </button>
          <span className="font-bold text-gray-900 text-sm">{monthLabel(month)}</span>
          <button onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}>
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-gray-400 mb-1">
          {["L", "M", "M", "G", "V", "S", "D"].map((d, i) => (
            <div key={i}>{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((iso, i) => {
            if (!iso) return <div key={i} />;
            const count = deliveriesByDay[iso] || 0;
            const isSelected = iso === selected;
            const isToday = iso === isoToday();
            return (
              <button
                key={i}
                onClick={() => setSelected(iso)}
                className={`relative h-10 rounded-lg text-sm flex items-center justify-center ${
                  isSelected
                    ? "bg-gray-900 text-white font-bold"
                    : isToday
                    ? "border border-gray-900 font-semibold text-gray-900"
                    : "text-gray-700"
                }`}
              >
                {parseInt(iso.split("-")[2], 10)}
                {count > 0 && (
                  <span
                    className={`absolute bottom-1 w-1.5 h-1.5 rounded-full ${
                      isSelected ? "bg-white" : "bg-amber-500"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="font-bold text-gray-900 mb-3">Consegne del {formatIT(selected)}</div>
      {dayOrders.length === 0 && (
        <p className="text-gray-400 text-sm py-6 text-center">
          Nessuna consegna programmata per questo giorno.
        </p>
      )}
      {dayOrders.map((o) => (
        <div key={o.id} className="border border-gray-200 rounded-2xl p-4 mb-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-bold text-gray-900">
                #{o.id} • {o.deliveryTime}
              </div>
              <div className="text-sm text-gray-500">{clientName(o.clientId)}</div>
            </div>
            <StatusDot status={o.status} />
          </div>
          <div className="flex gap-2 mt-3">
            {o.status === "programmato" && (
              <ConfirmDeliverButton
                orderId={o.id}
                onConfirm={onMarkDelivered}
                className="flex-1 border border-gray-300 rounded-lg py-1.5 text-sm font-semibold text-gray-800 flex items-center justify-center gap-1.5"
              />
            )}
            <button
              onClick={() => onOpenDetail(o.id)}
              className="flex-1 border border-gray-300 rounded-lg py-1.5 text-sm font-semibold text-gray-800"
            >
              Dettagli
            </button>
          </div>
        </div>
      ))}
      </>
      )}
    </div>
  );
}

// ================= STATISTICHE =================
// Raggruppa una lista di ordini per mese di consegna, con intestazione "Novembre 2026 • 3 ordini • €120,00"
function OrdersByMonth({ orders, renderOrder, oldestFirst = false, withVat = false }) {
  const groups = {};
  orders.forEach((o) => {
    const k = revenueMonthKey(o) || "senza-data";
    (groups[k] = groups[k] || []).push(o);
  });
  const keys = Object.keys(groups).sort((a, b) => (oldestFirst ? a.localeCompare(b) : b.localeCompare(a)));
  return keys.map((k) => {
    const list = groups[k];
    const tot = list.reduce((s, o) => s + o.total * (withVat && o.paymentMethod === "carta" ? 1.22 : 1), 0);
    const label = k === "senza-data" ? "Senza data" : `${MONTH_FULL[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`;
    return (
      <div key={k} className="mb-4">
        <div className="flex items-baseline justify-between gap-2 mb-2 px-1">
          <span className="text-sm font-bold text-gray-900">{label}</span>
          <span className="text-xs text-gray-500">
            {list.length} {list.length === 1 ? "ordine" : "ordini"} • {euro(tot)}
          </span>
        </div>
        {list.map(renderOrder)}
      </div>
    );
  });
}

function ClientInvoiceScreen(props) {
  const [building, setBuilding] = useState(false);
  if (building && props.client) return <InvoiceBuilder client={props.client} orders={props.orders} onBack={() => setBuilding(false)} />;
  return <ClientInvoiceList {...props} onBuild={() => setBuilding(true)} />;
}

function ClientInvoiceList({ clientId, clientName, client, orders, onBack, onOpenDetail, onConfirmPayment, onBuild }) {
  const sorted = [...orders].sort((a, b) => {
    const da = `${a.deliveryDate}T${a.deliveryTime || "00:00"}`;
    const db = `${b.deliveryDate}T${b.deliveryTime || "00:00"}`;
    return db.localeCompare(da);
  });
  const totale = sorted.reduce((s, o) => s + o.total, 0);
  const daSaldare = sorted.filter((o) => o.paymentStatus !== "saldato");
  const totaleDaSaldare = daSaldare.reduce((s, o) => s + o.total, 0);
  const [confirmingId, setConfirmingId] = useState(null);
  const [errorId, setErrorId] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");

  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader title={clientName} subtitle="Ordini consegnati e stato pagamento" onBack={onBack} />
      {client && (
        <button onClick={onBuild} className="w-full bg-gray-900 text-white rounded-xl py-3 font-bold mb-4 flex items-center justify-center gap-2">
          <Euro size={16} /> Crea fattura
        </button>
      )}

      <div className="grid grid-cols-2 gap-3 mb-5">
        <StatCard value={`€${totale.toFixed(2)}`} label="Totale consegnato" />
        <StatCard
          value={`€${totaleDaSaldare.toFixed(2)}`}
          label={`Da saldare (${daSaldare.length})`}
          valueClass="text-amber-600"
        />
      </div>

      {sorted.length === 0 && (
        <p className="text-gray-400 text-sm py-8 text-center">Nessun ordine consegnato ancora.</p>
      )}
      <OrdersByMonth
        orders={sorted}
        renderOrder={(o) => {
        const saldato = o.paymentStatus === "saldato";
        return (
          <div key={o.id} className="border border-gray-200 rounded-2xl p-4 mb-3">
            <div className="flex items-center justify-between">
              <button onClick={() => onOpenDetail(o.id)} className="text-left">
                <div className="font-bold text-gray-900 text-sm">
                  #{o.id} <span className="text-gray-400 font-normal">({o.paymentMethod})</span>
                </div>
                <div className="text-xs text-gray-400">
                  {formatIT(o.deliveryDate)} • €{o.total.toFixed(2)}
                </div>
              </button>
              {!saldato && confirmingId === o.id ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-gray-500">Confermi?</span>
                  <button
                    onClick={async () => {
                      setErrorId(null);
                      const res = await onConfirmPayment(o.id);
                      if (res && res.ok === false) {
                        setErrorId(o.id);
                        setErrorMsg(res.error);
                      }
                      setConfirmingId(null);
                    }}
                    className="bg-gray-900 text-white text-xs font-semibold rounded-lg px-2.5 py-1.5"
                  >
                    Sì
                  </button>
                  <button
                    onClick={() => setConfirmingId(null)}
                    className="border border-gray-300 text-xs font-semibold rounded-lg px-2.5 py-1.5 text-gray-700"
                  >
                    No
                  </button>
                </div>
              ) : saldato ? (
                <span className="text-xs font-semibold text-emerald-600">✔ Saldato</span>
              ) : (
                <button
                  onClick={() => setConfirmingId(o.id)}
                  className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-800 shrink-0"
                >
                  Saldato
                </button>
              )}
            </div>
            {errorId === o.id && <div className="text-xs text-rose-600 mt-2">{errorMsg}</div>}
          </div>
        );
      }}
      />
    </div>
  );
}

function PaidHistoryList({ orders, clients, method, onOpenDetail, onUndoPayment }) {
  const clientName = (id) => getClientName(clients, id);
  const [query, setQuery] = useState("");
  const [confirmingId, setConfirmingId] = useState(null);
  const [errorId, setErrorId] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const isCarta = method === "carta";
  const q = query.trim().toLowerCase();
  const list = orders
    .filter((o) => o.status === "consegnato" && o.paymentMethod === method && o.paymentStatus === "saldato")
    .filter((o) => !q || String(o.id).includes(q) || clientName(o.clientId).toLowerCase().includes(q))
    .sort((a, b) => (b.deliveryDate || "").localeCompare(a.deliveryDate || "") || b.id - a.id);
  const totale = list.reduce((s, o) => s + o.total * (isCarta ? 1.22 : 1), 0);

  return (
    <div>
      <div className="mb-3">
        <StatCard value={euro(totale)} label={`Totale incassato (${list.length})`} valueClass="text-emerald-600" />
      </div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Cerca per numero ordine o cliente..."
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
      />
      {list.length === 0 && <p className="text-gray-400 text-sm py-8 text-center">Nessun saldo registrato.</p>}
      {list.map((o) => (
        <div key={o.id} className="border border-gray-200 rounded-2xl p-4 mb-3">
          <div className="flex items-center justify-between gap-2">
            <button onClick={() => onOpenDetail(o.id)} className="text-left min-w-0">
              <div className="font-bold text-gray-900 text-sm truncate">
                #{o.id} • {clientName(o.clientId)}
              </div>
              <div className="text-xs text-gray-400">
                Consegnato il {formatIT(o.deliveryDate)} • €{(o.total * (isCarta ? 1.22 : 1)).toFixed(2)}
                {isCarta ? " (IVA incl.)" : ""}
              </div>
              <div className="text-[11px] font-semibold text-emerald-600 mt-0.5">✓ Saldato</div>
            </button>
            {confirmingId === o.id ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs text-gray-500">Rimettere da saldare?</span>
                <button
                  onClick={async () => {
                    setErrorId(null);
                    const res = await onUndoPayment(o.id);
                    if (res && res.ok === false) {
                      setErrorId(o.id);
                      setErrorMsg(res.error);
                    }
                    setConfirmingId(null);
                  }}
                  className="bg-gray-900 text-white text-xs font-semibold rounded-lg px-2.5 py-1.5"
                >
                  Sì
                </button>
                <button
                  onClick={() => setConfirmingId(null)}
                  className="border border-gray-300 text-xs font-semibold rounded-lg px-2.5 py-1.5 text-gray-700"
                >
                  No
                </button>
              </div>
            ) : (
              onUndoPayment && (
                <button
                  onClick={() => setConfirmingId(o.id)}
                  className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-800 shrink-0"
                >
                  Annulla saldo
                </button>
              )
            )}
          </div>
          {errorId === o.id && <div className="text-xs text-rose-600 mt-2">{errorMsg}</div>}
        </div>
      ))}
    </div>
  );
}

function PendingPaymentsScreen({ orders, clients, method, title, subtitle, onBack, onOpenDetail, onConfirmPayment, onUndoPayment }) {
  const clientName = (id) => getClientName(clients, id);
  const [showHistory, setShowHistory] = useState(false);
  const [openClientId, setOpenClientId] = useState(null);
  const pending = orders.filter(
    (o) => o.status === "consegnato" && o.paymentMethod === method && o.paymentStatus !== "saldato"
  );
  const byDateAsc = (a, b) =>
    `${a.deliveryDate || ""}T${a.deliveryTime || ""}`.localeCompare(`${b.deliveryDate || ""}T${b.deliveryTime || ""}`) ||
    a.id - b.id;
  const list = (openClientId != null ? pending.filter((o) => o.clientId === openClientId) : pending).sort(byDateAsc);
  const perClient = {};
  pending.forEach((o) => {
    if (!perClient[o.clientId]) perClient[o.clientId] = { id: o.clientId, count: 0, total: 0, oldest: o.deliveryDate };
    perClient[o.clientId].count += 1;
    perClient[o.clientId].total += o.total * (method === "carta" ? 1.22 : 1);
    if ((o.deliveryDate || "") < (perClient[o.clientId].oldest || "")) perClient[o.clientId].oldest = o.deliveryDate;
  });
  useEffect(() => {
    if (openClientId != null && !perClient[openClientId]) setOpenClientId(null);
  });
  const clientRows = Object.entries(perClient).sort((a, b) => (a[1].oldest || "").localeCompare(b[1].oldest || ""));
  const [confirmingId, setConfirmingId] = useState(null);
  const [errorId, setErrorId] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const isCarta = method === "carta";
  const totale = list.reduce((s, o) => s + o.total * (isCarta ? 1.22 : 1), 0);

  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader
        title={openClientId != null ? clientName(openClientId) : title}
        subtitle={openClientId != null ? `${title} • dal più vecchio al più recente` : subtitle}
        onBack={openClientId != null ? () => setOpenClientId(null) : onBack}
      />
      {openClientId == null && (
      <div className="flex bg-gray-100 rounded-xl p-1 mb-4">
        {[
          [false, "In sospeso"],
          [true, "Cronologia saldi"],
        ].map(([v, label]) => (
          <button
            key={label}
            onClick={() => setShowHistory(v)}
            className={`flex-1 text-sm font-semibold rounded-lg py-1.5 ${
              showHistory === v ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      )}
      {showHistory && openClientId == null ? (
        <PaidHistoryList
          orders={orders}
          clients={clients}
          method={method}
          onOpenDetail={onOpenDetail}
          onUndoPayment={onUndoPayment}
        />
      ) : (
      <>
      <div className="mb-5">
        <StatCard
          value={euro(totale)}
          label={`Totale da incassare (${list.length})`}
          valueClass="text-amber-600"
        />
      </div>
      {list.length === 0 && (
        <p className="text-gray-400 text-sm py-8 text-center">Niente in sospeso! 🎉</p>
      )}
      {openClientId == null &&
        clientRows.map(([cid, c]) => (
          <button
            key={cid}
            onClick={() => setOpenClientId(c.id)}
            className="w-full text-left border border-gray-200 rounded-2xl px-4 py-3 mb-3 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="font-bold text-gray-900 text-sm truncate">{clientName(c.id)}</div>
              <div className="text-xs text-gray-400">
                {c.count} {c.count === 1 ? "ordine" : "ordini"} • il più vecchio del {formatIT(c.oldest)}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-sm font-bold text-amber-600">{euro(c.total)}</span>
              <ChevronDown size={18} className="text-gray-400 -rotate-90" />
            </div>
          </button>
        ))}
      {openClientId != null && (
      <OrdersByMonth
        orders={list}
        oldestFirst
        withVat={isCarta}
        renderOrder={(o) => {
        const iva = o.total * 0.22;
        return (
          <div key={o.id} className="border border-gray-200 rounded-2xl p-4 mb-3">
            <div className="flex items-center justify-between">
              <button onClick={() => onOpenDetail(o.id)} className="text-left">
                <div className="font-bold text-gray-900 text-sm">
                  #{o.id} • {clientName(o.clientId)}
                </div>
                {isCarta ? (
                  <div className="text-xs text-gray-400">
                    {formatIT(o.deliveryDate)} • €{o.total.toFixed(2)} + IVA €{iva.toFixed(2)} = €
                    {(o.total + iva).toFixed(2)}
                  </div>
                ) : (
                  <div className="text-xs text-gray-400">
                    {formatIT(o.deliveryDate)} • €{o.total.toFixed(2)}
                  </div>
                )}
              </button>
              {confirmingId === o.id ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-gray-500">Confermi?</span>
                  <button
                    onClick={async () => {
                      setErrorId(null);
                      const res = await onConfirmPayment(o.id);
                      if (res && res.ok === false) {
                        setErrorId(o.id);
                        setErrorMsg(res.error);
                      }
                      setConfirmingId(null);
                    }}
                    className="bg-gray-900 text-white text-xs font-semibold rounded-lg px-2.5 py-1.5"
                  >
                    Sì
                  </button>
                  <button
                    onClick={() => setConfirmingId(null)}
                    className="border border-gray-300 text-xs font-semibold rounded-lg px-2.5 py-1.5 text-gray-700"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmingId(o.id)}
                  className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-800 shrink-0"
                >
                  Saldato
                </button>
              )}
            </div>
            {errorId === o.id && (
              <div className="text-xs text-rose-600 mt-2">{errorMsg}</div>
            )}
          </div>
        );
      }}
      />
      )}
      </>
      )}
    </div>
  );
}

function OrphanReturnsScreen({ returns, orders, clients, onBack, onDeleteReturn }) {
  const orderIds = new Set(orders.map((o) => o.id));
  const orphans = returns.filter(
    (r) =>
      (r.orderId && !orderIds.has(r.orderId)) || (r.appliedOrderId && !orderIds.has(r.appliedOrderId))
  );
  const [deletingId, setDeletingId] = useState(null);
  const [errorId, setErrorId] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");

  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader
        title="Resi orfani (strumento temporaneo)"
        subtitle="Resi collegati a ordini ormai cancellati"
        onBack={onBack}
      />
      {orphans.length === 0 && (
        <p className="text-gray-400 text-sm py-8 text-center">
          Nessun reso orfano trovato. 🎉
        </p>
      )}
      {orphans.map((r) => (
        <div key={r.id} className="border border-rose-200 rounded-2xl p-4 mb-3">
          <div className="font-bold text-gray-900 text-sm">{getClientName(clients, r.clientId)}</div>
          <div className="text-xs text-gray-400 mb-1">
            {r.orderId && !orderIds.has(r.orderId) && (
              <span>Origine: ordine #{r.orderId} (non esiste più) </span>
            )}
            {r.appliedOrderId && !orderIds.has(r.appliedOrderId) && (
              <span>Applicato a: ordine #{r.appliedOrderId} (non esiste più)</span>
            )}
          </div>
          <div className="text-sm text-gray-700">
            {r.qty}× {r.itemName} — €{r.amount.toFixed(2)}
          </div>
          {errorId === r.id && <div className="text-xs text-rose-600 mt-2">{errorMsg}</div>}
          {deletingId === r.id ? (
            <div className="flex gap-2 mt-2">
              <button
                onClick={async () => {
                  const res = await onDeleteReturn(r.id);
                  if (res && res.ok === false) {
                    setErrorId(r.id);
                    setErrorMsg(res.error);
                  } else {
                    setDeletingId(null);
                  }
                }}
                className="flex-1 bg-rose-600 text-white rounded-lg py-1.5 text-sm font-semibold"
              >
                Sì, elimina
              </button>
              <button
                onClick={() => setDeletingId(null)}
                className="flex-1 border border-gray-300 rounded-lg py-1.5 text-sm font-semibold"
              >
                Annulla
              </button>
            </div>
          ) : (
            <button
              onClick={() => setDeletingId(r.id)}
              className="mt-2 border border-rose-300 text-rose-600 rounded-lg px-3 py-1.5 text-xs font-semibold"
            >
              Elimina definitivamente
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function ResiScreen({ returns, clients, orders, onBack, onOpenDetail, onApplyCredit }) {
  const clientName = (id) => getClientName(clients, id);
  const sorted = [...returns].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [applyingId, setApplyingId] = useState(null);
  const [targetOrderId, setTargetOrderId] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorId, setErrorId] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");

  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader title="Resi" subtitle="Tutti i resi richiesti dai clienti" onBack={onBack} />
      {sorted.length === 0 && (
        <p className="text-gray-400 text-sm py-8 text-center">Nessun reso registrato ancora.</p>
      )}
      {sorted.map((r) => {
        const clientOrders = orders
          .filter((o) => o.clientId === r.clientId)
          .sort((a, b) => b.id - a.id);
        return (
          <div key={r.id} className="border border-gray-200 rounded-2xl p-4 mb-3">
            <div className="font-bold text-gray-900 text-sm">{clientName(r.clientId)}</div>
            <div className="text-xs text-gray-400 mb-1">
              {r.orderId ? (
                <button onClick={() => onOpenDetail(r.orderId)} className="underline">
                  Ordine di origine #{r.orderId}
                </button>
              ) : (
                "Credito aggiunto manualmente"
              )}
              {" • "}
              {formatIT(r.createdAt.slice(0, 10))}
            </div>
            <div className="text-sm text-gray-700">
              {r.qty}× {r.itemName} — €{r.amount.toFixed(2)} ({REASON_LABELS[r.reason] || r.reason})
            </div>
            {r.note && <div className="text-xs text-gray-400 mt-1">{r.note}</div>}

            {r.applied ? (
              <div className="mt-2 text-xs font-semibold text-emerald-600">
                ✔ Applicato all'ordine #{r.appliedOrderId}
              </div>
            ) : applyingId === r.id ? (
              <div className="mt-3 bg-gray-50 rounded-xl p-3">
                <div className="text-xs font-semibold text-gray-500 mb-1.5">Scegli l'ordine a cui applicarlo</div>
                <select
                  value={targetOrderId}
                  onChange={(e) => setTargetOrderId(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
                >
                  <option value="">Seleziona un ordine...</option>
                  {clientOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      #{o.id} — {formatIT(o.deliveryDate || o.createdDate)} — €{o.total.toFixed(2)}
                    </option>
                  ))}
                </select>
                {errorId === r.id && <div className="text-xs text-rose-600 mb-2">{errorMsg}</div>}
                <div className="flex gap-2">
                  <button
                    disabled={!targetOrderId || busy}
                    onClick={async () => {
                      setBusy(true);
                      setErrorId(null);
                      const res = await onApplyCredit([r.id], parseInt(targetOrderId, 10));
                      setBusy(false);
                      if (res && res.ok === false) {
                        setErrorId(r.id);
                        setErrorMsg(res.error);
                      } else {
                        setApplyingId(null);
                        setTargetOrderId("");
                      }
                    }}
                    className="flex-1 bg-gray-900 disabled:bg-gray-300 text-white rounded-lg py-1.5 text-sm font-semibold"
                  >
                    Applica
                  </button>
                  <button
                    onClick={() => {
                      setApplyingId(null);
                      setTargetOrderId("");
                    }}
                    className="flex-1 border border-gray-300 rounded-lg py-1.5 text-sm font-semibold"
                  >
                    Annulla
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-600">Da applicare</span>
                <button
                  onClick={() => setApplyingId(r.id)}
                  className="border border-gray-300 rounded-lg px-3 py-1 text-xs font-semibold text-gray-800"
                >
                  Applica a un ordine
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------- Statistiche: entrate mese per mese ----------
const MONTH_NAMES = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];
const MONTH_FULL = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
// Un'entrata appartiene al mese della consegna (se manca, al mese di creazione dell'ordine)
function revenueMonthKey(o) {
  return (o.deliveryDate || o.createdDate || "").slice(0, 7); // es. "2026-11"
}
function euro(n) {
  return "€" + Number(n || 0).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function variationLabel(cur, prev) {
  if (!prev) return cur > 0 ? { text: "nuovo", cls: "text-emerald-600" } : { text: "—", cls: "text-gray-400" };
  const pct = ((cur - prev) / prev) * 100;
  return { text: `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%`, cls: pct >= 0 ? "text-emerald-600" : "text-rose-600" };
}

function MonthlyRevenueScreen({ orders, clients, onBack }) {
  const consegnati = orders.filter((o) => o.status === "consegnato" && revenueMonthKey(o));
  const thisYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth();
  const years = Array.from(
    new Set([thisYear, ...consegnati.map((o) => Number(revenueMonthKey(o).slice(0, 4)))])
  ).sort((a, b) => b - a);
  const [year, setYear] = useState(thisYear);
  const [clientFilter, setClientFilter] = useState("tutti");
  const [openMonth, setOpenMonth] = useState(null);
  const clientName = (id) => getClientName(clients, id);
  const mk = (y, m) => `${y}-${String(m + 1).padStart(2, "0")}`;

  const filtered =
    clientFilter === "tutti" ? consegnati : consegnati.filter((o) => String(o.clientId) === clientFilter);
  const sum = (y, m) => filtered.filter((o) => revenueMonthKey(o) === mk(y, m)).reduce((s, o) => s + o.total, 0);
  const rows = MONTH_NAMES.map((_, m) => ({ m, cur: sum(year, m), prev: sum(year - 1, m) }));
  const totCur = rows.reduce((s, r) => s + r.cur, 0);
  const totPrev = rows.reduce((s, r) => s + r.prev, 0);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.cur, r.prev)));
  const totVar = variationLabel(totCur, totPrev);

  const clientsInMonth = (m) => {
    const map = {};
    filtered.forEach((o) => {
      const k = revenueMonthKey(o);
      if (k !== mk(year, m) && k !== mk(year - 1, m)) return;
      if (!map[o.clientId]) map[o.clientId] = { id: o.clientId, cur: 0, prev: 0, ordini: 0 };
      if (k === mk(year, m)) {
        map[o.clientId].cur += o.total;
        map[o.clientId].ordini += 1;
      } else map[o.clientId].prev += o.total;
    });
    return Object.entries(map).sort((a, b) => b[1].cur - a[1].cur);
  };

  const perCliente = {};
  consegnati.forEach((o) => {
    const y = Number(revenueMonthKey(o).slice(0, 4));
    if (y !== year && y !== year - 1) return;
    if (!perCliente[o.clientId]) perCliente[o.clientId] = { id: o.clientId, cur: 0, prev: 0, ordini: 0 };
    if (y === year) {
      perCliente[o.clientId].cur += o.total;
      perCliente[o.clientId].ordini += 1;
    } else perCliente[o.clientId].prev += o.total;
  });
  const totAllCur = Object.values(perCliente).reduce((s, c) => s + c.cur, 0);
  const clienteList = Object.entries(perCliente).sort((a, b) => b[1].cur - a[1].cur);

  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader title="Analisi entrate" subtitle="Consegne effettuate, divise per mese" onBack={onBack} />

      <div className="flex gap-2 mb-4">
        <select
          value={year}
          onChange={(e) => {
            setYear(Number(e.target.value));
            setOpenMonth(null);
          }}
          className="border border-gray-300 rounded-xl px-3 py-2 text-sm bg-white"
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <select
          value={clientFilter}
          onChange={(e) => {
            setClientFilter(e.target.value);
            setOpenMonth(null);
          }}
          className="flex-1 min-w-0 border border-gray-300 rounded-xl px-3 py-2 text-sm bg-white"
        >
          <option value="tutti">Tutti i clienti</option>
          {clients.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="border border-gray-200 rounded-2xl p-4">
          <div className="text-xs text-gray-500">Totale {year}</div>
          <div className="text-xl font-bold mt-1 text-emerald-600">{euro(totCur)}</div>
        </div>
        <div className="border border-gray-200 rounded-2xl p-4">
          <div className="text-xs text-gray-500">Totale {year - 1}</div>
          <div className="text-xl font-bold mt-1 text-gray-900">{euro(totPrev)}</div>
          <div className={`text-[11px] font-semibold ${totVar.cls}`}>{totVar.text}</div>
        </div>
      </div>

      <div className="border border-gray-200 rounded-2xl p-4 mb-4">
        <div className="flex items-center justify-between mb-3">
          <div className="font-bold text-gray-900 text-sm">Andamento</div>
          <div className="flex items-center gap-3 text-[11px] text-gray-500">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-gray-300" /> {year - 1}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> {year}
            </span>
          </div>
        </div>
        <div className="flex items-end gap-1 h-32">
          {rows.map((r) => (
            <div key={r.m} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
              <div className="w-full flex items-end gap-px flex-1">
                <div
                  className="flex-1 bg-gray-300 rounded-t-sm"
                  style={{ height: `${(r.prev / max) * 100}%` }}
                  title={`${MONTH_FULL[r.m]} ${year - 1}: ${euro(r.prev)}`}
                />
                <div
                  className="flex-1 bg-emerald-500 rounded-t-sm"
                  style={{ height: `${(r.cur / max) * 100}%` }}
                  title={`${MONTH_FULL[r.m]} ${year}: ${euro(r.cur)}`}
                />
              </div>
              <div className="text-[9px] text-gray-400">{MONTH_NAMES[r.m]}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="border border-gray-200 rounded-2xl mb-4 overflow-hidden">
        <div className="grid grid-cols-[1fr_auto_auto_3rem] gap-2 px-3 py-2 text-[11px] font-bold text-gray-400 uppercase border-b border-gray-100">
          <span>Mese</span>
          <span className="text-right">{year}</span>
          <span className="text-right">{year - 1}</span>
          <span className="text-right">Var.</span>
        </div>
        {rows.map((r) => {
          const v = variationLabel(r.cur, r.prev);
          const isOpen = openMonth === r.m;
          const empty = r.cur === 0 && r.prev === 0;
          const future = year === thisYear && r.m > currentMonth;
          return (
            <div key={r.m} className="border-b border-gray-50 last:border-b-0">
              <button
                onClick={() => !empty && setOpenMonth(isOpen ? null : r.m)}
                className={`w-full grid grid-cols-[1fr_auto_auto_3rem] gap-2 px-3 py-2.5 text-sm text-left ${
                  future ? "opacity-40" : ""
                }`}
              >
                <span className="font-medium text-gray-800 flex items-center gap-1 min-w-0">
                  <ChevronDown
                    size={13}
                    className={`shrink-0 text-gray-400 transition-transform ${isOpen ? "" : "-rotate-90"} ${
                      empty ? "invisible" : ""
                    }`}
                  />
                  {MONTH_FULL[r.m]}
                </span>
                <span className="text-right font-semibold text-gray-900">{euro(r.cur)}</span>
                <span className="text-right text-gray-500">{euro(r.prev)}</span>
                <span className={`text-right text-xs font-semibold ${v.cls}`}>{v.text}</span>
              </button>
              {isOpen && (
                <div className="bg-gray-50 px-4 py-2">
                  {clientsInMonth(r.m).map(([cid, c]) => (
                    <div key={cid} className="flex items-center justify-between py-1.5 text-sm gap-2">
                      <div className="min-w-0">
                        <div className="text-gray-800 truncate">{clientName(c.id)}</div>
                        <div className="text-[11px] text-gray-400">
                          {c.ordini} {c.ordini === 1 ? "ordine" : "ordini"}
                          {r.cur > 0 && ` • ${((c.cur / r.cur) * 100).toFixed(0)}% del mese`}
                          {` • ${year - 1}: ${euro(c.prev)}`}
                        </div>
                      </div>
                      <span className="font-semibold text-gray-900 shrink-0">{euro(c.cur)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {clientFilter === "tutti" && (
        <div className="border border-gray-200 rounded-2xl p-4">
          <div className="font-bold text-gray-900 text-sm mb-2">Entrate per cliente nel {year}</div>
          {clienteList.length === 0 && <p className="text-gray-400 text-sm">Nessuna consegna in questo periodo.</p>}
          {clienteList.map(([cid, c]) => {
            const v = variationLabel(c.cur, c.prev);
            const pct = totAllCur > 0 ? (c.cur / totAllCur) * 100 : 0;
            return (
              <button
                key={cid}
                onClick={() => setClientFilter(String(c.id))}
                className="w-full text-left py-2 border-b border-gray-50 last:border-b-0"
              >
                <div className="flex items-center justify-between text-sm gap-2">
                  <span className="text-gray-800 truncate">{clientName(c.id)}</span>
                  <span className="font-semibold text-gray-900 shrink-0">{euro(c.cur)}</span>
                </div>
                <div className="mt-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                </div>
                <div className="flex items-center justify-between text-[11px] mt-0.5 gap-2">
                  <span className="text-gray-400">
                    {pct.toFixed(0)}% del totale • {c.ordini} ordini • {year - 1}: {euro(c.prev)}
                  </span>
                  <span className={`font-semibold shrink-0 ${v.cls}`}>{v.text}</span>
                </div>
              </button>
            );
          })}
          <p className="text-[11px] text-gray-400 mt-2">Tocca un cliente per vedere i suoi mesi.</p>
        </div>
      )}
    </div>
  );
}

// Da dove arrivano i numeri principali delle statistiche (solo anno in corso)
function StatBreakdownScreen({ kind, orders, clients, catalog, onBack, onOpenClient }) {
  const year = new Date().getFullYear();
  const weightOf = (itemId) => catalog.find((c) => c.id === itemId)?.weightKg || 0;
  const yearOrders = orders.filter(
    (o) => o.status === "consegnato" && revenueMonthKey(o).slice(0, 4) === String(year)
  );
  const valueOf = (o) => {
    if (kind === "consegne") return 1;
    if (kind === "entrate") return o.total;
    if (kind === "kg") return o.items.reduce((s, it) => s + it.qty * itemWeight(it, catalog), 0);
    return o.items.reduce((s, it) => s + it.qty, 0);
  };
  const fmt = (v) =>
    kind === "entrate" ? euro(v) : kind === "kg" ? `${v.toFixed(1)} kg` : kind === "pezzi" ? `${v} pz` : `${v}`;
  const titles = {
    consegne: "Consegne totali",
    entrate: "Entrate totali",
    kg: "Kg lavorati",
    pezzi: "Pezzi lavorati",
  };
  const total = yearOrders.reduce((s, o) => s + valueOf(o), 0);

  const perClient = {};
  const perMonth = Array(12).fill(0);
  const perType = {};
  yearOrders.forEach((o) => {
    const v = valueOf(o);
    if (!perClient[o.clientId]) perClient[o.clientId] = { id: o.clientId, v: 0 };
    perClient[o.clientId].v += v;
    perMonth[Number(revenueMonthKey(o).slice(5, 7)) - 1] += v;
    o.items.forEach((it) => {
      const tv = kind === "kg" ? it.qty * itemWeight(it, catalog) : kind === "pezzi" ? it.qty : kind === "entrate" ? it.qty * it.price : 0;
      if (tv) perType[it.name] = (perType[it.name] || 0) + tv;
    });
  });
  const clientRows = Object.values(perClient).sort((a, b) => b.v - a.v);
  const typeRows = Object.entries(perType).sort((a, b) => b[1] - a[1]);
  const lastMonth = new Date().getMonth();

  const Bars = ({ rows, onPick }) => {
    const max = Math.max(1, ...rows.map((r) => r[1]));
    return rows.map(([label, v, key]) => (
      <button
        key={key ?? label}
        onClick={onPick ? () => onPick(key ?? label) : undefined}
        className={`w-full text-left py-1.5 ${onPick ? "" : "cursor-default"}`}
      >
        <div className="flex items-center justify-between text-sm gap-2">
          <span className="text-gray-700 truncate">{label}</span>
          <span className="font-semibold text-gray-900 shrink-0">
            {fmt(v)}
            {total > 0 && <span className="text-gray-400 font-normal"> • {((v / total) * 100).toFixed(0)}%</span>}
          </span>
        </div>
        <div className="mt-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div className="h-full bg-emerald-500" style={{ width: `${(v / max) * 100}%` }} />
        </div>
      </button>
    ));
  };

  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader title={titles[kind]} subtitle={`Consegne effettuate nel ${year}`} onBack={onBack} />
      <div className="border border-gray-200 rounded-2xl p-4 mb-4">
        <div className="text-xs text-gray-500">Totale {year}</div>
        <div className="text-2xl font-bold mt-1 text-gray-900">{fmt(kind === "kg" ? total : Math.round(total * 100) / 100)}</div>
        <div className="text-xs text-gray-400">
          da {yearOrders.length} {yearOrders.length === 1 ? "consegna" : "consegne"}
        </div>
      </div>

      <div className="border border-gray-200 rounded-2xl p-4 mb-4">
        <div className="font-bold text-gray-900 text-sm mb-1">Per cliente</div>
        {clientRows.length === 0 && <p className="text-gray-400 text-sm">Nessuna consegna quest'anno.</p>}
        <Bars
          rows={clientRows.map((c) => [getClientName(clients, c.id), c.v, c.id])}
          onPick={onOpenClient}
        />
        {clientRows.length > 0 && (
          <p className="text-[11px] text-gray-400 mt-1">Tocca un cliente per vedere i suoi ordini.</p>
        )}
      </div>

      <div className="border border-gray-200 rounded-2xl p-4 mb-4">
        <div className="font-bold text-gray-900 text-sm mb-1">Per mese</div>
        <Bars rows={perMonth.slice(0, lastMonth + 1).map((v, m) => [MONTH_FULL[m], v, m]).reverse()} />
      </div>

      {typeRows.length > 0 && (
        <div className="border border-gray-200 rounded-2xl p-4">
          <div className="font-bold text-gray-900 text-sm mb-1">Per tipologia di capo</div>
          <Bars rows={typeRows} />
        </div>
      )}
    </div>
  );
}

function StatisticheScreen({ orders, clients, catalog, returns, onOpenDetail, onConfirmPayment, onUndoPayment, onApplyCredit, onDeleteReturn }) {
  const weightOf = (itemId) => catalog.find((c) => c.id === itemId)?.weightKg || 0;
  const clientName = (id) => getClientName(clients, id);
  const consegnati = orders.filter((o) => o.status === "consegnato");

  const totaleConsegne = consegnati.length;
  const totaleEntrate = consegnati.reduce((s, o) => s + o.total, 0);
  let totaleKg = 0;
  let totalePezzi = 0;
  const perTipo = {};
  const perCliente = {};

  consegnati.forEach((o) => {
    o.items.forEach((it) => {
      totaleKg += it.qty * itemWeight(it, catalog);
      totalePezzi += it.qty;
      perTipo[it.name] = (perTipo[it.name] || 0) + it.qty;
    });
    const cName = clientName(o.clientId);
    if (!perCliente[cName]) {
      perCliente[cName] = { pezzi: 0, kg: 0, entrate: 0, clientId: o.clientId, daFatturare: 0, daFatturareCount: 0 };
    }
    perCliente[cName].entrate += o.total;
    if (o.paymentStatus !== "saldato") {
      perCliente[cName].daFatturare += o.total;
      perCliente[cName].daFatturareCount += 1;
    }
    o.items.forEach((it) => {
      perCliente[cName].pezzi += it.qty;
      perCliente[cName].kg += it.qty * itemWeight(it, catalog);
    });
  });

  const tipoList = Object.entries(perTipo).sort((a, b) => b[1] - a[1]);
  const clienteList = Object.entries(perCliente).sort((a, b) => b[1].entrate - a[1].entrate);

  const totaleResi = (returns || []).length;
  const valoreResi = (returns || []).reduce((s, r) => s + r.amount, 0);
  const perReason = {};
  const perClienteResi = {};
  (returns || []).forEach((r) => {
    if (!perReason[r.reason]) perReason[r.reason] = { count: 0, amount: 0 };
    perReason[r.reason].count += 1;
    perReason[r.reason].amount += r.amount;
    const cName = clientName(r.clientId);
    if (!perClienteResi[cName]) perClienteResi[cName] = { count: 0, amount: 0 };
    perClienteResi[cName].count += 1;
    perClienteResi[cName].amount += r.amount;
  });
  const reasonList = Object.entries(perReason).sort((a, b) => b[1].amount - a[1].amount);
  const clienteResiList = Object.entries(perClienteResi).sort((a, b) => b[1].amount - a[1].amount);

  const [searchQuery, setSearchQuery] = useState("");
  const [viewingClientId, setViewingClientId] = useState(null);
  const [viewingFatturare, setViewingFatturare] = useState(false);
  const [viewingSaldare, setViewingSaldare] = useState(false);
  const [viewingResi, setViewingResi] = useState(false);
  const [viewingOrphans, setViewingOrphans] = useState(false);
  const [viewingMonthly, setViewingMonthly] = useState(false);
  const [viewingBreakdown, setViewingBreakdown] = useState(null);
  // I quattro numeri principali: solo consegne dell'anno in corso
  const annoCorrente = new Date().getFullYear();
  const consegnatiAnno = consegnati.filter((o) => revenueMonthKey(o).slice(0, 4) === String(annoCorrente));
  const anno = {
    consegne: consegnatiAnno.length,
    entrate: consegnatiAnno.reduce((s, o) => s + o.total, 0),
    kg: consegnatiAnno.reduce((s, o) => s + o.items.reduce((t, it) => t + it.qty * itemWeight(it, catalog), 0), 0),
    pezzi: consegnatiAnno.reduce((s, o) => s + o.items.reduce((t, it) => t + it.qty, 0), 0),
  };
  const resiDaApplicare = (returns || []).filter((r) => !r.applied).length;
  const daSaldareContantiGlobale = orders.filter(
    (o) => o.status === "consegnato" && o.paymentMethod === "contanti" && o.paymentStatus !== "saldato"
  );
  const daFatturareCartaGlobale = orders.filter(
    (o) => o.status === "consegnato" && o.paymentMethod === "carta" && o.paymentStatus !== "saldato"
  );
  const searchResults =
    searchQuery.trim().length === 0
      ? []
      : orders
          .filter((o) => {
            const q = searchQuery.trim().toLowerCase();
            return String(o.id).includes(q) || clientName(o.clientId).toLowerCase().includes(q);
          })
          .sort((a, b) => b.id - a.id)
          .slice(0, 15);

  if (viewingFatturare) {
    return (
      <PendingPaymentsScreen
        orders={orders}
        clients={clients}
        method="carta"
        title="Da Fatturare"
        subtitle="Ordini pagati con carta non ancora confermati"
        onBack={() => setViewingFatturare(false)}
        onOpenDetail={onOpenDetail}
        onConfirmPayment={onConfirmPayment}
        onUndoPayment={onUndoPayment}
      />
    );
  }

  if (viewingSaldare) {
    return (
      <PendingPaymentsScreen
        orders={orders}
        clients={clients}
        method="contanti"
        title="Da Saldare"
        subtitle="Ordini in contanti non ancora confermati"
        onBack={() => setViewingSaldare(false)}
        onOpenDetail={onOpenDetail}
        onConfirmPayment={onConfirmPayment}
        onUndoPayment={onUndoPayment}
      />
    );
  }

  if (viewingResi) {
    return (
      <ResiScreen
        returns={returns || []}
        clients={clients}
        orders={orders}
        onBack={() => setViewingResi(false)}
        onOpenDetail={onOpenDetail}
        onApplyCredit={onApplyCredit}
      />
    );
  }

  if (viewingMonthly) {
    return <MonthlyRevenueScreen orders={orders} clients={clients} onBack={() => setViewingMonthly(false)} />;
  }

  if (viewingOrphans) {
    return (
      <OrphanReturnsScreen
        returns={returns || []}
        orders={orders}
        clients={clients}
        onBack={() => setViewingOrphans(false)}
        onDeleteReturn={onDeleteReturn}
      />
    );
  }

  if (viewingClientId) {
    return (
      <ClientInvoiceScreen
        clientId={viewingClientId}
        clientName={clientName(viewingClientId)}
        client={clients.find((c) => c.id === viewingClientId)}
        orders={orders.filter((o) => o.clientId === viewingClientId && o.status === "consegnato")}
        onBack={() => setViewingClientId(null)}
        onOpenDetail={onOpenDetail}
        onConfirmPayment={onConfirmPayment}
      />
    );
  }

  if (viewingBreakdown) {
    return (
      <StatBreakdownScreen
        kind={viewingBreakdown}
        orders={orders}
        clients={clients}
        catalog={catalog}
        onBack={() => setViewingBreakdown(null)}
        onOpenClient={setViewingClientId}
      />
    );
  }

  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader title="Statistiche" subtitle="Calcolate sulle consegne archiviate" />

      <div className="grid grid-cols-2 gap-3 mb-3">
        <button
          onClick={() => setViewingSaldare(true)}
          className="border border-amber-200 bg-amber-50 rounded-2xl p-4 text-left"
        >
          <div className="text-xs text-amber-700">Da Saldare</div>
          <div className="text-2xl font-bold mt-1 text-amber-700">{daSaldareContantiGlobale.length}</div>
        </button>
        <button
          onClick={() => setViewingFatturare(true)}
          className="border border-amber-200 bg-amber-50 rounded-2xl p-4 text-left"
        >
          <div className="text-xs text-amber-700">Da Fatturare</div>
          <div className="text-2xl font-bold mt-1 text-amber-700">{daFatturareCartaGlobale.length}</div>
        </button>
      </div>

      <button
        onClick={() => setViewingResi(true)}
        className="w-full border border-rose-200 bg-rose-50 rounded-2xl p-4 mb-2 text-left flex items-center justify-between"
      >
        <div>
          <div className="text-xs text-rose-700">Resi da applicare</div>
          <div className="text-2xl font-bold mt-1 text-rose-700">{resiDaApplicare}</div>
        </div>
        <ChevronDown size={18} className="text-rose-600 -rotate-90" />
      </button>

      <button
        onClick={() => setViewingOrphans(true)}
        className="w-full text-center text-xs text-gray-400 underline mb-5"
      >
        Strumento temporaneo: trova resi orfani (ordini cancellati)
      </button>

      <div className="border border-gray-200 rounded-2xl p-4 mb-5">
        <div className="font-bold text-gray-900 mb-2 text-sm">Cerca un ordine</div>
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Numero ordine o nome cliente..."
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
        />
        {searchQuery.trim().length > 0 && (
          <div className="divide-y divide-gray-100">
            {searchResults.length === 0 && (
              <p className="text-xs text-gray-400 py-2">Nessun ordine trovato.</p>
            )}
            {searchResults.map((o) => (
              <button
                key={o.id}
                onClick={() => onOpenDetail(o.id)}
                className="w-full flex items-center justify-between py-2 text-left"
              >
                <div>
                  <div className="text-sm font-semibold text-gray-900">
                    #{o.id} • {clientName(o.clientId)}
                  </div>
                  <div className="text-xs text-gray-400">
                    {formatIT(o.createdDate)} • {STATUS[o.status].label}
                  </div>
                </div>
                <span className="text-sm font-semibold text-gray-700">€{o.total.toFixed(2)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 mb-5">
        <StatCard
          value={anno.consegne}
          label={`Consegne ${annoCorrente}`}
          onClick={() => setViewingBreakdown("consegne")}
          icon={<ChevronDown size={14} className="text-gray-400 -rotate-90" />}
        />
        <StatCard
          value={euro(anno.entrate)}
          label={`Entrate ${annoCorrente}`}
          valueClass="text-emerald-600"
          onClick={() => setViewingBreakdown("entrate")}
          icon={<ChevronDown size={14} className="text-gray-400 -rotate-90" />}
        />
        <StatCard
          value={`${anno.kg.toFixed(1)} kg`}
          label={`Kg lavorati ${annoCorrente}`}
          onClick={() => setViewingBreakdown("kg")}
          icon={<ChevronDown size={14} className="text-gray-400 -rotate-90" />}
        />
        <StatCard
          value={anno.pezzi}
          label={`Pezzi lavorati ${annoCorrente}`}
          onClick={() => setViewingBreakdown("pezzi")}
          icon={<ChevronDown size={14} className="text-gray-400 -rotate-90" />}
        />
      </div>

      <button
        onClick={() => setViewingMonthly(true)}
        className="w-full border border-emerald-200 rounded-2xl p-4 mb-5 text-left flex items-center justify-between"
      >
        <div>
          <div className="text-sm font-bold text-gray-900">Analisi entrate</div>
          <div className="text-xs text-gray-500 mt-0.5">Confronto con l'anno precedente e divisione per cliente</div>
        </div>
        <ChevronDown size={18} className="text-emerald-600 -rotate-90" />
      </button>

      <div className="border border-gray-200 rounded-2xl p-5 mb-5">
        <div className="font-bold text-gray-900 mb-3">Pezzi per tipologia</div>
        {tipoList.length === 0 && (
          <p className="text-gray-400 text-sm">Nessun dato ancora disponibile.</p>
        )}
        {tipoList.map(([name, qty]) => (
          <div key={name} className="flex items-center justify-between text-sm py-1.5">
            <span className="text-gray-700">{name}</span>
            <span className="font-semibold text-gray-900">{qty} pz</span>
          </div>
        ))}
      </div>

      <div className="border border-gray-200 rounded-2xl p-5 mb-5">
        <div className="font-bold text-gray-900 mb-1">Per cliente</div>
        <p className="text-xs text-gray-400 mb-3">Tocca un cliente per vedere i suoi ordini e segnare quali hai già fatturato.</p>
        {clienteList.length === 0 && (
          <p className="text-gray-400 text-sm">Nessun dato ancora disponibile.</p>
        )}
        {clienteList.map(([name, d]) => (
          <button
            key={name}
            onClick={() => setViewingClientId(d.clientId)}
            className="w-full text-left py-2 border-b border-gray-100 last:border-0"
          >
            <div className="flex items-center justify-between">
              <div className="font-medium text-gray-900 text-sm">{name}</div>
              {d.daFatturareCount > 0 ? (
                <span className="text-[11px] font-bold text-amber-600 bg-amber-50 rounded-full px-2 py-0.5">
                  {d.daFatturareCount} da fatturare
                </span>
              ) : (
                <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 rounded-full px-2 py-0.5">
                  Tutto fatturato
                </span>
              )}
            </div>
            <div className="text-xs text-gray-500 mt-0.5">
              {d.pezzi} pz • {d.kg.toFixed(1)} kg • €{d.entrate.toFixed(2)}
            </div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 mb-5">
        <StatCard value={totaleResi} label="Resi totali" valueClass="text-rose-600" />
        <StatCard value={`€${valoreResi.toFixed(2)}`} label="Valore resi" valueClass="text-rose-600" />
      </div>

      <div className="border border-gray-200 rounded-2xl p-5 mb-5">
        <div className="font-bold text-gray-900 mb-3">Resi per causale</div>
        {reasonList.length === 0 && (
          <p className="text-gray-400 text-sm">Nessun reso registrato ancora.</p>
        )}
        {reasonList.map(([reason, d]) => (
          <div key={reason} className="flex items-center justify-between text-sm py-1.5">
            <span className="text-gray-700">{REASON_LABELS[reason] || reason}</span>
            <span className="font-semibold text-gray-900">
              {d.count} • €{d.amount.toFixed(2)}
            </span>
          </div>
        ))}
      </div>

      <div className="border border-gray-200 rounded-2xl p-5">
        <div className="font-bold text-gray-900 mb-3">Resi per cliente</div>
        {clienteResiList.length === 0 && (
          <p className="text-gray-400 text-sm">Nessun reso registrato ancora.</p>
        )}
        {clienteResiList.map(([name, d]) => (
          <div key={name} className="flex items-center justify-between text-sm py-1.5">
            <span className="text-gray-700">{name}</span>
            <span className="font-semibold text-gray-900">
              {d.count} • €{d.amount.toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ================= VISTA LAVANDERIA (root) =================
function LavanderiaView({ data, actions }) {
  const [nav, setNav] = useState("dashboard");
  const [clientDetailId, setClientDetailId] = useState(null);
  const [detailOrderId, setDetailOrderIdRaw] = useState(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  // Ricorda dove eri nella pagina da cui apri un ordine, per tornarci uguale
  const contentScrollRef = useRef(null);
  const savedScroll = useRef(0);
  const restoreScroll = useRef(false);
  const setDetailOrderId = (id) => {
    if (id && contentScrollRef.current) savedScroll.current = contentScrollRef.current.scrollTop;
    setDetailOrderIdRaw(id);
  };
  const closeDetail = () => {
    restoreScroll.current = true;
    setDetailOrderIdRaw(null);
  };
  useLayoutEffect(() => {
    if (!detailOrderId && restoreScroll.current && contentScrollRef.current) {
      contentScrollRef.current.scrollTop = savedScroll.current;
      restoreScroll.current = false;
    }
  }, [detailOrderId]);

  // Avvisi del servizio pulizie: pulizie da assegnare e premi da pagare
  const pulizieState = usePulizie();
  const pulizieAlerts =
    pulizieState.cleanings.filter((c) => c.status === "da_assegnare" && !c.cleanerId).length +
    bonusesOf(pulizieState).filter((b) => !b.paid).length +
    pulizieState.notifications.filter((n) => n.to === "admin" && !n.read && ["fatta", "kit", "conferma", "prenotazione", "info"].includes(n.kind)).length;

  const navItems = [
    { key: "dashboard", label: "Dashboard", icon: <Home size={18} /> },
    { key: "clienti", label: "Clienti", icon: <Users size={18} /> },
    { key: "calendario", label: "Calendario", icon: <CalendarIcon size={18} /> },
    { key: "pulizie", label: "Pulizie", icon: <Sparkles size={18} />, badge: pulizieAlerts },
    { key: "statistiche", label: "Statistiche", icon: <BarChart3 size={18} /> },
    { key: "rfid", label: "Biancheria", icon: <RfidNavIcon /> },
  ];

  if (creatingOrder) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex-1 overflow-y-auto">
          <AdminNewOrderScreen
            clients={data.clients}
            catalog={data.catalog}
            returns={data.returns}
            addresses={data.addresses}
            initial={creatingOrder && creatingOrder.initial}
            onAddAddress={actions.createAddress}
            onBack={() => setCreatingOrder(false)}
            onCreate={async (payload) => {
              const res = await actions.adminCreateOrder(payload);
              if (res.ok) setCreatingOrder(false);
              return res;
            }}
          />
        </div>
        <BottomNav
          items={navItems}
          active={nav}
          onChange={(k) => {
            setCreatingOrder(false);
            setNav(k);
            setClientDetailId(null);
          }}
        />
      </div>
    );
  }

  let content;
  if (nav === "dashboard") {
    content = (
      <DashboardScreen
        orders={data.orders}
        clients={data.clients}
        returns={data.returns}
        onSchedule={actions.scheduleOrder}
        onMarkReady={actions.markReady}
        onMarkDelivered={actions.markDelivered}
        onGoArchive={() => setNav("archivio")}
        onOpenDetail={setDetailOrderId}
        onNewOrder={() => setCreatingOrder(true)}
        onLogout={actions.logout}
        onMarkReturnSeen={actions.markReturnSeen}
      />
    );
  } else if (nav === "archivio") {
    content = (
      <ArchivioScreen
        orders={data.orders}
        clients={data.clients}
        onBack={() => setNav("dashboard")}
        onOpenDetail={setDetailOrderId}
      />
    );
  } else if (nav === "clienti") {
    const client = data.clients.find((c) => c.id === clientDetailId);
    content = client ? (
      <ClientDetailScreen
        phone
        client={client}
        catalog={data.catalog}
        addresses={(data.addresses || []).filter((a) => a.clientId === client.id)}
        onBack={() => setClientDetailId(null)}
        onSetPrice={actions.setClientPrice}
        onRemoveItem={actions.removeClientItem}
        onAddNewItem={actions.addCatalogItemForClient}
        onUpdateWeight={actions.updateCatalogItemWeight}
        onDeleteCatalogItem={actions.deleteCatalogItem}
        onDeleteClient={(id) => {
          actions.deleteClient(id);
          setClientDetailId(null);
        }}
        onSetPaymentMethod={actions.setClientPaymentMethod}
        onSetDelivery={actions.setClientDelivery}
        onAddAddress={actions.createAddress}
        onEditAddress={actions.updateAddress}
        onDeleteAddress={actions.deleteAddress}
        onAddCredit={(clientId, amount, note) =>
          actions.createReturn({
            clientId,
            orderId: null,
            itemName: "Credito manuale",
            qty: 1,
            amount,
            reason: "altro",
            note,
          })
        }
      />
    ) : (
      <ClientiListScreen
        clients={data.clients}
        orders={data.orders}
        onOpen={setClientDetailId}
      />
    );
  } else if (nav === "calendario") {
    content = (
      <CalendarioScreen
        orders={data.orders}
        clients={data.clients}
        onMarkDelivered={actions.markDelivered}
        onOpenDetail={setDetailOrderId}
      />
    );
  } else if (nav === "statistiche") {
    content = (
      <StatisticheScreen
        orders={data.orders}
        clients={data.clients}
        catalog={data.catalog}
        returns={data.returns}
        onOpenDetail={setDetailOrderId}
        onConfirmPayment={actions.confirmPayment}
        onUndoPayment={actions.undoPayment}
        onApplyCredit={actions.applyReturnsToOrder}
        onDeleteReturn={actions.deleteReturn}
      />
    );
  } else if (nav === "rfid") {
    content = <BiancheriaRfidScreen clients={data.clients} orders={data.orders} />;
  } else if (nav === "pulizie") {
    content = <PulizieAdminScreen clients={data.clients} onCreateOrder={(initial) => setCreatingOrder({ initial })} />;
  }

  // Il dettaglio ordine si apre "sopra" la pagina corrente: la pagina sotto resta com'era
  // (es. Statistiche > cliente), così "indietro" riporta esattamente lì.
  const order = detailOrderId ? data.orders.find((o) => o.id === detailOrderId) : null;
  const orderClient = order ? data.clients.find((c) => c.id === order.clientId) : null;
  const clientName = orderClient?.name || "—";

  return (
    <div className="flex flex-col h-full">
      <div ref={contentScrollRef} className={`flex-1 overflow-y-auto ${order ? "hidden" : ""}`}>
        {content}
      </div>
      {order && (
        <div className="flex-1 overflow-y-auto">
          <OrderDetailAdminScreen
            order={order}
            clientName={clientName}
            client={orderClient}
            catalog={data.catalog}
            returns={data.returns}
            onBack={closeDetail}
            onUpdateItems={actions.updateOrderItems}
            onSetNote={actions.setOrderNote}
            onMarkReady={(id) => actions.markReady(id)}
            onSchedule={actions.scheduleOrder}
            onMarkDelivered={actions.markDelivered}
            onUnschedule={(id) => {
              actions.unscheduleOrder(id);
              closeDetail();
            }}
            onDelete={async (id) => {
              const res = await actions.deleteOrder(id);
              if (res && res.ok) closeDetail();
              return res;
            }}
            onSendMessage={actions.sendOrderMessage}
            onCreateReturn={actions.createReturn}
            onUpdateReturn={actions.updateReturn}
            onApplyCredit={actions.applyReturnsToOrder}
            onConfirmPayment={actions.confirmPayment}
          />
        </div>
      )}
      <BottomNav
        items={navItems}
        active={nav}
        onChange={(k) => {
          setDetailOrderIdRaw(null);
          setNav(k);
          setClientDetailId(null);
        }}
      />
    </div>
  );
}

// ================= NUOVO ORDINE (lato Cliente) =================
function NewOrderScreen({ client, catalog, lastOrder, addresses, onAddAddress, onBack, onCreate }) {
  const categories = CATEGORY_ORDER.filter((cat) =>
    catalog.some((it) => it.category === cat && client.pricing[it.id] !== undefined)
  );
  const [category, setCategory] = useState(categories[0] || null);
  const [qty, setQty] = useState({});
  const [slots, setSlots] = useState([{ date: addDaysISO(isoToday(), 2), time: "09:00" }]);
  const [showRecap, setShowRecap] = useState(false);
  const [note, setNote] = useState("");
  const [returnQtys, setReturnQtys] = useState({});
  const [returnReason, setReturnReason] = useState("cliente");
  const [returnNote, setReturnNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [selectedAddressId, setSelectedAddressId] = useState(
    () => addresses.find((a) => a.isDefault)?.id || addresses[0]?.id || null
  );
  const [addingAddress, setAddingAddress] = useState(addresses.length === 0);
  const [showTotals, setShowTotals] = useState(false);

  if (categories.length === 0) {
    return (
      <div className="px-6 pt-5">
        <ScreenHeader title="Nuovo Ordine" onBack={onBack} />
        <p className="text-gray-400 text-sm py-8 text-center">
          Il listino non è ancora stato configurato dalla lavanderia. Contattali per iniziare.
        </p>
      </div>
    );
  }

  const items = catalog.filter(
    (it) => it.category === category && client.pricing[it.id] !== undefined
  );
  const allEnabled = catalog.filter((it) => client.pricing[it.id] !== undefined);
  const total = allEnabled.reduce((s, it) => s + (qty[it.id] || 0) * client.pricing[it.id], 0);
  const itemCount = Object.values(qty).reduce((a, b) => a + b, 0);

  const setItemQtyTo = (id, n) => setQty((q) => ({ ...q, [id]: Math.max(0, n) }));
  const updateSlot = (i, field, value) =>
    setSlots((s) => s.map((sl, idx) => (idx === i ? { ...sl, [field]: value } : sl)));
  const addSlot = () => setSlots((s) => [...s, { date: addDaysISO(isoToday(), 2), time: "09:00" }]);
  const removeSlot = (i) => setSlots((s) => s.filter((_, idx) => idx !== i));
  const validSlots = slots.filter((s) => isSlotValid(s.date, s.time));
  const hasInvalidSlot = slots.some((s) => !isSlotValid(s.date, s.time));
  const selectedItems = allEnabled.filter((it) => (qty[it.id] || 0) > 0);
  const HOUR_SLOTS = ["09:00", "10:00", "11:00", "12:00", "13:00"];
  const setReturnQty = (itemId, delta, max) =>
    setReturnQtys((r) => ({ ...r, [itemId]: Math.max(0, Math.min(max, (r[itemId] || 0) + delta)) }));
  const returnItemsToSend = (lastOrder?.items || []).filter((it) => (returnQtys[it.itemId] || 0) > 0);

  return (
    <div className="flex flex-col h-full">
      <div className="px-6 pt-4">
        <CompactHeader title="Nuovo ordine" onBack={onBack} />
      </div>

      <div className="px-6 mb-2">
        {addingAddress ? (
          <AddressForm
            onSave={async (fields) => {
              const res = await onAddAddress(client.id, fields);
              if (res && res.ok !== false) setAddingAddress(false);
              return res;
            }}
            onCancel={() => addresses.length > 0 && setAddingAddress(false)}
          />
        ) : (
          <>
            <div className="flex items-center gap-2" data-tour="consegna-presso">
              <span className="text-[11px] font-semibold text-gray-500 shrink-0">Consegna presso</span>
              <select
                value={selectedAddressId || ""}
                onChange={(e) => setSelectedAddressId(Number(e.target.value))}
                className="flex-1 min-w-0 border border-gray-300 rounded-lg px-2 py-1.5 text-sm bg-white"
              >
                {addresses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} — {a.address}
                  </option>
                ))}
              </select>
              <button
                onClick={() => setAddingAddress(true)}
                className="w-8 h-8 border border-gray-300 rounded-lg flex items-center justify-center shrink-0"
                aria-label="Aggiungi un'altra struttura"
              >
                <Plus size={15} />
              </button>
            </div>
          </>
        )}
      </div>

      <div className="px-6 flex gap-1 border-b border-gray-100 overflow-x-auto no-scrollbar" data-tour="categorie">
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap mb-2 ${
              category === c ? "bg-gray-900 text-white" : "text-gray-500"
            }`}
          >
            <span>{CATEGORY_ICON[c]}</span>
            {c}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-3">
        <Coach id="nuovo-ordine" steps={[
          { target: "consegna-presso", title: "1. Dove consegniamo", text: "Scegli la struttura. Con + ne aggiungi una nuova." },
          { target: "categorie", title: "2. Scegli i capi", text: "Passa da una categoria all'altra: lenzuola, asciugamani…" },
          { target: "primo-capo", title: "3. Quanti pezzi", text: "Tocca + per aggiungere pezzi. Il prezzo è quello del tuo listino." },
          { target: "quando", title: "4. Quando", text: "Indica uno o più giorni e orari che vanno bene: la lavanderia sceglie e ti avvisa." },
          { target: "invia", title: "5. Invia", text: "Controlla il totale e invia l'ordine. Potrai seguirlo dalla Home." },
        ]} />
        {items.map((item, idx) => (
          <div key={item.id} data-tour={idx === 0 ? "primo-capo" : undefined}>
            <OrderItemRow
              item={item}
              price={client.pricing[item.id]}
              qty={qty[item.id] || 0}
              onChange={(n) => setItemQtyTo(item.id, n)}
            />
          </div>
        ))}

        <div className="border border-gray-200 rounded-2xl overflow-hidden mb-4">
          <button
            onClick={() => setShowRecap((s) => !s)}
            className="w-full flex items-center justify-between px-4 py-3 text-sm font-bold text-gray-900"
          >
            <span>🧺 Riepilogo carrello ({itemCount} pezzi)</span>
            <ChevronDown
              size={16}
              className={`transition-transform ${showRecap ? "rotate-180" : ""}`}
            />
          </button>
          {showRecap && (
            <div className="px-4 pb-4">
              {selectedItems.length === 0 ? (
                <p className="text-xs text-gray-400 py-1">Nessun capo selezionato ancora.</p>
              ) : (
                <div className="divide-y divide-gray-100">
                  {selectedItems.map((it) => (
                    <div key={it.id} className="flex items-center justify-between py-2 text-sm">
                      <span className="flex items-center gap-2 text-gray-700">
                        <span>{CATEGORY_ICON[it.category]}</span>
                        {it.name}
                      </span>
                      <span className="font-semibold text-gray-900">×{qty[it.id]}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mt-2 mb-4" data-tour="quando">
          <div className="font-bold text-gray-900 mb-1">Quando preferisci la consegna?</div>
          <p className="text-xs text-gray-400 mb-3">
            Indica una o più fasce orarie possibili (9:00–14:00), con almeno 24 ore di anticipo. La
            lavanderia sceglierà quella più adatta: potrai modificarla finché la consegna non viene programmata.
          </p>
          {slots.map((s, i) => {
            const valid = isSlotValid(s.date, s.time);
            return (
              <div key={i} className="mb-3">
                <div className="flex gap-2 items-center mb-2">
                  <input
                    type="date"
                    value={s.date}
                    min={addDaysISO(isoToday(), 1)}
                    onChange={(e) => updateSlot(i, "date", e.target.value)}
                    className="flex-1 border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
                  />
                  {slots.length > 1 && (
                    <button
                      onClick={() => removeSlot(i)}
                      className="w-9 h-9 border border-gray-300 rounded-lg flex items-center justify-center text-gray-500 shrink-0"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {HOUR_SLOTS.map((h) => {
                    const endHour = String(parseInt(h, 10) + 1).padStart(2, "0");
                    return (
                      <button
                        key={h}
                        onClick={() => updateSlot(i, "time", h)}
                        className={`text-xs px-3 py-1.5 rounded-full border font-medium ${
                          s.time === h
                            ? "bg-gray-900 text-white border-gray-900"
                            : "border-gray-300 text-gray-700"
                        }`}
                      >
                        {h}–{endHour}:00
                      </button>
                    );
                  })}
                </div>
                {!valid && (
                  <div className="text-xs text-rose-600 mt-1">
                    Serve almeno 24 ore di anticipo da adesso.
                  </div>
                )}
              </div>
            );
          })}
          <button
            onClick={addSlot}
            className="text-sm font-semibold text-gray-600 flex items-center gap-1.5 mt-1"
          >
            <Plus size={14} /> Aggiungi un'altra fascia oraria
          </button>
        </div>

        {lastOrder && lastOrder.items.length > 0 && (
          <div className="mb-4 border border-gray-200 rounded-2xl p-4">
            <div className="font-bold text-gray-900 mb-1">
              Vuoi rendere dei capi dal tuo ultimo ordine (#{lastOrder.id})?
            </div>
            <p className="text-xs text-gray-400 mb-3">Facoltativo — indica quantità e motivo.</p>
            {lastOrder.items.map((it) => (
              <div key={itemKey(it)} className="flex items-center justify-between py-1.5 text-sm">
                <span className="text-gray-700">{it.name}</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setReturnQty(it.itemId, -1, it.qty)}
                    className="w-7 h-7 border border-gray-300 rounded-lg flex items-center justify-center"
                  >
                    <Minus size={12} />
                  </button>
                  <span className="w-6 text-center font-semibold">{returnQtys[it.itemId] || 0}</span>
                  <button
                    onClick={() => setReturnQty(it.itemId, 1, it.qty)}
                    className="w-7 h-7 border border-gray-300 rounded-lg flex items-center justify-center"
                  >
                    <Plus size={12} />
                  </button>
                </div>
              </div>
            ))}
            {returnItemsToSend.length > 0 && (
              <>
                <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-2.5 mt-2 text-sm font-semibold text-emerald-700">
                  Credito che riceverai: €
                  {returnItemsToSend.reduce((s, it) => s + it.price * returnQtys[it.itemId], 0).toFixed(2)}
                </div>
                <div className="text-xs font-semibold text-gray-500 mt-3 mb-1.5">Motivo</div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    { value: "lavaggio", label: "Lavaggio" },
                    { value: "cliente", label: "Mio errore" },
                    { value: "qualita", label: "Qualità prodotto" },
                    { value: "altro", label: "Altro" },
                  ].map((r) => (
                    <button
                      key={r.value}
                      onClick={() => setReturnReason(r.value)}
                      className={`text-xs px-3 py-1.5 rounded-full border font-medium ${
                        returnReason === r.value
                          ? "bg-gray-900 text-white border-gray-900"
                          : "border-gray-300 text-gray-700"
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <textarea
                  value={returnNote}
                  onChange={(e) => setReturnNote(e.target.value)}
                  rows={2}
                  placeholder="Note sul reso (facoltativo)"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </>
            )}
          </div>
        )}

        <div className="mb-4">
          <div className="font-bold text-gray-900 mb-1">Note (facoltativo)</div>
          <p className="text-xs text-gray-400 mb-2">
            Specifica qui la tua disponibilità esatta, es. "disponibile solo dopo le 10:30".
          </p>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="Aggiungi eventuali note per la lavanderia..."
            className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="px-6 pb-4 pt-2 border-t border-gray-100">
        <button onClick={() => setShowTotals((v) => !v)} className="w-full flex items-center justify-between text-sm mb-2">
          <span className="text-gray-600">{itemCount} capi · <span className="underline">{showTotals ? "nascondi dettagli" : "dettagli"}</span></span>
          <span className="font-bold text-gray-900">Imponibile €{(total + (client.deliveryEnabled ? client.deliveryFee : 0)).toFixed(2)}</span>
        </button>
        {showTotals && (
        <div className="bg-gray-50 rounded-xl px-3 py-2 mb-2">
        <div className="flex items-center justify-between mb-2 text-xs">
          <span className="text-gray-500">Consegna</span>
          {client.deliveryEnabled ? (
            <span className="font-semibold text-emerald-600">Attiva (€{client.deliveryFee.toFixed(2)})</span>
          ) : (
            <span className="font-semibold text-gray-400">Non prevista</span>
          )}
        </div>
        <div className="flex items-center justify-between mb-1 text-sm text-gray-600">
          <span>{itemCount} capi selezionati</span>
          <span className="text-gray-900">€{total.toFixed(2)}</span>
        </div>
        {client.deliveryEnabled && (
          <div className="flex items-center justify-between mb-1 text-sm text-gray-600">
            <span>Costo di consegna</span>
            <span className="text-gray-900">€{client.deliveryFee.toFixed(2)}</span>
          </div>
        )}
        <div className="flex items-center justify-between mb-1 text-sm">
          <span className="font-bold text-gray-900">Imponibile</span>
          <span className="font-bold text-gray-900 text-base">
            €{(total + (client.deliveryEnabled ? client.deliveryFee : 0)).toFixed(2)}
          </span>
        </div>
        {client.paymentMethod === "carta" && (
          <div className="text-xs text-gray-400 text-right mb-2">
            IVA 22%: €
            {((total + (client.deliveryEnabled ? client.deliveryFee : 0)) * 0.22).toFixed(2)} — Totale con
            IVA: €{((total + (client.deliveryEnabled ? client.deliveryFee : 0)) * 1.22).toFixed(2)}
          </div>
        )}
        </div>
        )}
        {submitError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-600 text-sm rounded-xl px-3 py-2 mb-2">
            {submitError}
          </div>
        )}
        <button data-tour="invia"
          disabled={
            itemCount === 0 || hasInvalidSlot || validSlots.length === 0 || submitting || !selectedAddressId
          }
          onClick={async () => {
            setSubmitError("");
            setSubmitting(true);
            const orderItems = allEnabled
              .filter((it) => (qty[it.id] || 0) > 0)
              .map((it) => ({
                itemId: it.id,
                name: it.name,
                qty: qty[it.id],
                price: client.pricing[it.id],
              }));
            const res = await onCreate({
              items: orderItems,
              total,
              preferredSlots: validSlots,
              note: note.trim(),
              address: addresses.find((a) => a.id === selectedAddressId) || null,
              deliveryFee: client.deliveryEnabled ? client.deliveryFee : 0,
              returns: returnItemsToSend.map((it) => ({
                orderId: lastOrder.id,
                itemName: it.name,
                qty: returnQtys[it.itemId],
                amount: it.price * returnQtys[it.itemId],
                reason: returnReason,
                note: returnNote.trim(),
              })),
            });
            setSubmitting(false);
            if (res && res.ok === false) {
              setSubmitError(res.error || "Non è stato possibile creare l'ordine. Riprova.");
            }
          }}
          className="w-full bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-2.5 font-bold"
        >
          {submitting ? "Creazione in corso..." : "Conferma Ordine"}
        </button>
      </div>
    </div>
  );
}

function OrderChat({ order, sender, onSend, readOnly }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const messages = order.messages || [];

  const submit = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    const res = await onSend(order.id, sender, text.trim());
    setBusy(false);
    if (res && res.ok === false) setError(res.error);
    else setText("");
  };

  return (
    <div className="mt-3 border border-gray-200 rounded-xl p-3">
      <div className="text-xs font-bold text-gray-500 mb-2">
        {readOnly ? "Messaggi sull'ordine (archiviati)" : "Messaggi sull'ordine"}
      </div>
      {messages.length === 0 && (
        <p className="text-xs text-gray-400 mb-2">Nessun messaggio ancora.</p>
      )}
      {messages.length > 0 && (
        <div className="space-y-2 mb-3 max-h-56 overflow-y-auto">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`text-sm rounded-lg px-3 py-2 max-w-[85%] ${
                m.sender === sender ? "bg-gray-900 text-white ml-auto" : "bg-gray-100 text-gray-800"
              }`}
            >
              {m.message}
            </div>
          ))}
        </div>
      )}
      {!readOnly && (
        <>
          {error && <div className="text-xs text-rose-600 mb-2">{error}</div>}
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder="Scrivi un messaggio..."
              className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
            <button
              disabled={busy}
              onClick={submit}
              className="bg-gray-900 disabled:bg-gray-300 text-white rounded-lg px-4 text-sm font-semibold"
            >
              Invia
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ---------- Dettagli ordine: data/orario richiesti e indirizzo ----------
function RequestedSlotsBox({ order, title = "Data e orario richiesti" }) {
  const slots = order.preferredSlots || [];
  if (slots.length === 0) return null;
  return (
    <div className="mt-3 border border-gray-200 rounded-xl px-3 py-2.5">
      <div className="text-[11px] font-bold text-gray-400 uppercase mb-1">{title}</div>
      {slots.map((s, i) => (
        <div key={i} className="text-sm text-gray-700 flex flex-wrap gap-x-4">
          <span>
            Data richiesta: <b>{formatIT(s.date)}</b>
          </span>
          <span>
            Orario: <b>{formatSlotTime(s.time)}</b>
          </span>
        </div>
      ))}
    </div>
  );
}

function OrderAddressDetails({ order }) {
  if (!order.addressSnapshot && !order.addressLabel) {
    return <div className="text-sm text-gray-400">Nessun indirizzo indicato.</div>;
  }
  const extra = [
    order.addressFloor && `Piano ${order.addressFloor}`,
    order.addressUnit && `Interno ${order.addressUnit}`,
    order.addressIntercom && `Citofono: ${order.addressIntercom}`,
  ].filter(Boolean);
  return (
    <>
      {order.addressLabel && (
        <div className="text-sm font-semibold text-gray-900">{order.addressLabel}</div>
      )}
      {order.addressSnapshot && <div className="text-sm text-gray-600">{order.addressSnapshot}</div>}
      {extra.length > 0 && <div className="text-xs text-gray-400 mt-0.5">{extra.join(" • ")}</div>}
      {order.addressNotes && <div className="text-xs text-gray-400 mt-1">{order.addressNotes}</div>}
    </>
  );
}

function ClientOrderAddressSection({ order, addresses, onUpdateAddress }) {
  const [editing, setEditing] = useState(false);
  const [success, setSuccess] = useState("");
  // Permette di precompilare il form con una delle strutture salvate
  const [prefill, setPrefill] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const editable = canClientEditAddress(order);

  const currentAsInitial = {
    label: order.addressLabel,
    address: order.addressSnapshot,
    intercom: order.addressIntercom,
    floor: order.addressFloor,
    unit: order.addressUnit,
    notes: order.addressNotes,
  };

  return (
    <div className="mt-3 border border-gray-200 rounded-xl px-3 py-2.5">
      <div className="text-[11px] font-bold text-gray-400 uppercase mb-1">Indirizzo di consegna</div>

      {success && !editing && (
        <div className="mb-2 bg-emerald-50 border border-emerald-100 text-emerald-700 text-xs rounded-lg p-2 font-medium">
          ✅ {success}
        </div>
      )}

      {!editing ? (
        <>
          <OrderAddressDetails order={order} />
          {editable && onUpdateAddress && (
            <button
              onClick={() => {
                setSuccess("");
                setPrefill(null);
                setFormKey((k) => k + 1);
                setEditing(true);
              }}
              className="mt-2 text-xs font-semibold text-gray-700 border border-gray-300 rounded-full px-3 py-1"
            >
              ✏️ Modifica indirizzo
            </button>
          )}
        </>
      ) : (
        <>
          {addresses && addresses.length > 0 && (
            <select
              value={prefill ?? ""}
              onChange={(e) => {
                const v = e.target.value ? Number(e.target.value) : null;
                setPrefill(v);
                setFormKey((k) => k + 1);
              }}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm mb-2"
            >
              <option value="">Modifica l'indirizzo attuale</option>
              {addresses.map((a) => (
                <option key={a.id} value={a.id}>
                  Usa: {a.label} — {a.address}
                </option>
              ))}
            </select>
          )}
          <AddressForm
            key={formKey}
            initial={addresses?.find((a) => a.id === prefill) || currentAsInitial}
            hideDefault
            saveLabel="Salva indirizzo"
            onSave={async (fields) => {
              const res = await onUpdateAddress(order.id, {
                ...fields,
                addressId: prefill || order.addressId || null,
              });
              if (res && res.ok) {
                setEditing(false);
                setSuccess("Indirizzo di consegna aggiornato correttamente.");
              }
              return res;
            }}
            onCancel={() => setEditing(false)}
          />
        </>
      )}
    </div>
  );
}

function ClientOrderSlotsSection({ order, onUpdateSlots }) {
  const [editing, setEditing] = useState(false);
  const [slots, setSlots] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const editable = canClientEditAddress(order); // stessa regola dell'indirizzo
  const current = order.preferredSlots || [];

  const startEdit = () => {
    setSuccess("");
    setError("");
    setSlots(
      current.length > 0
        ? current.map((s) => ({ date: s.date, time: s.time }))
        : [{ date: addDaysISO(isoToday(), 2), time: "09:00" }]
    );
    setEditing(true);
  };
  const updateSlot = (i, field, value) =>
    setSlots((list) => list.map((sl, idx) => (idx === i ? { ...sl, [field]: value } : sl)));

  const save = async () => {
    setError("");
    if (slots.length === 0) {
      setError("Indica almeno una fascia oraria.");
      return;
    }
    if (slots.some((s) => !s.date || !s.time)) {
      setError("Completa data e orario di ogni fascia.");
      return;
    }
    if (slots.some((s) => !isSlotValid(s.date, s.time))) {
      setError("Ogni fascia deve essere ad almeno 24 ore da adesso.");
      return;
    }
    const keys = slots.map((s) => `${s.date}|${s.time}`);
    if (new Set(keys).size !== keys.length) {
      setError("Hai inserito due volte la stessa fascia.");
      return;
    }
    setBusy(true);
    const res = await onUpdateSlots(order.id, slots);
    setBusy(false);
    if (res && res.ok === false) {
      setError(res.error || "Non è stato possibile salvare.");
      return;
    }
    setEditing(false);
    setSuccess("Data e orario di consegna aggiornati correttamente.");
  };

  if (!editing) {
    if (current.length === 0 && !editable) return null;
    return (
      <div>
        {success && (
          <div className="mt-3 bg-emerald-50 border border-emerald-100 text-emerald-700 text-xs rounded-lg p-2 font-medium">
            ✅ {success}
          </div>
        )}
        <RequestedSlotsBox order={order} />
        {editable && onUpdateSlots && (
          <button
            onClick={startEdit}
            className="mt-2 text-xs font-semibold text-gray-700 border border-gray-300 rounded-full px-3 py-1"
          >
            ✏️ Modifica data e orario
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 border border-gray-200 rounded-xl px-3 py-2.5">
      <div className="text-[11px] font-bold text-gray-400 uppercase mb-2">Modifica data e orario</div>
      {error && <div className="text-xs text-rose-600 mb-2">{error}</div>}
      {slots.map((s, i) => {
        const valid = isSlotValid(s.date, s.time);
        return (
          <div key={i} className="mb-3">
            <div className="flex gap-2 items-center mb-2">
              <input
                type="date"
                value={s.date}
                min={addDaysISO(isoToday(), 1)}
                onChange={(e) => updateSlot(i, "date", e.target.value)}
                className="flex-1 border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
              />
              {slots.length > 1 && (
                <button
                  onClick={() => setSlots((list) => list.filter((_, idx) => idx !== i))}
                  className="w-9 h-9 border border-gray-300 rounded-lg flex items-center justify-center text-gray-500 shrink-0"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CLIENT_HOUR_SLOTS.map((h) => (
                <button
                  key={h}
                  onClick={() => updateSlot(i, "time", h)}
                  className={`text-xs px-3 py-1.5 rounded-full border font-medium ${
                    s.time === h ? "bg-gray-900 text-white border-gray-900" : "border-gray-300 text-gray-700"
                  }`}
                >
                  {formatSlotTime(h)}
                </button>
              ))}
            </div>
            {!valid && <div className="text-xs text-rose-600 mt-1">Serve almeno 24 ore di anticipo da adesso.</div>}
          </div>
        );
      })}
      <button
        onClick={() => setSlots((list) => [...list, { date: addDaysISO(isoToday(), 2), time: "09:00" }])}
        className="text-sm font-semibold text-gray-600 flex items-center gap-1.5 mb-3"
      >
        <Plus size={14} /> Aggiungi un'altra fascia oraria
      </button>
      <div className="flex gap-2">
        <button
          disabled={busy}
          onClick={save}
          className="flex-1 bg-gray-900 disabled:bg-gray-300 text-white rounded-lg py-2 text-sm font-semibold"
        >
          {busy ? "Salvataggio..." : "Salva data e orario"}
        </button>
        <button
          onClick={() => setEditing(false)}
          className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold"
        >
          Annulla
        </button>
      </div>
    </div>
  );
}

function ScheduleChangeNotice({ order, onDismiss, showOrderId = false }) {
  if (!needsScheduleNotice(order)) return null;
  const change = scheduleChange(order.preferredSlots, order.deliveryDate, order.deliveryTime);
  const dateChanged = change !== "orario";
  const timeChanged = change !== "data";
  const title =
    change === "data e orario"
      ? "La lavanderia ha modificato data e orario di consegna"
      : change === "data"
      ? "La lavanderia ha modificato la data di consegna"
      : "La lavanderia ha modificato l'orario di consegna";
  return (
    <div className="mt-3 mb-3 bg-amber-50 border border-amber-300 rounded-xl p-3 relative">
      {onDismiss && (
        <button
          onClick={() => onDismiss(order)}
          aria-label="Chiudi avviso"
          className="absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center text-amber-700 hover:bg-amber-100"
        >
          <X size={16} />
        </button>
      )}
      <div className="text-sm font-bold text-amber-800 pr-8">
        ⚠️ {showOrderId ? `Ordine #${order.id}: ` : ""}
        {title}
      </div>
      <div className="mt-1 text-sm text-amber-900">
        {dateChanged ? "Nuovo giorno" : "Giorno"}:{" "}
        <b className={dateChanged ? "underline" : ""}>
          {weekdayIT(order.deliveryDate)} {formatIT(order.deliveryDate)}
        </b>
      </div>
      <div className="text-sm text-amber-900">
        {timeChanged ? "Nuovo orario" : "Orario"}:{" "}
        <b className={timeChanged ? "underline" : ""}>{order.deliveryTime}</b>
      </div>
      <div className="mt-1 text-xs text-amber-700">
        Avevi richiesto:{" "}
        {order.preferredSlots.map((s) => `${formatIT(s.date)} ${formatSlotTime(s.time)}`).join(" / ")}
        {". Se non va bene, scrivi alla lavanderia nei messaggi di questo ordine."}
      </div>
    </div>
  );
}

function ClienteOrderCard({
  order,
  onSendMessage,
  returns,
  addresses,
  onUpdateAddress,
  onUpdateSlots,
  onDismissNotice,
}) {
  const [showChat, setShowChat] = useState(false);
  const [showItems, setShowItems] = useState(false);
  const messages = order.messages || [];
  const lastMsg = messages[messages.length - 1];
  const isConsegnato = order.status === "consegnato";
  const hasStaffPing = !isConsegnato && lastMsg && lastMsg.sender === "staff";
  const appliedCredits = (returns || []).filter((r) => r.appliedOrderId === order.id);
  const returnedFromThisOrder = (returns || []).filter((r) => r.orderId === order.id);

  return (
    <div className="border border-gray-200 rounded-2xl p-5 mb-4">
      <div className="flex items-center justify-between">
        <span className="font-bold text-gray-900">#{order.id}</span>
        <span className="text-sm text-gray-500">€{order.total.toFixed(2)}</span>
      </div>
      {order.createdBy === "lavanderia" && (
        <div className="mt-1 text-[11px] font-bold text-gray-500 flex items-center gap-1">
          🏭 Inserito dalla lavanderia
        </div>
      )}
      {order.deliveryFee > 0 && (
        <div className="text-xs text-gray-400 mt-0.5">
          Include consegna: €{order.deliveryFee.toFixed(2)}
        </div>
      )}
      {order.paymentMethod === "carta" && (
        <div className="text-xs text-gray-400 text-right -mt-1 mb-1">
          + IVA 22% (€{(order.total * 0.22).toFixed(2)}) = €{(order.total * 1.22).toFixed(2)} totale
        </div>
      )}

      <ClientOrderSlotsSection order={order} onUpdateSlots={onUpdateSlots} />
      <ClientOrderAddressSection
        order={order}
        addresses={addresses}
        onUpdateAddress={onUpdateAddress}
      />

      {appliedCredits.length > 0 && (
        <div className="mt-2 bg-emerald-50 border border-emerald-100 rounded-lg p-2 text-xs text-emerald-700">
          {appliedCredits.map((r) => (
            <div key={r.id}>
              💳 Credito reso applicato: -€{r.amount.toFixed(2)} su {r.qty}× {r.itemName}
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 border border-gray-100 rounded-xl overflow-hidden">
        <button
          onClick={() => setShowItems((s) => !s)}
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-600"
        >
          <span>
            {order.items.reduce((s, it) => s + it.qty, 0)} capi ordinati
          </span>
          <ChevronDown size={14} className={`transition-transform ${showItems ? "rotate-180" : ""}`} />
        </button>
        {showItems && (
          <div className="px-3 pb-2 divide-y divide-gray-50">
            {order.items.map((it) => (
              <div key={itemKey(it)} className="flex items-center justify-between py-1.5 text-sm">
                <span className="text-gray-700">{it.name}</span>
                <span className="font-semibold text-gray-900">×{it.qty}</span>
              </div>
            ))}
            {returnedFromThisOrder.length > 0 && (
              <div className="pt-2">
                <div className="text-[11px] font-bold text-gray-400 uppercase mb-1">Resi richiesti</div>
                {returnedFromThisOrder.map((r) => (
                  <div key={r.id} className="flex items-center justify-between py-1 text-sm">
                    <span className="text-gray-700">{r.itemName}</span>
                    <span className="font-semibold text-gray-900">
                      ×{r.qty} (-€{r.amount.toFixed(2)})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {order.lastModification && (
        <div className="mt-3 bg-amber-50 border border-amber-200 text-amber-700 text-xs rounded-xl p-3">
          ✏️ Ordine modificato dalla lavanderia: {order.lastModification}
        </div>
      )}

      <ScheduleChangeNotice order={order} onDismiss={onDismissNotice} />

      <div className="mt-3">
        <StatusDot status={order.status} forClient />
      </div>

      {order.status === "nuovo" ? (
        <div className="mt-3 bg-emerald-50 border border-emerald-100 text-emerald-700 text-sm rounded-xl p-3 font-medium">
          ✅ Richiesta inviata! Riceverai una notifica di conferma il prima possibile.
        </div>
      ) : (
        <div className="mt-3 bg-gray-50 text-sm text-gray-600 rounded-xl p-3">
          {order.status === "pronto" &&
            "Il tuo ordine è stato confermato. Ti contatteremo a breve per fissare l'orario di consegna."}
          {order.status === "programmato" &&
            `Consegna prevista il ${formatIT(order.deliveryDate)} alle ${order.deliveryTime}.`}
          {order.status === "consegnato" &&
            `Consegnato il ${formatIT(order.deliveryDate)} alle ${order.deliveryTime}.`}
        </div>
      )}

      {hasStaffPing && !showChat && (
        <button
          onClick={() => setShowChat(true)}
          className="mt-3 w-full bg-blue-50 border border-blue-200 text-blue-700 text-sm font-semibold rounded-xl p-3 text-left"
        >
          🔔 La lavanderia ti ha scritto riguardo a questo ordine — tocca per rispondere
        </button>
      )}

      {(!isConsegnato || messages.length > 0) &&
        (!showChat ? (
          <button
            onClick={() => setShowChat(true)}
            className="mt-3 text-xs font-semibold text-gray-500 underline"
          >
            {isConsegnato
              ? `Messaggi archiviati (${messages.length})`
              : messages.length > 0
              ? `Messaggi (${messages.length})`
              : "Scrivi alla lavanderia"}
          </button>
        ) : (
          <OrderChat order={order} sender="client" onSend={onSendMessage} readOnly={isConsegnato} />
        ))}
      <CreatedDateFooter order={order} className="mt-4 pt-2 border-t border-gray-100" />
    </div>
  );
}

function SaldareScreen({ orders, onBack }) {
  const sorted = [...orders].sort((a, b) => b.id - a.id);

  return (
    <div className="px-6 pt-5 pb-6 h-full overflow-y-auto">
      <ScreenHeader
        title="Da Saldare"
        subtitle="Ordini in attesa di conferma pagamento dalla lavanderia"
        onBack={onBack}
      />
      {sorted.length === 0 && (
        <p className="text-gray-400 text-sm py-8 text-center">
          Nessun ordine da saldare al momento.
        </p>
      )}
      {sorted.map((o) => {
        const isCarta = o.paymentMethod === "carta";
        const iva = o.total * 0.22;
        return (
          <div key={o.id} className="border border-gray-200 rounded-2xl p-4 mb-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-gray-900">#{o.id}</span>
              <span className="text-sm text-gray-500">{formatIT(o.deliveryDate)}</span>
            </div>
            {isCarta ? (
              <div className="mt-1">
                <div className="text-sm text-gray-700">Totale servizi: €{o.total.toFixed(2)}</div>
                <div className="text-xs text-gray-400">IVA 22%: €{iva.toFixed(2)}</div>
                <div className="text-sm font-bold text-gray-900 mt-0.5">
                  Totale: €{(o.total + iva).toFixed(2)}
                </div>
              </div>
            ) : (
              <div className="text-sm text-gray-700 mt-1">Totale: €{o.total.toFixed(2)}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function MessaggiScreen({ notifications, title = "Messaggi", subtitle = "Notifiche sulle azioni relative ai tuoi ordini" }) {
  const sorted = [...notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="px-6 pt-5">
      <ScreenHeader title={title} subtitle={subtitle} />
      {sorted.length === 0 && (
        <p className="text-gray-400 text-sm py-8 text-center">Nessuna notifica per ora.</p>
      )}
      {sorted.map((n) => (
        <div key={n.id} className="border border-gray-200 rounded-2xl p-4 mb-3">
          <div className="text-sm text-gray-800">{n.message}</div>
          <div className="text-xs text-gray-400 mt-1">{formatDateTimeIT(n.createdAt)}</div>
        </div>
      ))}
    </div>
  );
}

// ================= AUTENTICAZIONE CLIENTE =================
// Le addette alle pulizie attivano da sole l'account con l'email inserita dalla lavanderia
function CleanerSignupForm({ onSubmit, onCancel }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setError("");
    if (!email.trim() || !password) return setError("Compila email e password.");
    if (password.length < 8) return setError("La password deve avere almeno 8 caratteri.");
    if (password !== confirmPassword) return setError("Le password non coincidono.");
    setBusy(true);
    try {
      const res = await onSubmit(email.trim().toLowerCase(), password);
      if (!res.ok) setError(res.error);
    } catch (e) {
      setError("Errore imprevisto: " + (e.message || String(e)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="border border-gray-200 rounded-xl p-4 text-left">
      <div className="text-sm font-bold text-gray-900 mb-1">Attiva il tuo account</div>
      <p className="text-xs text-gray-600 mb-3">Usa l'email che hai dato alla lavanderia e scegli la tua password. Troverai già pronti i tuoi dati.</p>
      {error && <div className="text-xs text-rose-600 mb-2">{error}</div>}
      <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2" />
      <input type="password" placeholder="Password (almeno 8 caratteri)" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2" />
      <input type="password" placeholder="Ripeti la password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3" />
      <div className="flex gap-2">
        <button onClick={onCancel} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold">Annulla</button>
        <button onClick={submit} disabled={busy} className="flex-1 bg-gray-900 disabled:bg-gray-300 text-white rounded-lg py-2 text-sm font-bold">{busy ? "Attendi…" : "Attiva account"}</button>
      </div>
    </div>
  );
}

function AdminSignupForm({ onSubmit, onCancel }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError("");
    if (!email.trim() || !password) {
      setError("Compila email e password.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Le password non coincidono.");
      return;
    }
    setBusy(true);
    try {
      const res = await onSubmit(email.trim(), password);
      if (!res.ok) setError(res.error);
      else setDone(true);
    } catch (e) {
      console.error(e);
      setError("Errore imprevisto: " + (e.message || String(e)));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="border border-gray-200 rounded-xl p-4 text-sm text-gray-600">
        Account creato. Comunica l'email <b>{email}</b> a chi ti sta configurando l'app: dovrà
        eseguire una riga di SQL per attivare i tuoi permessi da amministratore. Dopodiché potrai
        accedere normalmente con "Accedi".
      </div>
    );
  }

  return (
    <div className="border border-gray-200 rounded-xl p-4">
      <p className="text-xs text-gray-400 mb-3">
        Questo crea solo il tuo accesso come titolare della lavanderia (nessun dato di una
        struttura cliente). L'attivazione finale dei permessi va fatta una volta sola lato database.
      </p>
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-600 text-sm rounded-xl px-3 py-2 mb-3">
          {error}
        </div>
      )}
      <input
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
      />
      <input
        placeholder="Password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
      />
      <input
        placeholder="Conferma password"
        type="password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
      />
      <div className="flex gap-2">
        <button
          disabled={busy}
          onClick={submit}
          className="flex-1 bg-gray-900 disabled:bg-gray-300 text-white rounded-lg py-2 text-sm font-semibold"
        >
          Crea accesso amministratore
        </button>
        <button
          onClick={onCancel}
          className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold"
        >
          Annulla
        </button>
      </div>
    </div>
  );
}

function ForgotPasswordFlow({ onRequestOtp, onReset, onCancel, fixedEmail, title = "Recupera password" }) {
  const [step, setStep] = useState("email");
  const [email, setEmail] = useState(fixedEmail || "");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const sendOtp = async () => {
    setError("");
    setInfo("");
    if (!email.trim()) {
      setError("Inserisci la tua email.");
      return;
    }
    setBusy(true);
    const res = await onRequestOtp(email.trim());
    setBusy(false);
    if (!res.ok) setError(res.error);
    else {
      setInfo("Ti abbiamo inviato un codice via email. Controlla anche lo spam.");
      setStep("otp");
    }
  };

  const doReset = async () => {
    setError("");
    if (!otp.trim() || !newPassword || newPassword !== confirmPassword) {
      setError("Controlla il codice e assicurati che le due password coincidano.");
      return;
    }
    setBusy(true);
    const res = await onReset(email.trim(), otp.trim(), newPassword);
    setBusy(false);
    if (!res.ok) setError(res.error);
    else setInfo("Password aggiornata! Ora puoi accedere con la nuova password.");
  };

  return (
    <div className="border border-gray-200 rounded-xl p-4 mt-3">
      <div className="flex items-center justify-between mb-3">
        <div className="text-sm font-bold text-gray-900">{title}</div>
        <button onClick={onCancel} className="text-xs text-gray-400 font-semibold">
          Chiudi
        </button>
      </div>
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-600 text-sm rounded-xl px-3 py-2 mb-3">
          {error}
        </div>
      )}
      {info && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm rounded-xl px-3 py-2 mb-3">
          {info}
        </div>
      )}
      {step === "email" ? (
        <>
          {fixedEmail ? (
            <p className="text-xs text-gray-600 mb-3">Ti mandiamo un codice a <b>{fixedEmail}</b> per scegliere la nuova password. L'email dell'account non si può cambiare.</p>
          ) : (
          <input
            placeholder="La tua email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          )}
          <button
            disabled={busy}
            onClick={sendOtp}
            className="w-full bg-gray-900 disabled:bg-gray-300 text-white rounded-lg py-2 text-sm font-semibold"
          >
            Invia codice via email
          </button>
        </>
      ) : (
        <>
          <input
            placeholder="Codice ricevuto via email"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <input
            placeholder="Nuova password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <input
            placeholder="Conferma nuova password"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <button
            disabled={busy}
            onClick={doReset}
            className="w-full bg-gray-900 disabled:bg-gray-300 text-white rounded-lg py-2 text-sm font-semibold"
          >
            Reimposta password
          </button>
        </>
      )}
    </div>
  );
}

// Cambio password da dentro l'app (cliente e addetta): l'email resta quella dell'invito, si cambia solo la password
export function ChangePasswordBox({ email }) {
  const [open, setOpen] = useState(false);
  if (!email) return null;
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="w-full border border-gray-300 rounded-xl py-2.5 text-sm font-semibold text-gray-800 mt-3">Cambia password</button>
    );
  }
  return (
    <ForgotPasswordFlow
      fixedEmail={email}
      title="Cambia password"
      onRequestOtp={(e) => api.requestPasswordResetOtp(e)}
      onReset={(e, otp, pw) => api.resetPasswordWithOtp(e, otp, pw)}
      onCancel={() => setOpen(false)}
    />
  );
}

function AuthScreen({ onLogin, onRegister, onAdminSignup, onCleanerSignup, onRequestPasswordReset, onResetPassword }) {
  const [mode, setMode] = useState("login");
  const [showAdminForm, setShowAdminForm] = useState(false);
  const [showCleanerForm, setShowCleanerForm] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [businessName, setBusinessName] = useState("");
  const [clientType, setClientType] = useState("privato");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [sameAddress, setSameAddress] = useState(true);
  const [billingName, setBillingName] = useState("");
  const [billingVat, setBillingVat] = useState("");
  const [billingAddress, setBillingAddress] = useState("");

  const submitLogin = async () => {
    setError("");
    setBusy(true);
    try {
      const res = await onLogin(loginEmail.trim(), loginPassword);
      if (!res.ok) setError(res.error);
    } catch (e) {
      console.error(e);
      setError("Errore imprevisto: " + (e.message || String(e)));
    } finally {
      setBusy(false);
    }
  };

  const submitRegister = async () => {
    setError("");
    if (!businessName.trim()) {
      setError("Inserisci il nome della struttura.");
      return;
    }
    if (!email.trim()) {
      setError("Inserisci un'email.");
      return;
    }
    if (!deliveryAddress.trim()) {
      setError("Inserisci l'indirizzo di consegna.");
      return;
    }
    if (!phone.trim()) {
      setError("Inserisci il telefono del referente.");
      return;
    }
    if (clientType === "azienda") {
      if (!billingName.trim()) {
        setError("Inserisci la ragione sociale.");
        return;
      }
      if (!/^\d{11}$/.test(billingVat.trim())) {
        setError("Inserisci una partita IVA valida (11 cifre).");
        return;
      }
    }
    if (!password || password !== confirmPassword) {
      setError("Le password non coincidono.");
      return;
    }
    setBusy(true);
    try {
      const res = await onRegister({
        businessName: businessName.trim(),
        clientType,
        email: email.trim(),
        password,
        deliveryAddress: deliveryAddress.trim(),
        phone: phone.trim(),
        billingName: clientType === "azienda" ? billingName.trim() : "",
        billingVat: clientType === "azienda" ? billingVat.trim() : "",
        billingAddress:
          clientType === "azienda" ? (sameAddress ? deliveryAddress.trim() : billingAddress.trim()) : "",
      });
      if (!res.ok) setError(res.error);
    } catch (e) {
      console.error(e);
      setError("Errore imprevisto: " + (e.message || String(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-6 pt-6 pb-8 h-full overflow-y-auto">
      <div className="flex justify-center mb-4">
        <img src="/logo.png" alt="LavaBNB" className="h-9" />
      </div>
      <p className="text-gray-500 text-sm mb-5">Accedi o registra la tua struttura</p>

      <div className="flex bg-gray-100 rounded-full p-1 mb-5">
        <Pill
          active={mode === "login"}
          onClick={() => {
            setMode("login");
            setError("");
          }}
          icon="🔑"
        >
          Accedi
        </Pill>
        <Pill
          active={mode === "register"}
          onClick={() => {
            setMode("register");
            setError("");
          }}
          icon="🏨"
        >
          Registrati
        </Pill>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-600 text-sm rounded-xl px-3 py-2 mb-4">
          {error}
        </div>
      )}

      {mode === "login" ? (
        <div>
          <input
            placeholder="Email"
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <input
            placeholder="Password"
            type="password"
            value={loginPassword}
            onChange={(e) => setLoginPassword(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <button
            disabled={busy}
            onClick={submitLogin}
            className="w-full bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-3 font-bold"
          >
            Accedi
          </button>
          {!showForgot ? (
            <button
              onClick={() => setShowForgot(true)}
              className="text-xs font-semibold text-gray-500 underline mt-3"
            >
              Password dimenticata?
            </button>
          ) : (
            <ForgotPasswordFlow
              onRequestOtp={onRequestPasswordReset}
              onReset={onResetPassword}
              onCancel={() => setShowForgot(false)}
            />
          )}
        </div>
      ) : (
        <div>
          <div className="text-xs font-semibold text-gray-500 mb-2">Tipo di cliente</div>
          <div className="flex gap-2 mb-3">
            <button
              onClick={() => setClientType("privato")}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold border ${
                clientType === "privato"
                  ? "bg-gray-900 text-white border-gray-900"
                  : "border-gray-300 text-gray-700"
              }`}
            >
              Privato
            </button>
            <button
              onClick={() => setClientType("azienda")}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold border ${
                clientType === "azienda"
                  ? "bg-gray-900 text-white border-gray-900"
                  : "border-gray-300 text-gray-700"
              }`}
            >
              Azienda
            </button>
          </div>
          <input
            placeholder="Nome struttura (es. Hotel Sole)"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <input
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <input
            placeholder="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <input
            placeholder="Conferma password"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />

          <div className="text-xs font-semibold text-gray-500 mt-2 mb-2">Consegna e contatto</div>
          <input
            placeholder="Indirizzo di consegna"
            value={deliveryAddress}
            onChange={(e) => setDeliveryAddress(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <input
            placeholder="Telefono del referente"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />

          {clientType === "azienda" && (
            <>
              <div className="text-xs font-semibold text-gray-500 mt-2 mb-2">Dati di fatturazione</div>
              <input
                placeholder="Ragione sociale"
                value={billingName}
                onChange={(e) => setBillingName(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
              />
              <input
                placeholder="Partita IVA (11 cifre)"
                value={billingVat}
                onChange={(e) => setBillingVat(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
              />
              <label className="flex items-center gap-2 mb-3 select-none">
                <input
                  type="checkbox"
                  checked={sameAddress}
                  onChange={(e) => setSameAddress(e.target.checked)}
                  className="w-4 h-4 accent-gray-900"
                />
                <span className="text-sm text-gray-600">
                  Indirizzo di fatturazione uguale a quello di consegna
                </span>
              </label>
              {!sameAddress && (
                <input
                  placeholder="Indirizzo di fatturazione"
                  value={billingAddress}
                  onChange={(e) => setBillingAddress(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
                />
              )}
            </>
          )}

          <button
            disabled={busy}
            onClick={submitRegister}
            className="w-full bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-3 font-bold mt-2"
          >
            Crea account
          </button>
        </div>
      )}

      <div className="mt-8 pt-5 border-t border-gray-100">
        {onCleanerSignup && (
          <div className="mb-4">
            {!showCleanerForm ? (
              <button onClick={() => setShowCleanerForm(true)} className="text-xs font-semibold text-gray-600 underline">
                Ti ha invitato la lavanderia (cliente o addetta)? Attiva il tuo account
              </button>
            ) : (
              <CleanerSignupForm onSubmit={onCleanerSignup} onCancel={() => setShowCleanerForm(false)} />
            )}
          </div>
        )}
        {!showAdminForm ? (
          <button
            onClick={() => setShowAdminForm(true)}
            className="text-xs font-semibold text-gray-400 underline"
          >
            Sei il titolare della lavanderia? Crea qui il tuo accesso amministratore
          </button>
        ) : (
          <AdminSignupForm onSubmit={onAdminSignup} onCancel={() => setShowAdminForm(false)} />
        )}
      </div>
    </div>
  );
}

function AddressForm({ initial, onSave, onCancel, hideDefault = false, saveLabel = "Salva" }) {
  const [label, setLabel] = useState(initial?.label || "");
  const [address, setAddress] = useState(initial?.address || "");
  const [intercom, setIntercom] = useState(initial?.intercom || "");
  const [floor, setFloor] = useState(initial?.floor || "");
  const [unit, setUnit] = useState(initial?.unit || "");
  const [notes, setNotes] = useState(initial?.notes || "");
  const [isDefault, setIsDefault] = useState(initial?.isDefault ?? !initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError("");
    if (!label.trim()) {
      setError("Dai un nome a questa struttura (es. \"Hotel Duomo\").");
      return;
    }
    if (!address.trim()) {
      setError("Inserisci l'indirizzo completo.");
      return;
    }
    setBusy(true);
    const res = await onSave({
      label: label.trim(),
      address: address.trim(),
      intercom: intercom.trim(),
      floor: floor.trim(),
      unit: unit.trim(),
      notes: notes.trim(),
      isDefault,
    });
    setBusy(false);
    if (res && res.ok === false) setError(res.error);
  };

  return (
    <div className="border border-gray-200 rounded-2xl p-4">
      {error && <div className="text-xs text-rose-600 mb-2">{error}</div>}
      <input
        placeholder="Nome struttura (es. Hotel Duomo)"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
      />
      <input
        placeholder="Indirizzo completo"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
      />
      <div className="flex gap-2 mb-2">
        <input
          placeholder="Piano"
          value={floor}
          onChange={(e) => setFloor(e.target.value)}
          className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
        />
        <input
          placeholder="Interno"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
        />
      </div>
      <input
        placeholder="Citofono"
        value={intercom}
        onChange={(e) => setIntercom(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
      />
      <textarea
        placeholder="Note per la consegna (facoltativo)"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={2}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
      />
      {!hideDefault && (
      <label className="flex items-center gap-2 mb-3 select-none">
        <input
          type="checkbox"
          checked={isDefault}
          onChange={(e) => setIsDefault(e.target.checked)}
          className="w-4 h-4 accent-gray-900"
        />
        <span className="text-sm text-gray-600">Usa come struttura predefinita</span>
      </label>
      )}
      <div className="flex gap-2">
        <button
          disabled={busy}
          onClick={submit}
          className="flex-1 bg-gray-900 disabled:bg-gray-300 text-white rounded-lg py-2 text-sm font-semibold"
        >
          {busy ? "Salvataggio..." : saveLabel}
        </button>
        <button
          onClick={onCancel}
          className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold"
        >
          Annulla
        </button>
      </div>
    </div>
  );
}

function AddressList({ addresses, onAdd, onEdit, onDelete, addLabel = "+ Aggiungi struttura" }) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  return (
    <div>
      {addresses.map((a) =>
        editingId === a.id ? (
          <div key={a.id} className="mb-3">
            <AddressForm
              initial={a}
              onSave={async (fields) => {
                const res = await onEdit(a.id, fields);
                if (res && res.ok !== false) setEditingId(null);
                return res;
              }}
              onCancel={() => setEditingId(null)}
            />
          </div>
        ) : (
          <div key={a.id} className="border border-gray-200 rounded-2xl p-4 mb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-bold text-gray-900 text-sm">{a.label}</span>
                {a.isDefault && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600">
                    PREDEFINITO
                  </span>
                )}
              </div>
            </div>
            <div className="text-sm text-gray-600 mt-1">{a.address}</div>
            <div className="text-xs text-gray-400 mt-0.5">
              {[a.floor && `Piano ${a.floor}`, a.unit && `Interno ${a.unit}`, a.intercom && `Citofono: ${a.intercom}`]
                .filter(Boolean)
                .join(" • ")}
            </div>
            {a.notes && <div className="text-xs text-gray-400 mt-0.5">{a.notes}</div>}
            <div className="flex gap-3 mt-2">
              <button
                onClick={() => setEditingId(a.id)}
                className="text-xs font-semibold text-gray-500 underline"
              >
                Modifica
              </button>
              {confirmDeleteId === a.id ? (
                <span className="flex items-center gap-2 text-xs">
                  <span className="text-rose-600">Eliminare?</span>
                  <button onClick={() => onDelete(a.id)} className="font-semibold text-rose-600 underline">
                    Sì
                  </button>
                  <button
                    onClick={() => setConfirmDeleteId(null)}
                    className="font-semibold text-gray-500 underline"
                  >
                    No
                  </button>
                </span>
              ) : (
                <button
                  onClick={() => setConfirmDeleteId(a.id)}
                  className="text-xs font-semibold text-rose-500 underline"
                >
                  Elimina
                </button>
              )}
            </div>
          </div>
        )
      )}

      {adding ? (
        <AddressForm
          onSave={async (fields) => {
            const res = await onAdd(fields);
            if (res && res.ok !== false) setAdding(false);
            return res;
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button
          data-tour="add-struttura"
          onClick={() => setAdding(true)}
          className="w-full border border-dashed border-gray-300 text-gray-700 rounded-xl py-2.5 text-sm font-semibold"
        >
          {addLabel}
        </button>
      )}
    </div>
  );
}

function AddressesScreen({ client, addresses, onBack, onAdd, onEdit, onDelete }) {
  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader title="Le mie strutture" subtitle="Gestisci gli indirizzi di consegna" onBack={onBack} />
      {addresses.length === 0 && (
        <p className="text-gray-400 text-sm mb-4">
          Non hai ancora salvato nessuna struttura. Aggiungine una per poter creare un ordine.
        </p>
      )}
      <Coach id="strutture" steps={[{ target: "add-struttura", title: "Aggiungi le tue strutture", text: "Una per ogni appartamento o sede: nome, indirizzo, piano, interno e citofono. Servono a chi consegna e alle addette." }]} />
      <AddressList
        addresses={addresses}
        onAdd={(fields) => onAdd(client.id, fields)}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </div>
  );
}

function CompleteProfileScreen({ client, onComplete, onLogout, onBack }) {
  const [businessName, setBusinessName] = useState(client.name || "");
  const [clientType, setClientType] = useState(client.clientType || "privato");
  const [deliveryAddress, setDeliveryAddress] = useState(client.account.deliveryAddress || "");
  const [phone, setPhone] = useState(client.account.phone || "");
  const [billingName, setBillingName] = useState(client.account.billingName || "");
  const [billingVat, setBillingVat] = useState(client.account.billingVat || "");
  const [sameAddress, setSameAddress] = useState(
    !client.account.billingAddress || client.account.billingAddress === client.account.deliveryAddress
  );
  const [billingAddress, setBillingAddress] = useState(client.account.billingAddress || "");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError("");
    setSaved(false);
    if (!businessName.trim()) {
      setError("Inserisci il nome della struttura.");
      return;
    }
    if (!deliveryAddress.trim()) {
      setError("Inserisci l'indirizzo di consegna.");
      return;
    }
    if (!phone.trim()) {
      setError("Inserisci il telefono del referente.");
      return;
    }
    if (clientType === "azienda") {
      if (!billingName.trim()) {
        setError("Inserisci la ragione sociale.");
        return;
      }
      if (!/^\d{11}$/.test(billingVat.trim())) {
        setError("Inserisci una partita IVA valida (11 cifre).");
        return;
      }
    }
    setBusy(true);
    const res = await onComplete({
      businessName: businessName.trim(),
      clientType,
      deliveryAddress: deliveryAddress.trim(),
      phone: phone.trim(),
      billingName: clientType === "azienda" ? billingName.trim() : "",
      billingVat: clientType === "azienda" ? billingVat.trim() : "",
      billingAddress:
        clientType === "azienda" ? (sameAddress ? deliveryAddress.trim() : billingAddress.trim()) : "",
    });
    setBusy(false);
    if (res && res.ok === false) setError(res.error);
    else if (onBack) setSaved(true);
  };

  return (
    <div className="px-6 pt-6 pb-8 h-full overflow-y-auto">
      {onBack ? (
        <ScreenHeader
          title="I tuoi dati"
          subtitle="Modifica in qualsiasi momento i dati della tua struttura"
          onBack={onBack}
        />
      ) : (
        <>
          <div className="flex items-center justify-between mb-1">
            <h2 className="text-xl font-bold text-gray-900">Completa il tuo profilo</h2>
            <button
              onClick={onLogout}
              className="text-xs font-semibold text-gray-400 flex items-center gap-1"
            >
              <LogOut size={13} /> Esci
            </button>
          </div>
          <p className="text-gray-500 text-sm mb-5">
            Ci servono ancora alcuni dati prima di attivare il tuo account.
          </p>
        </>
      )}
      {saved && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm rounded-xl px-3 py-2 mb-4">
          Dati aggiornati con successo.
        </div>
      )}
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-600 text-sm rounded-xl px-3 py-2 mb-4">
          {error}
        </div>
      )}
      <div className="text-xs font-semibold text-gray-500 mb-2">Tipo di cliente</div>
      <div className="flex gap-2 mb-3">
        <button
          onClick={() => setClientType("privato")}
          className={`flex-1 rounded-lg py-2 text-sm font-semibold border ${
            clientType === "privato" ? "bg-gray-900 text-white border-gray-900" : "border-gray-300 text-gray-700"
          }`}
        >
          Privato
        </button>
        <button
          onClick={() => setClientType("azienda")}
          className={`flex-1 rounded-lg py-2 text-sm font-semibold border ${
            clientType === "azienda" ? "bg-gray-900 text-white border-gray-900" : "border-gray-300 text-gray-700"
          }`}
        >
          Azienda
        </button>
      </div>
      <input
        placeholder="Nome struttura"
        value={businessName}
        onChange={(e) => setBusinessName(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
      />
      <input
        placeholder="Indirizzo di consegna"
        value={deliveryAddress}
        onChange={(e) => setDeliveryAddress(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
      />
      <input
        placeholder="Telefono del referente"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
      />
      {clientType === "azienda" && (
        <>
          <input
            placeholder="Ragione sociale"
            value={billingName}
            onChange={(e) => setBillingName(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <input
            placeholder="Partita IVA (11 cifre)"
            value={billingVat}
            onChange={(e) => setBillingVat(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <label className="flex items-center gap-2 mb-3 select-none">
            <input
              type="checkbox"
              checked={sameAddress}
              onChange={(e) => setSameAddress(e.target.checked)}
              className="w-4 h-4 accent-gray-900"
            />
            <span className="text-sm text-gray-600">
              Indirizzo di fatturazione uguale a quello di consegna
            </span>
          </label>
          {!sameAddress && (
            <input
              placeholder="Indirizzo di fatturazione"
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
            />
          )}
        </>
      )}
      <button
        disabled={busy}
        onClick={submit}
        className="w-full bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-3 font-bold mt-2"
      >
        {busy ? "Salvataggio..." : onBack ? "Salva modifiche" : "Salva e continua"}
      </button>
      {onBack && (
        <div className="mt-6 pt-4 border-t border-gray-100">
          <div className="text-xs text-gray-500">Email dell'account: <b className="text-gray-800">{client.account.email}</b></div>
          <ChangePasswordBox email={client.account.email} />
        </div>
      )}
    </div>
  );
}

function RecoverProfileScreen({ email, onComplete, onLogout }) {
  const [businessName, setBusinessName] = useState("");
  const [clientType, setClientType] = useState("privato");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [billingName, setBillingName] = useState("");
  const [billingVat, setBillingVat] = useState("");
  const [sameAddress, setSameAddress] = useState(true);
  const [billingAddress, setBillingAddress] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError("");
    if (!businessName.trim()) {
      setError("Inserisci il nome della struttura.");
      return;
    }
    if (!deliveryAddress.trim()) {
      setError("Inserisci l'indirizzo di consegna.");
      return;
    }
    if (!phone.trim()) {
      setError("Inserisci il telefono del referente.");
      return;
    }
    if (clientType === "azienda") {
      if (!billingName.trim()) {
        setError("Inserisci la ragione sociale.");
        return;
      }
      if (!/^\d{11}$/.test(billingVat.trim())) {
        setError("Inserisci una partita IVA valida (11 cifre).");
        return;
      }
    }
    setBusy(true);
    try {
      const res = await onComplete({
        businessName: businessName.trim(),
        clientType,
        deliveryAddress: deliveryAddress.trim(),
        phone: phone.trim(),
        billingName: clientType === "azienda" ? billingName.trim() : "",
        billingVat: clientType === "azienda" ? billingVat.trim() : "",
        billingAddress:
          clientType === "azienda" ? (sameAddress ? deliveryAddress.trim() : billingAddress.trim()) : "",
      });
      if (!res.ok) setError(res.error);
    } catch (e) {
      setError("Errore imprevisto: " + (e.message || String(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-6 pt-6 pb-8 h-full overflow-y-auto">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-xl font-bold text-gray-900">Completa la registrazione</h2>
        <button
          onClick={onLogout}
          className="text-xs font-semibold text-gray-400 flex items-center gap-1"
        >
          <LogOut size={13} /> Esci
        </button>
      </div>
      <p className="text-gray-500 text-sm mb-5">
        Il tuo accesso ({email}) esiste già, ma mancano ancora i dati della tua struttura.
        Completali qui sotto per continuare.
      </p>
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-600 text-sm rounded-xl px-3 py-2 mb-4">
          {error}
        </div>
      )}
      <div className="text-xs font-semibold text-gray-500 mb-2">Tipo di cliente</div>
      <div className="flex gap-2 mb-3">
        <button
          onClick={() => setClientType("privato")}
          className={`flex-1 rounded-lg py-2 text-sm font-semibold border ${
            clientType === "privato" ? "bg-gray-900 text-white border-gray-900" : "border-gray-300 text-gray-700"
          }`}
        >
          Privato
        </button>
        <button
          onClick={() => setClientType("azienda")}
          className={`flex-1 rounded-lg py-2 text-sm font-semibold border ${
            clientType === "azienda" ? "bg-gray-900 text-white border-gray-900" : "border-gray-300 text-gray-700"
          }`}
        >
          Azienda
        </button>
      </div>
      <input
        placeholder="Nome struttura"
        value={businessName}
        onChange={(e) => setBusinessName(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
      />
      <input
        placeholder="Indirizzo di consegna"
        value={deliveryAddress}
        onChange={(e) => setDeliveryAddress(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
      />
      <input
        placeholder="Telefono del referente"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
      />
      {clientType === "azienda" && (
        <>
          <input
            placeholder="Ragione sociale"
            value={billingName}
            onChange={(e) => setBillingName(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <input
            placeholder="Partita IVA (11 cifre)"
            value={billingVat}
            onChange={(e) => setBillingVat(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
          />
          <label className="flex items-center gap-2 mb-3 select-none">
            <input
              type="checkbox"
              checked={sameAddress}
              onChange={(e) => setSameAddress(e.target.checked)}
              className="w-4 h-4 accent-gray-900"
            />
            <span className="text-sm text-gray-600">
              Indirizzo di fatturazione uguale a quello di consegna
            </span>
          </label>
          {!sameAddress && (
            <input
              placeholder="Indirizzo di fatturazione"
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3"
            />
          )}
        </>
      )}
      <button
        disabled={busy}
        onClick={submit}
        className="w-full bg-gray-900 disabled:bg-gray-300 text-white rounded-xl py-3 font-bold mt-2"
      >
        Salva e continua
      </button>
    </div>
  );
}

function NoProfileScreen({ email, onRetry, onLogout, onCreateProfile }) {
  const [showRecover, setShowRecover] = useState(false);

  if (showRecover) {
    return (
      <RecoverProfileScreen email={email} onComplete={onCreateProfile} onLogout={onLogout} />
    );
  }

  return (
    <div className="p-6 flex flex-col h-full">
      <p className="text-sm text-gray-500 mb-2">
        Il tuo accesso ({email}) è valido, ma non troviamo ancora un profilo collegato.
      </p>
      <p className="text-sm text-gray-500 mb-5">
        Se ti sei appena registrato come <b>amministratore</b>, assicurati che la riga SQL di
        attivazione sia stata eseguita, poi premi "Riprova". Se invece ti sei registrato come{" "}
        <b>cliente</b> e la registrazione non si è completata, puoi creare qui i dati della tua
        struttura.
      </p>
      <div className="flex gap-2 mb-3">
        <button
          onClick={onRetry}
          className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold text-gray-800"
        >
          Riprova
        </button>
        <button
          onClick={onLogout}
          className="flex-1 border border-gray-300 rounded-lg py-2 text-sm font-semibold text-gray-800"
        >
          Esci
        </button>
      </div>
      <button
        onClick={() => setShowRecover(true)}
        className="text-xs font-semibold text-gray-400 underline text-left"
      >
        Sono un cliente: crea qui i dati della mia struttura
      </button>
    </div>
  );
}

function WaitingActivationScreen({ clientName, onLogout }) {
  return (
    <div className="px-6 pt-5 flex flex-col h-full">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-gray-900">Ciao, {clientName}!</h2>
        <button
          onClick={onLogout}
          className="text-xs font-semibold text-gray-400 flex items-center gap-1"
        >
          <LogOut size={13} /> Esci
        </button>
      </div>
      <div className="flex-1 flex flex-col items-center justify-center text-center px-4">
        <div className="text-4xl mb-4">⏳</div>
        <div className="font-bold text-gray-900 mb-2">Account creato con successo</div>
        <p className="text-gray-500 text-sm">
          La lavanderia sta configurando il listino prezzi per la tua struttura. Appena sarà pronto
          potrai iniziare a creare ordini.
        </p>
      </div>
    </div>
  );
}

// ================= VISTA CLIENTE (root) =================
// Spese delle pulizie (separate dalla biancheria), solo se il servizio è attivo: prezzo concordato per appartamento
function PulizieSpese({ client, year }) {
  const pz = usePulizie();
  if (!pz.services[client.id]?.pulizie) return null;
  const apts = pz.apartments.filter((a) => a.clientId === client.id);
  const done = pz.cleanings.filter((c) => c.status === "fatta" && c.date.startsWith(String(year)) && apts.some((a) => a.id === c.apartmentId));
  const price = (c) => Number(apts.find((a) => a.id === c.apartmentId)?.price) || 0;
  const tot = done.reduce((t, c) => t + price(c), 0);
  const perMonth = Array(12).fill(null).map(() => ({ n: 0, v: 0 }));
  done.forEach((c) => { const m = Number(c.date.slice(5, 7)) - 1; perMonth[m].n++; perMonth[m].v += price(c); });
  const perApt = apts.map((a) => ({ a, n: done.filter((c) => c.apartmentId === a.id).length })).filter((x) => x.n);
  return (
    <div className="border border-gray-200 rounded-2xl p-4 mb-5">
      <div className="flex items-start justify-between">
        <div>
          <div className="font-bold text-gray-900 text-sm">Pulizie {year}</div>
          <div className="text-[11px] text-gray-400">Separate dalla biancheria · IVA esclusa</div>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold text-gray-900">{euro(tot)}</div>
          <div className="text-[11px] text-gray-500">{done.length} pulizie</div>
        </div>
      </div>
      {perApt.length > 0 && (
        <div className="mt-3 space-y-1">
          {perApt.map(({ a, n }) => (
            <div key={a.id} className="flex justify-between text-xs text-gray-600"><span>{a.name} · {n} × {euro(Number(a.price) || 0)}</span><b>{euro(n * (Number(a.price) || 0))}</b></div>
          ))}
        </div>
      )}
      {done.length > 0 && (
        <div className="mt-3 pt-3 border-t border-gray-100 grid grid-cols-4 gap-1">
          {perMonth.map((m, i) => (m.n ? (
            <div key={i} className="text-[11px] text-gray-600 bg-gray-50 rounded-lg px-2 py-1"><div className="font-semibold">{MONTH_NAMES[i]}</div>{m.n} · {euro(m.v)}</div>
          ) : null))}
        </div>
      )}
    </div>
  );
}

// Riepilogo del cliente: consegne e spese dell'anno in corso, mese per mese
function ClientYearDashboard({ client, orders, onOpenOrder }) {
  const year = new Date().getFullYear();
  const lastMonth = new Date().getMonth();
  const withVat = (o) => o.total * (o.paymentMethod === "carta" ? 1.22 : 1);
  const delivered = orders.filter(
    (o) => o.status === "consegnato" && revenueMonthKey(o).slice(0, 4) === String(year)
  );
  const inCorso = orders.filter((o) => o.status !== "consegnato").length;
  const spesa = delivered.reduce((s, o) => s + withVat(o), 0);
  const pezzi = delivered.reduce((s, o) => s + o.items.reduce((t, it) => t + it.qty, 0), 0);
  const perMonth = Array(12).fill(0);
  delivered.forEach((o) => {
    perMonth[Number(revenueMonthKey(o).slice(5, 7)) - 1] += withVat(o);
  });
  const max = Math.max(1, ...perMonth);
  const hasVat = delivered.some((o) => o.paymentMethod === "carta");
  const sorted = [...delivered].sort((a, b) =>
    `${b.deliveryDate}T${b.deliveryTime || ""}`.localeCompare(`${a.deliveryDate}T${a.deliveryTime || ""}`)
  );

  return (
    <div className="px-6 pt-5 pb-8">
      <ScreenHeader title="Riepilogo" subtitle={`I tuoi ordini consegnati nel ${year}`} />

      <div className="grid grid-cols-2 gap-3 mb-3">
        <div className="border border-gray-200 rounded-2xl p-4">
          <div className="text-xs text-gray-500">Spesa {year}</div>
          <div className="text-xl font-bold mt-1 text-gray-900">{euro(spesa)}</div>
          {hasVat && <div className="text-[11px] text-gray-400">IVA inclusa</div>}
        </div>
        <div className="border border-gray-200 rounded-2xl p-4">
          <div className="text-xs text-gray-500">Consegne {year}</div>
          <div className="text-xl font-bold mt-1 text-gray-900">{delivered.length}</div>
          <div className="text-[11px] text-gray-400">{pezzi} pezzi lavati</div>
        </div>
      </div>
      {inCorso > 0 && (
        <p className="text-xs text-gray-500 mb-4">
          Hai anche {inCorso} {inCorso === 1 ? "ordine in corso" : "ordini in corso"}, che verranno contati alla consegna.
        </p>
      )}

      <div className="border border-gray-200 rounded-2xl p-4 mb-5">
        <div className="font-bold text-gray-900 text-sm mb-3">Spesa mese per mese</div>
        <div className="flex items-end gap-1 h-28">
          {perMonth.map((v, m) => (
            <div key={m} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
              <div className="w-full flex items-end flex-1">
                <div
                  className={`w-full rounded-t-sm ${m > lastMonth ? "bg-gray-100" : "bg-emerald-500"}`}
                  style={{ height: `${m > lastMonth ? 2 : Math.max((v / max) * 100, v > 0 ? 3 : 1)}%` }}
                  title={`${MONTH_FULL[m]}: ${euro(v)}`}
                />
              </div>
              <div className="text-[9px] text-gray-400">{MONTH_NAMES[m]}</div>
            </div>
          ))}
        </div>
      </div>

      <PulizieSpese client={client} year={year} />

      {sorted.length === 0 ? (
        <p className="text-gray-400 text-sm py-8 text-center">Nessuna consegna quest'anno.</p>
      ) : (
        <OrdersByMonth
          orders={sorted}
          withVat
          renderOrder={(o) => (
            <OrderCompactRow key={o.id} order={o} fallbackName={client.name} onOpen={onOpenOrder} />
          )}
        />
      )}
    </div>
  );
}

function ClienteDashboard({ data, client, actions, onHelp, contactRef }) {
  // si apre sulla prima sezione: Pulizie, poi Guida, Biancheria, Riepilogo, Messaggi
  const [tab, setTab] = useState(null);
  if (contactRef) contactRef.current = () => setTab("messaggi");
  const [subScreen, setSubScreen] = useState("dashboard");
  const [detailOrderId, setDetailOrderId] = useState(null);
  // Avvisi chiusi in questa sessione: spariscono subito, il salvataggio nel database li tiene chiusi
  const [hiddenNotices, setHiddenNotices] = useState({});
  const dismissNotice = (order) => {
    const key = scheduleNoticeKey(order);
    setHiddenNotices((h) => ({ ...h, [order.id]: key }));
    actions.dismissScheduleNotice(order.id, key);
  };
  const withLocalDismiss = (o) =>
    hiddenNotices[o.id] ? { ...o, scheduleNoticeDismissed: hiddenNotices[o.id] } : o;
  const myAddresses = (data.addresses || []).filter((a) => a.clientId === client.id);
  // Sottoschermate con la barra in basso sempre visibile
  const withNav = (inner) => (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto">{inner}</div>
      <BottomNav
        items={bottomItems}
        active={tab}
        onChange={(k) => {
          setDetailOrderId(null);
          setSubScreen("dashboard");
          setTab(k);
        }}
      />
    </div>
  );

  const myOrders = data.orders
    .filter((o) => o.clientId === client.id)
    .sort((a, b) => b.id - a.id);
  const active = myOrders.filter((o) => o.status !== "consegnato").length;
  const daSaldare = myOrders.filter((o) => o.status === "consegnato" && o.paymentStatus === "da_pagare");
  const myNotifications = (data.notifications || []).filter(
    (n) => n.clientId === client.id && n.audience !== "staff"
  );

  // Sezioni sbloccate dalla lavanderia per questo cliente
  const pulizieState = usePulizie();
  const extra = pulizieState.services[client.id] || {};
  // Le strutture della biancheria diventano anche appartamenti per pulizie e guida
  const strutture = (data.addresses || []).filter((a) => a.clientId === client.id);
  useEffect(() => {
    if ((extra.pulizie || extra.guida) && pulizieState.loaded) syncFromAddresses(client.id, strutture);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extra.pulizie, extra.guida, pulizieState.loaded, strutture.length, client.id]);
  // Sezioni che la lavanderia ha scelto di mostrare a questo cliente (dal CRM); di base tutte
  const shown = { biancheria: true, riepilogo: true, pulizie: true, guida: true, ...(extra.sections || {}) };
  const bottomItems = [
    ...(extra.pulizie && shown.pulizie !== false ? [{ key: "pulizie", label: "Pulizie", icon: <Sparkles size={18} />, badge: (pendingReview(pulizieState, client.id) ? 1 : 0) + pulizieState.notifications.filter((n) => n.to === `client:${client.id}` && !n.read && ["segnalazione", "conferma", "prenotazione", "info"].includes(n.kind)).length }] : []),
    ...(extra.guida && shown.guida !== false
      ? [{ key: "guida", label: "Guida", icon: <BookOpen size={18} />, badge: pulizieState.requests.filter((r) => r.status === "nuova" && pulizieState.apartments.some((a) => a.id === r.apartmentId && a.clientId === client.id)).length }]
      : []),
    ...(shown.biancheria !== false ? [{ key: "ordini", label: "Biancheria", icon: <Shirt size={18} /> }] : []),
    ...(shown.riepilogo !== false ? [{ key: "riepilogo", label: "Riepilogo", icon: <BarChart3 size={18} /> }] : []),
    { key: "messaggi", label: "Messaggi", icon: <MessageSquare size={18} /> },
  ];
  const tabNow = tab && bottomItems.some((it) => it.key === tab) ? tab : bottomItems[0]?.key || "messaggi";
  // "Primi passi": si vedono nella prima sezione che il cliente apre
  const firstSteps = [
          shown.biancheria !== false && { key: "strutture", title: "Aggiungi le tue strutture", text: "Indirizzo, piano e citofono di ogni appartamento", done: myAddresses.length > 0, go: () => setSubScreen("addresses") },
          shown.biancheria !== false && { key: "ordine", title: "Fai il primo ordine", text: "Scegli i capi e quando consegnarli", done: myOrders.length > 0, go: () => setSubScreen("newOrder") },
          extra.pulizie && shown.pulizie !== false && { key: "calendario", title: "Collega il calendario delle prenotazioni", text: "Così le pulizie si creano da sole", done: pulizieState.apartments.some((a) => a.clientId === client.id && a.icalLinks.length > 0), go: () => setTab("pulizie") },
          extra.guida && shown.guida !== false && { key: "guida", title: "Prepara la guida per gli ospiti", text: "Wi-Fi, arrivo e consigli in una pagina", done: pulizieState.apartments.some((a) => a.clientId === client.id && ((pulizieState.guides[a.id] || {}).sections || []).length > 0), go: () => setTab("guida") },
        ];

  // Se la sezione aperta è stata nascosta, si passa alla prima disponibile
  useEffect(() => {
    if (!tab || !bottomItems.some((it) => it.key === tab)) setTab(bottomItems[0]?.key || "messaggi");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown.biancheria, shown.riepilogo, shown.pulizie, shown.guida, extra.pulizie, extra.guida]);

  if ((tabNow === "pulizie" && extra.pulizie && shown.pulizie !== false) || (tabNow === "guida" && extra.guida && shown.guida !== false)) {
    return (
      <div className="flex flex-col h-full relative">
        <div className="flex-1 overflow-y-auto">
          {tabNow === bottomItems[0]?.key && <div className="px-6 pt-5 -mb-3"><FirstSteps steps={firstSteps} /></div>}
          {tabNow === "pulizie" ? <PulizieHostScreen client={client} /> : <GuidaHostScreen client={client} />}
        </div>
        <BottomNav items={bottomItems} active={tabNow} onChange={setTab} />
        <RatingPrompt client={client} />
      </div>
    );
  }

  if (tabNow === "messaggi") {
    return (
      <div className="flex flex-col h-full">
        <div className="flex-1 overflow-y-auto">
          {onHelp && (
            <button onClick={onHelp} className="mx-6 mt-5 -mb-2 w-[calc(100%-3rem)] flex items-center justify-between rounded-2xl px-4 py-3 text-left" style={{ background: "#FFE3EC" }}>
              <span><span className="block text-sm font-bold text-gray-900">Aiuto e domande frequenti</span><span className="block text-xs text-gray-600">Rivedi il tutorial o trova una risposta veloce</span></span>
              <span className="text-lg font-bold" style={{ color: "#FF5F8D" }}>›</span>
            </button>
          )}
          <MessaggiScreen notifications={myNotifications} />
        </div>
        <BottomNav items={bottomItems} active={tabNow} onChange={setTab} />
      </div>
    );
  }

  if (detailOrderId) {
    const found = myOrders.find((o) => o.id === detailOrderId);
    if (found) {
      const order = withLocalDismiss(found);
      return (
        <div className="flex flex-col h-full">
          <div className="flex-1 overflow-y-auto px-6 pt-5 pb-6">
            <ScreenHeader
              title={`Ordine #${order.id}`}
              subtitle="Dettagli dell'ordine"
              onBack={() => setDetailOrderId(null)}
            />
            <ClienteOrderCard
              order={order}
              onSendMessage={actions.sendOrderMessage}
              returns={data.returns}
              addresses={myAddresses}
              onUpdateAddress={actions.updateOrderAddress}
              onUpdateSlots={actions.updateOrderSlots}
              onDismissNotice={dismissNotice}
            />
          </div>
          <BottomNav
            items={bottomItems}
            active={tabNow}
            onChange={(k) => {
              setDetailOrderId(null);
              setSubScreen("dashboard");
              setTab(k);
            }}
          />
        </div>
      );
    }
  }

  if (tabNow === "riepilogo") {
    return (
      <div className="flex flex-col h-full">
        <div className="flex-1 overflow-y-auto">
          <ClientYearDashboard client={client} orders={myOrders} onOpenOrder={setDetailOrderId} />
        </div>
        <BottomNav
          items={bottomItems}
          active={tabNow}
          onChange={(k) => {
            setSubScreen("dashboard");
            setTab(k);
          }}
        />
      </div>
    );
  }

  if (subScreen === "newOrder") {
    const lastOrder = myOrders.filter((o) => o.status === "consegnato").sort((a, b) => b.id - a.id)[0] || null;
    return (
      <NewOrderScreen
        client={client}
        catalog={data.catalog}
        lastOrder={lastOrder}
        addresses={(data.addresses || []).filter((a) => a.clientId === client.id)}
        onAddAddress={actions.createAddress}
        onBack={() => setSubScreen("dashboard")}
        onCreate={async (payload) => {
          const res = await actions.addOrder({ clientId: client.id, paymentMethod: client.paymentMethod, ...payload });
          if (res.ok) setSubScreen("dashboard");
          return res;
        }}
      />
    );
  }

  if (subScreen === "profilo") {
    return withNav(
      <CompleteProfileScreen
        client={client}
        onComplete={(fields) => actions.completeProfile(client.id, fields)}
        onBack={() => setSubScreen("dashboard")}
      />
    );
  }

  if (subScreen === "addresses") {
    return withNav(
      <AddressesScreen
        client={client}
        addresses={(data.addresses || []).filter((a) => a.clientId === client.id)}
        onBack={() => setSubScreen("dashboard")}
        onAdd={actions.createAddress}
        onEdit={actions.updateAddress}
        onDelete={actions.deleteAddress}
      />
    );
  }

  if (subScreen === "saldare") {
    return withNav(
      <SaldareScreen
        orders={daSaldare}
        onBack={() => setSubScreen("dashboard")}
      />
    );
  }

  if (subScreen === "cronologia") {
    return withNav(
      <div className="px-6 pt-5 pb-6">
        <ScreenHeader
          title="Cronologia"
          subtitle="Tutti i tuoi ordini"
          onBack={() => setSubScreen("dashboard")}
        />
        {myOrders.length === 0 && (
          <p className="text-gray-400 text-sm py-8 text-center">Nessun ordine ancora.</p>
        )}
        {myOrders.map((o) => (
          <OrderCompactRow
            key={o.id}
            order={o}
            fallbackName={client.name}
            onOpen={setDetailOrderId}
            borderClass={orderListBorder(o, "client")}
          />
        ))}
      </div>
    );
  }

  const activeOrders = myOrders.filter((o) => o.status !== "consegnato");

  return (
    <div className="flex flex-col h-full relative">
      <RatingPrompt client={client} />
      <div className="flex-1 overflow-y-auto px-6 pt-5">
        <div className="flex justify-center mb-4">
          <img src="/logo.png" alt="LavaBNB" className="h-7" />
        </div>
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-2xl font-bold text-gray-900">Ciao, {client.name}! 👋</h2>
          <div className="flex items-center gap-3 shrink-0">
            {onHelp && <span data-tour="aiuto"><HelpButton onClick={onHelp} /></span>}
            <button
              onClick={() => setSubScreen("profilo")}
              className="text-xs font-semibold text-gray-400 flex items-center gap-1"
            >
              <Settings size={13} /> I miei dati
            </button>
            <button
              onClick={actions.logout}
              className="text-xs font-semibold text-gray-400 flex items-center gap-1"
            >
              <LogOut size={13} /> Esci
            </button>
          </div>
        </div>
        <button
          onClick={() => setSubScreen("addresses")}
          className="text-xs font-semibold text-gray-400 flex items-center gap-1 mb-1"
        >
          <Home size={13} /> Le mie strutture ({(data.addresses || []).filter((a) => a.clientId === client.id).length})
        </button>
        <p className="text-gray-500 mt-1 mb-5">Gestisci i tuoi ordini di biancheria</p>
        <FirstSteps steps={firstSteps} />
        <Coach id="home" steps={[
          { target: "primi-passi", title: "Da dove iniziare", text: "Segui questi passi: ognuno ti porta nel posto giusto e ti spiega cosa fare." },
          { target: "nuovo-ordine", title: "Nuovo ordine", text: "Da qui ordini la biancheria quando vuoi." },
          { target: "aiuto", title: "Aiuto", text: "Se hai un dubbio tocca ?: trovi la guida e le domande frequenti." },
        ]} />

        <button
          data-tour="nuovo-ordine"
          onClick={() => setSubScreen("newOrder")}
          className="w-full bg-gray-900 text-white rounded-xl py-3.5 font-bold flex items-center justify-center gap-2 mb-5"
        >
          <Plus size={18} /> Nuovo Ordine
        </button>

        <div className="flex gap-4 mb-6">
          <StatCard value={active} label="Ordini Attivi" />
        </div>

        <button
          onClick={() => setSubScreen("saldare")}
          className="w-full border border-gray-200 rounded-2xl p-4 mb-6 text-left flex items-center justify-between"
        >
          <div>
            <div className="text-xs text-gray-500">Da Saldare</div>
            <div className={`text-2xl font-bold mt-1 ${daSaldare.length > 0 ? "text-rose-600" : "text-gray-900"}`}>
              {daSaldare.length}
            </div>
          </div>
          <ChevronDown size={18} className="text-gray-400 -rotate-90" />
        </button>

        <div className="flex items-center justify-between mb-3">
          <h3 className="text-lg font-bold text-gray-900">I Tuoi Ordini</h3>
          <button
            onClick={() => setSubScreen("cronologia")}
            className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 border border-gray-200 rounded-full px-3 py-1"
          >
            <Clock size={13} /> Cronologia
          </button>
        </div>

        {activeOrders.map(withLocalDismiss).filter(needsScheduleNotice).map((o) => (
          <ScheduleChangeNotice key={`notice-${o.id}`} order={o} onDismiss={dismissNotice} showOrderId />
        ))}

        {activeOrders.length === 0 && (
          <p className="text-gray-400 text-sm py-8 text-center">
            Nessun ordine ancora. Crea il tuo primo ordine!
          </p>
        )}
        {activeOrders.map((o) => (
          <OrderCompactRow
            key={o.id}
            order={o}
            fallbackName={client.name}
            onOpen={setDetailOrderId}
            borderClass={orderListBorder(o, "client")}
          />
        ))}
      </div>

      <BottomNav items={bottomItems} active={tabNow} onChange={setTab} />
    </div>
  );
}

function ClienteView({ data, client, actions, preview }) {
  const pzv = usePulizie();
  const svc = pzv.services[client.id] || {};
  const needsProfile =
    !client.account.phone ||
    !client.account.deliveryAddress ||
    (client.clientType === "azienda" && !client.account.billingVat);
  if (needsProfile) {
    return (
      <CompleteProfileScreen
        client={client}
        onComplete={(fields) => actions.completeProfile(client.id, fields)}
        onLogout={actions.logout}
      />
    );
  }

  // Senza listino si aspetta l'attivazione, a meno che il cliente usi solo pulizie e/o guida
  if (Object.keys(client.pricing).length === 0 && !svc.pulizie && !svc.guida) {
    return <WaitingActivationScreen clientName={client.name} onLogout={actions.logout} />;
  }

  return <ClienteHome data={data} client={client} actions={actions} preview={preview} />;
}

// Cliente: tutorial al primo accesso e Aiuto (rivedi tutorial, domande frequenti)
function ClienteHome({ data, client, actions, preview }) {
  const pz = usePulizie();
  const sv = pz.services[client.id] || {};
  const shown = { biancheria: true, riepilogo: true, pulizie: true, guida: true, ...(sv.sections || {}) };
  const sections = { biancheria: shown.biancheria !== false, riepilogo: shown.riepilogo !== false, pulizie: !!sv.pulizie && shown.pulizie !== false, guida: !!sv.guida && shown.guida !== false };
  const contact = useRef(null);
  return (
    <WithOnboarding off={preview} uid={client.userId || `client-${client.id}`} kind="host" sections={sections} name={client.name} onContact={() => contact.current && contact.current()}>
      {({ openHelp }) => <ClienteDashboard data={data} client={client} actions={actions} onHelp={openHelp} contactRef={contact} />}
    </WithOnboarding>
  );
}

// ================= APP ROOT =================
function MainApp({ crm = false }) {
  // CRM aperto o no: si passa all'app del telefono senza ricaricare la pagina
  const [crmOn, setCrmOn] = useState(crm);
  const leaveCrm = () => {
    try { if (/^\/crm/.test(window.location.pathname)) window.history.replaceState(null, "", "/"); } catch (e) { /* anteprima */ }
    setCrmOn(false);
  };
  const [authUser, setAuthUser] = useState(undefined); // undefined = in caricamento, null = non loggato
  // Ruolo RFID dal database: undefined = in verifica, "operatore" = accesso solo alla Biancheria RFID
  const [rfidRole, setRfidRole] = useState(undefined);
  useEffect(() => {
    if (!authUser) {
      setRfidRole(undefined);
      return undefined;
    }
    let alive = true;
    rfidApi.whoami().then((r) => alive && setRfidRole(r.ok ? r.role : null));
    return () => {
      alive = false;
    };
  }, [authUser]);
  const [data, setData] = useState(null);
  // Dati di pulizie e guida: caricati all'accesso e aggiornati ogni minuto (notifiche, nuovi turni)
  const pz = usePulizie();
  useEffect(() => {
    if (!authUser) return undefined;
    loadFromDb();
    const t = setInterval(refreshIfIdle, 60000);
    // Quando l'app torna in primo piano (es. riaperta sul telefono) rilegge subito i dati
    const onVisible = () => document.visibilityState === "visible" && refreshIfIdle();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [authUser]);
  // Controllo kit in casa: chiede l'inventario all'addetta quando la scorta sta per finire
  useEffect(() => {
    if (!pz.loaded) return undefined;
    const t = setTimeout(runKitPlanner, 1500);
    return () => clearTimeout(t);
  }, [pz.loaded, pz.cleanings, pz.kitEvents, pz.services]);

  const refresh = useCallback(async () => {
    const fresh = await api.fetchAll();
    setData(fresh);
    return fresh;
  }, []);

  useEffect(() => {
    (async () => {
      const user = await api.getSession();
      setAuthUser(user);
      if (user) await refresh();
    })();
  }, [refresh]);

  // Le modifiche ai dati fatte da un host finiscono nel registro del CRM (con il valore di prima, per poterle annullare)
  const logHostChange = (op, id, fields) => {
    if (!data || data.isStaff) return;
    const me = data.clients.find((c) => c.userId === authUser?.id);
    if (!me) return;
    if (op === "client.profile") {
      const before = { businessName: me.name, phone: me.account.phone, deliveryAddress: me.account.deliveryAddress, billingName: me.account.billingName, billingVat: me.account.billingVat, billingAddress: me.account.billingAddress, clientType: me.clientType };
      const changed = Object.keys(fields).filter((k) => (fields[k] || "") !== (before[k] || ""));
      if (!changed.length) return;
      logChange({ who: me.name, role: "host", entity: "cliente", entityId: me.id, label: `dati aggiornati (${changed.map((k) => ({ businessName: "nome", phone: "telefono", deliveryAddress: "indirizzo consegna", billingName: "intestazione", billingVat: "partita IVA", billingAddress: "indirizzo fatturazione", clientType: "tipo cliente" })[k] || k).join(", ")})`, op, before, after: fields });
    } else if (op === "address.update") {
      const old = (data.addresses || []).find((a) => a.id === id);
      logChange({ who: me.name, role: "host", entity: "struttura", entityId: id, label: `struttura "${old?.label || fields.label || ""}" modificata`, op, before: old ? { label: old.label, address: old.address, intercom: old.intercom, floor: old.floor, unit: old.unit, notes: old.notes } : null, after: fields });
    } else if (op === "address.create") {
      logChange({ who: me.name, role: "host", entity: "struttura", entityId: id, label: `nuova struttura "${fields.label || fields.address || ""}"`, op, after: fields });
    }
  };

  const actions = {
    setClientPrice: async (clientId, itemId, price) => {
      await api.setClientPrice(clientId, itemId, price);
      await refresh();
    },
    removeClientItem: async (clientId, itemId) => {
      await api.removeClientItem(clientId, itemId);
      await refresh();
    },
    addCatalogItemForClient: async (clientId, fields) => {
      await api.addCatalogItemForClient(clientId, fields);
      await refresh();
    },
    updateCatalogItemWeight: async (itemId, weightKg) => {
      const res = await api.updateCatalogItemWeight(itemId, weightKg);
      await refresh();
      return res;
    },
    deleteCatalogItem: async (itemId) => {
      const res = await api.deleteCatalogItem(itemId);
      await refresh();
      return res;
    },
    createCatalogItem: async (fields) => {
      const res = await api.createCatalogItem(fields);
      await refresh();
      return res;
    },
    updateCatalogItem: async (itemId, fields) => {
      const res = await api.updateCatalogItem(itemId, fields);
      await refresh();
      return res;
    },
    restoreItem: async (table, id) => {
      const res = await api.restoreItem(table, id);
      await refresh();
      return res;
    },
    createInvitedClient: async (fields) => {
      const res = await api.createInvitedClient(fields);
      if (res.ok) await refresh();
      return res;
    },
    deleteClient: async (clientId) => {
      const res = await api.deleteClient(clientId);
      await refresh();
      return res;
    },
    setClientPaymentMethod: async (clientId, method) => {
      const res = await api.setClientPaymentMethod(clientId, method);
      await refresh();
      return res;
    },
    setClientDelivery: async (clientId, enabled, fee) => {
      const res = await api.setClientDelivery(clientId, enabled, fee);
      await refresh();
      return res;
    },
    createReturn: async (fields) => {
      const res = await api.createReturn(fields);
      await refresh();
      return res;
    },
    updateReturn: async (returnId, fields) => {
      const res = await api.updateReturn(returnId, fields);
      await refresh();
      return res;
    },
    applyReturnsToOrder: async (returnIds, orderId) => {
      const res = await api.applyReturnsToOrder(returnIds, orderId);
      await refresh();
      return res;
    },
    addOrder: async (payload) => {
      try {
        await api.createOrder(payload);
        await refresh();
        return { ok: true };
      } catch (e) {
        console.error("addOrder error:", e);
        return { ok: false, error: e.message || String(e) };
      }
    },
    adminCreateOrder: async (payload) => {
      try {
        await api.adminCreateOrder(payload);
        await refresh();
        return { ok: true };
      } catch (e) {
        console.error("adminCreateOrder error:", e);
        return { ok: false, error: e.message || String(e) };
      }
    },
    scheduleOrder: async (orderId, date, time) => {
      await api.scheduleOrder(orderId, date, time);
      await refresh();
    },
    unscheduleOrder: async (orderId) => {
      await api.unscheduleOrder(orderId);
      await refresh();
    },
    markReady: async (orderId) => {
      const res = await api.markReady(orderId);
      await refresh();
      return res;
    },
    markDelivered: async (orderId) => {
      await api.markDelivered(orderId);
      await refresh();
    },
    deleteOrder: async (orderId) => {
      const res = await api.deleteOrder(orderId);
      await refresh();
      return res;
    },
    updateOrderItemQty: async (orderId, itemId, newQty) => {
      await api.updateOrderItemQty(orderId, itemId, newQty);
      await refresh();
    },
    updateOrderItems: async (orderId, items) => {
      const res = await api.updateOrderItems(orderId, items);
      await refresh();
      return res;
    },
    setOrderNote: async (orderId, note) => {
      await api.setOrderNote(orderId, note);
      await refresh();
    },
    confirmPayment: async (orderId) => {
      const res = await api.confirmPayment(orderId);
      await refresh();
      return res;
    },
    undoPayment: async (orderId) => {
      const res = await api.undoPayment(orderId);
      await refresh();
      return res;
    },
    sendOrderMessage: async (orderId, sender, message) => {
      const res = await api.sendOrderMessage(orderId, sender, message);
      await refresh();
      return res;
    },
    markReturnSeen: async (returnId) => {
      const res = await api.markReturnSeen(returnId);
      await refresh();
      return res;
    },
    deleteReturn: async (returnId) => {
      const res = await api.deleteReturn(returnId);
      await refresh();
      return res;
    },
    createAddress: async (clientId, fields) => {
      logHostChange("address.create", clientId, fields);
      const res = await api.createAddress(clientId, fields);
      await refresh();
      return res;
    },
    updateOrderSlots: async (orderId, slots) => {
      const res = await api.updateOrderSlots(orderId, slots);
      await refresh();
      return res;
    },
    dismissScheduleNotice: async (orderId, key) => {
      const res = await api.dismissScheduleNotice(orderId, key);
      await refresh();
      return res;
    },
    updateOrderAddress: async (orderId, fields) => {
      const res = await api.updateOrderAddress(orderId, fields);
      await refresh();
      return res;
    },
    updateAddress: async (addressId, fields) => {
      logHostChange("address.update", addressId, fields);
      const res = await api.updateAddress(addressId, fields);
      await refresh();
      return res;
    },
    deleteAddress: async (addressId) => {
      const res = await api.deleteAddress(addressId);
      await refresh();
      return res;
    },
    completeProfile: async (clientId, fields) => {
      logHostChange("client.profile", clientId, fields);
      const res = await api.completeProfile(clientId, fields);
      await refresh();
      return res;
    },
    createClientProfile: async (fields) => {
      const res = await api.createClientProfile(authUser.id, authUser.email, fields);
      if (!res.ok) return res;
      await refresh();
      return { ok: true };
    },
    loginClient: async (email, password) => {
      const res = await api.signIn(email, password);
      if (!res.ok) return res;
      // Se la lavanderia ha preparato una scheda con questa email, la collega (non fa nulla altrimenti)
      await api.claimAccount().catch(() => null);
      try {
        const user = await api.getSession();
        setAuthUser(user);
        await refresh();
        return { ok: true };
      } catch (e) {
        console.error("post-login error:", e);
        return { ok: false, error: "Accesso riuscito ma errore nel caricare i dati: " + (e.message || String(e)) };
      }
    },
    registerClient: async (fields) => {
      const res = await api.signUpClient(fields);
      if (!res.ok) return res;
      try {
        const user = await api.getSession();
        setAuthUser(user);
        await refresh();
        return { ok: true };
      } catch (e) {
        console.error("post-register error:", e);
        return { ok: false, error: "Account creato ma errore nel caricare i dati: " + (e.message || String(e)) };
      }
    },
    adminSignup: async (email, password) => {
      try {
        return await api.signUpAdmin(email, password);
      } catch (e) {
        console.error("adminSignup error:", e);
        return { ok: false, error: "Errore: " + (e.message || String(e)) };
      }
    },
    cleanerSignup: async (email, password) => {
      // Attivazione di un invito della lavanderia (addetta o cliente creato dal CRM):
      // 1) crea l'account (se esiste già, prova ad accedere) 2) collega l'account alla scheda pronta
      const up = await api.signUpAdmin(email, password);
      if (!up.ok && !/esiste già/i.test(up.error || "")) return up;
      const inRes = await api.signIn(email, password);
      if (!inRes.ok) return inRes;
      const claim = await api.claimAccount();
      if (!(claim.ok && (claim.clientId || claim.cleanerId))) {
        // già collegato in passato? (addetta o cliente)
        const c2 = await claimCleaner();
        let linked = c2.ok;
        if (!linked) {
          const me = await api.getSession();
          const fresh = me ? await api.fetchAll().catch(() => null) : null;
          linked = !!(fresh && fresh.clients.some((c) => c.userId === me.id));
        }
        if (!linked) {
          await api.signOut();
          return { ok: false, error: "Questa email non è stata invitata dalla lavanderia: controlla di averla scritta uguale." };
        }
      }
      const user = await api.getSession();
      setAuthUser(user);
      await loadFromDb();
      await refresh();
      return { ok: true };
    },
    requestPasswordReset: async (email) => api.requestPasswordResetOtp(email),
    resetPassword: async (email, otp, newPassword) =>
      api.resetPasswordWithOtp(email, otp, newPassword),
    logout: async () => {
      await api.signOut();
      resetSession();
      resetStore();
      setAuthUser(null);
      setData(null);
    },
  };

  if (authUser === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="animate-spin text-gray-400" size={28} />
      </div>
    );
  }

  if (authUser === null) {
    return (
      <div className="min-h-screen bg-gray-100 flex justify-center sm:py-6 sm:px-3">
        <div className="w-full max-w-md bg-white sm:rounded-[2rem] shadow-sm border border-gray-100 flex flex-col h-[100dvh] sm:h-[820px] overflow-hidden">
          <AuthScreen
            onLogin={actions.loginClient}
            onRegister={actions.registerClient}
            onAdminSignup={actions.adminSignup}
            onCleanerSignup={actions.cleanerSignup}
            onRequestPasswordReset={actions.requestPasswordReset}
            onResetPassword={actions.resetPassword}
          />
        </div>
      </div>
    );
  }

  if (rfidRole === undefined || !pz.loaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="animate-spin text-gray-400" size={28} />
      </div>
    );
  }

  const cleaner = cleanerForUser(authUser);
  if (cleaner) {
    return (
      <div className="min-h-screen bg-gray-100 flex justify-center py-6 px-3">
        <div className="w-full max-w-md bg-white rounded-[2rem] shadow-sm border border-gray-100 flex flex-col h-[820px] overflow-hidden">
          <WithOnboarding uid={authUser.id} kind="addetta" name={cleaner.name.split(" ")[0]}>
            {({ openHelp }) => <AddettaView cleanerId={cleaner.id} onLogout={actions.logout} onHelp={openHelp} accountBox={<ChangePasswordBox email={authUser.email} />} />}
          </WithOnboarding>
        </div>
      </div>
    );
  }

  if (rfidRole === "operatore") {
    return (
      <div className="min-h-screen bg-gray-100 flex justify-center sm:py-6 sm:px-3">
        <div className="w-full max-w-md bg-white sm:rounded-[2rem] shadow-sm border border-gray-100 flex flex-col h-[100dvh] sm:h-[820px] overflow-hidden">
          <div className="flex-1 overflow-y-auto">
            <BiancheriaRfidScreen mode="operatore" onLogout={actions.logout} />
          </div>
        </div>
      </div>
    );
  }

  if (data === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="animate-spin text-gray-400" size={28} />
      </div>
    );
  }

  const client = !data.isStaff ? data.clients.find((c) => c.userId === authUser.id) : null;
  // Cliente messo nel cestino dalla lavanderia: account sospeso
  if (!data.isStaff && !client && ((data.trash || {}).clients || []).some((c) => c.userId === authUser.id)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center bg-gray-50">
        <img src="/logo.png" alt="LavaBNB" className="h-10 mb-4" />
        <div className="font-bold text-gray-900 mb-1">Account non attivo</div>
        <p className="text-sm text-gray-500 mb-4 max-w-xs">Il tuo account è stato sospeso dalla lavanderia. Contattala per riattivarlo.</p>
        <button onClick={actions.logout} className="bg-gray-900 text-white rounded-xl px-4 py-2 text-sm font-bold">Esci</button>
      </div>
    );
  }

  if (crmOn) {
    if (!data.isStaff) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center bg-gray-50">
          <img src="/logo.png" alt="LavaBNB" className="h-10 mb-4" />
          <div className="font-bold text-gray-900 mb-1">Accesso riservato alla lavanderia</div>
          <p className="text-sm text-gray-500 mb-4">Questo account non può aprire il CRM.</p>
          <button onClick={leaveCrm} className="bg-gray-900 text-white rounded-xl px-4 py-2 text-sm font-bold">Apri l'app</button>
        </div>
      );
    }
    // "Vedi come": le schermate vere dell'app, con i dati veri
    const renderAs = (kind, id, opts = {}) => {
      if (kind === "cliente-completo") {
        const c = data.clients.find((x) => String(x.id) === String(id));
        if (!c) return null;
        return (
          <div className="flex-1 overflow-y-auto">
            <ClientDetailScreen
              client={c}
              catalog={data.catalog}
              addresses={(data.addresses || []).filter((a) => a.clientId === c.id)}
              onBack={() => opts.onDone && opts.onDone(false)}
              onSetPrice={actions.setClientPrice}
              onRemoveItem={actions.removeClientItem}
              onAddNewItem={actions.addCatalogItemForClient}
              onUpdateWeight={actions.updateCatalogItemWeight}
              onDeleteCatalogItem={actions.deleteCatalogItem}
              onDeleteClient={(cid) => { actions.deleteClient(cid); if (opts.onDone) opts.onDone(true); }}
              onSetPaymentMethod={actions.setClientPaymentMethod}
              onSetDelivery={actions.setClientDelivery}
              onAddAddress={actions.createAddress}
              onEditAddress={actions.updateAddress}
              onDeleteAddress={actions.deleteAddress}
              onAddCredit={(clientId, amount, note) => actions.createReturn({ clientId, orderId: null, itemName: "Credito manuale", qty: 1, amount, reason: "altro", note })}
            />
          </div>
        );
      }
      if (kind === "nuovo-ordine") {
        return (
          <div className="flex-1 overflow-y-auto">
            <AdminNewOrderScreen
              clients={data.clients}
              catalog={data.catalog}
              returns={data.returns}
              addresses={data.addresses}
              initial={id ? { clientId: data.clients.find((c) => String(c.id) === String(id))?.id } : undefined}
              onAddAddress={actions.createAddress}
              onBack={() => opts.onDone && opts.onDone(false)}
              onCreate={async (payload) => {
                const res = await actions.adminCreateOrder(payload);
                if (res.ok && opts.onDone) opts.onDone(true);
                return res;
              }}
            />
          </div>
        );
      }
      if (kind === "host") {
        const c = data.clients.find((x) => String(x.id) === String(id));
        return c ? <div className="flex-1 overflow-hidden flex flex-col"><ClienteView data={data} client={c} actions={actions} preview /></div> : null;
      }
      if (kind === "addetta") return <div className="flex-1 overflow-hidden flex flex-col"><AddettaView cleanerId={id} onLogout={() => {}} /></div>;
      if (kind === "ospite") return <div className="flex-1 overflow-hidden flex flex-col"><div className="flex-1 overflow-y-auto"><GuidaOspiteView apartmentId={id} /></div></div>;
      return <div className="flex-1 overflow-hidden flex flex-col"><LavanderiaView data={data} actions={actions} /></div>;
    };
    return <CrmApp data={data} actions={actions} renderAs={renderAs} userEmail={authUser.email} onExit={leaveCrm} />;
  }

  return (
    <div className="min-h-screen bg-gray-100 flex justify-center sm:py-6 sm:px-3">
      <div className="w-full max-w-md bg-white sm:rounded-[2rem] shadow-sm border border-gray-100 flex flex-col h-[100dvh] sm:h-[820px] overflow-hidden">
        <div className="flex-1 overflow-hidden">
          {data.isStaff ? (
            <LavanderiaView data={data} actions={actions} />
          ) : client ? (
            <ClienteView data={data} client={client} actions={actions} />
          ) : (
            <NoProfileScreen
              email={authUser.email}
              onRetry={refresh}
              onLogout={actions.logout}
              onCreateProfile={actions.createClientProfile}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// ================= ROOT =================
// La guida ospiti è pubblica: si apre dal QR code con ?guida=<appartamento>
export default function App() {
  const params = new URLSearchParams(window.location.search);
  const guida = params.get("guida");
  if (guida) return <GuestGuide apartmentId={guida} page={params.get("pagina") || undefined} />;
  // CRM per computer, riservato alla lavanderia: lavabnb.vercel.app/crm
  const crm = /^\/crm(\/|$)/.test(window.location.pathname) || params.has("crm") || (typeof window !== "undefined" && window.__lavabnbCrm);
  return <MainApp crm={!!crm} />;
}

function GuestGuide({ apartmentId, page }) {
  const pz = usePulizie();
  const [err, setErr] = useState("");
  useEffect(() => {
    loadGuest(apartmentId).then((r) => !r.ok && setErr(r.error || "Guida non disponibile"));
  }, [apartmentId]);
  return (
    <div className="min-h-screen bg-gray-100 flex justify-center sm:py-6 sm:px-3">
      <div className="w-full max-w-md bg-white sm:rounded-[2rem] sm:shadow-sm sm:border border-gray-100 flex flex-col h-[100dvh] sm:h-[820px] overflow-hidden">
        {err ? (
          <div className="flex-1 flex items-center justify-center p-8 text-center text-gray-600">{err}</div>
        ) : !pz.guest ? (
          <div className="flex-1 flex items-center justify-center"><Loader2 className="animate-spin text-gray-400" size={28} /></div>
        ) : (
          <GuidaOspiteView apartmentId={apartmentId} initialPage={page} />
        )}
      </div>
    </div>
  );
}
