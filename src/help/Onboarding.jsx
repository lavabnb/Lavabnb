// =====================================================================
// Tutorial al primo accesso + Aiuto (rivedi tutorial e domande frequenti)
// Per cliente (host) e addetta. Si vede una volta per ogni account e interfaccia:
// il "già visto" è salvato nel database (pz_onboarding) e, come riserva, sul telefono.
// =====================================================================
import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { neon } from "../neonClient";

const PINK = "#FF5F8D";
const hasDb = () => !!neon && typeof neon.from === "function";
const lsKey = (uid, kind) => `lavabnb.tutorial.${uid || "anon"}.${kind}`;
const memory = {}; // anteprima senza database

async function wasSeen(uid, kind) {
  try { if (localStorage.getItem(lsKey(uid, kind))) return true; } catch (e) { /* storage non disponibile */ }
  if (memory[lsKey(uid, kind)]) return true;
  if (!hasDb()) return false;
  try {
    const { data, error } = await neon.from("pz_onboarding").select("seen").limit(1);
    if (error) return false;
    const seen = (data && data[0] && data[0].seen) || {};
    if (seen[kind]) { try { localStorage.setItem(lsKey(uid, kind), "1"); } catch (e) { /* */ } return true; }
  } catch (e) { /* */ }
  return false;
}
async function markSeen(uid, kind) {
  memory[lsKey(uid, kind)] = true;
  try { localStorage.setItem(lsKey(uid, kind), "1"); } catch (e) { /* */ }
  if (!hasDb() || !uid) return;
  try {
    const { data } = await neon.from("pz_onboarding").select("seen").limit(1);
    const seen = { ...((data && data[0] && data[0].seen) || {}), [kind]: new Date().toISOString() };
    await neon.from("pz_onboarding").upsert([{ user_id: String(uid), seen }], { onConflict: "user_id" });
  } catch (e) { /* non blocca l'app */ }
}

// Fa rivedere tutti i suggerimenti dentro le schermate
async function resetCoach(uid) {
  Object.keys(memory).forEach((k) => { if (k.includes(".coach-")) delete memory[k]; });
  try { Object.keys(localStorage).forEach((k) => { if (k.startsWith(`lavabnb.tutorial.${uid || "anon"}.coach-`)) localStorage.removeItem(k); }); } catch (e) { /* */ }
  if (!hasDb() || !uid) return;
  try {
    const { data } = await neon.from("pz_onboarding").select("seen").limit(1);
    const seen = Object.fromEntries(Object.entries((data && data[0] && data[0].seen) || {}).filter(([k]) => !k.startsWith("coach-")));
    await neon.from("pz_onboarding").upsert([{ user_id: String(uid), seen }], { onConflict: "user_id" });
  } catch (e) { /* */ }
}
const Ctx = createContext(null);

// Mostra il tutorial la prima volta che questo account entra in questa interfaccia
export function useOnboarding(uid, kind, enabled = true) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!enabled) return undefined;
    wasSeen(uid, kind).then((seen) => { if (alive && !seen) setShow(true); });
    return () => { alive = false; };
  }, [uid, kind, enabled]);
  return {
    show,
    open: () => setShow(true),
    close: () => { setShow(false); markSeen(uid, kind); },
  };
}

// ---------------------------------------------------------------------
// Illustrazioni (SVG, colori del marchio)
// ---------------------------------------------------------------------
const Art = {
  biancheria: (
    <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
      <circle cx="120" cy="92" r="70" fill="#FFE3EC" />
      <rect x="58" y="112" width="124" height="22" rx="6" fill="#fff" stroke="#111827" strokeWidth="3" />
      <rect x="66" y="88" width="108" height="24" rx="6" fill={PINK} stroke="#111827" strokeWidth="3" />
      <rect x="74" y="64" width="92" height="24" rx="6" fill="#fff" stroke="#111827" strokeWidth="3" />
      <path d="M86 76h68M78 100h84M70 123h100" stroke="#111827" strokeWidth="2" strokeDasharray="4 5" opacity=".35" />
      <g transform="translate(150 26)">
        <circle cx="22" cy="22" r="22" fill="#10B981" />
        <path d="M12 22l7 7 14-15" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g fill={PINK}><path d="M40 52l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" /><path d="M200 120l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" /></g>
    </svg>
  ),
  pulizie: (
    <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
      <circle cx="120" cy="92" r="70" fill="#DBEAFE" />
      <rect x="62" y="44" width="116" height="104" rx="12" fill="#fff" stroke="#111827" strokeWidth="3" />
      <rect x="62" y="44" width="116" height="26" rx="12" fill="#111827" />
      <rect x="62" y="58" width="116" height="12" fill="#111827" />
      <circle cx="86" cy="44" r="4" fill="#fff" /><circle cx="154" cy="44" r="4" fill="#fff" />
      {[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => (
        <rect key={`${r}${c}`} x={74 + c * 24} y={80 + r * 16} width="16" height="10" rx="3" fill={r === 1 && c === 2 ? PINK : "#E5E7EB"} />
      )))}
      <g transform="translate(150 96)">
        <circle cx="26" cy="26" r="24" fill="#fff" stroke="#111827" strokeWidth="3" />
        <path d="M34 10L24 28" stroke="#111827" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M16 26l14 6-4 12c-6 0-12-3-14-8z" fill={PINK} stroke="#111827" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M18 34l-2 6M22 36l-1 6M26 37v5" stroke="#111827" strokeWidth="2" strokeLinecap="round" />
      </g>
      <g fill="#3B82F6"><path d="M44 60l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" /><path d="M196 40l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" /></g>
    </svg>
  ),
  guida: (
    <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
      <circle cx="120" cy="92" r="70" fill="#D1FAE5" />
      <rect x="86" y="30" width="68" height="124" rx="14" fill="#fff" stroke="#111827" strokeWidth="3" />
      <rect x="108" y="38" width="24" height="5" rx="2.5" fill="#111827" />
      <g transform="translate(98 58)">
        {[[0, 0], [30, 0], [0, 30]].map(([x, y]) => (
          <g key={`${x}${y}`}><rect x={x} y={y} width="14" height="14" rx="2" fill="#111827" /><rect x={x + 4} y={y + 4} width="6" height="6" fill="#fff" /></g>
        ))}
        <rect x="18" y="4" width="6" height="6" fill="#111827" /><rect x="22" y="20" width="8" height="6" fill="#111827" />
        <rect x="32" y="30" width="6" height="6" fill={PINK} /><rect x="38" y="38" width="6" height="6" fill="#111827" /><rect x="18" y="36" width="6" height="8" fill="#111827" />
      </g>
      <rect x="98" y="112" width="44" height="7" rx="3.5" fill="#E5E7EB" /><rect x="98" y="124" width="30" height="7" rx="3.5" fill="#E5E7EB" />
      <g transform="translate(162 62)" fill="none" stroke="#10B981" strokeWidth="4" strokeLinecap="round">
        <path d="M2 14a26 26 0 0 1 36 0" /><path d="M9 22a16 16 0 0 1 22 0" /><circle cx="20" cy="30" r="2.5" fill="#10B981" />
      </g>
      <g transform="translate(40 92)">
        <path d="M2 20L22 4l20 16v22H2z" fill="#fff" stroke="#111827" strokeWidth="3" strokeLinejoin="round" />
        <rect x="16" y="28" width="12" height="14" fill={PINK} />
      </g>
    </svg>
  ),
  aiuto: (
    <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
      <circle cx="120" cy="92" r="70" fill="#FEF3C7" />
      <path d="M64 50h88a14 14 0 0 1 14 14v40a14 14 0 0 1-14 14h-54l-22 18v-18h-12a14 14 0 0 1-14-14V64a14 14 0 0 1 14-14z" fill="#fff" stroke="#111827" strokeWidth="3" strokeLinejoin="round" />
      <path d="M96 74a12 12 0 1 1 18 10c-3 2-4 4-4 8" fill="none" stroke={PINK} strokeWidth="5" strokeLinecap="round" />
      <circle cx="110" cy="102" r="3.5" fill={PINK} />
      <g transform="translate(150 92)">
        <circle cx="26" cy="26" r="24" fill={PINK} stroke="#111827" strokeWidth="3" />
        <circle cx="26" cy="26" r="10" fill="#fff" stroke="#111827" strokeWidth="3" />
        <path d="M26 2v14M26 36v14M2 26h14M36 26h14" stroke="#fff" strokeWidth="5" />
      </g>
      <g fill="#F59E0B"><path d="M46 132l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" /><path d="M190 46l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" /></g>
    </svg>
  ),
  turni: (
    <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
      <circle cx="120" cy="92" r="70" fill="#FFE3EC" />
      <rect x="54" y="48" width="104" height="96" rx="12" fill="#fff" stroke="#111827" strokeWidth="3" />
      <rect x="54" y="48" width="104" height="24" rx="12" fill={PINK} /><rect x="54" y="62" width="104" height="10" fill={PINK} />
      {[0, 1, 2].map((r) => (
        <g key={r}><rect x="66" y={84 + r * 18} width="12" height="10" rx="3" fill={r === 0 ? "#111827" : "#E5E7EB"} /><rect x="84" y={85 + r * 18} width={r === 0 ? 60 : 46} height="8" rx="4" fill={r === 0 ? "#111827" : "#E5E7EB"} /></g>
      ))}
      <g transform="translate(140 92)">
        <circle cx="28" cy="28" r="26" fill="#fff" stroke="#111827" strokeWidth="3" />
        <path d="M28 14v15l10 7" stroke={PINK} strokeWidth="4" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  ),
  chiudi: (
    <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
      <circle cx="120" cy="92" r="70" fill="#D1FAE5" />
      <rect x="46" y="96" width="120" height="34" rx="8" fill="#fff" stroke="#111827" strokeWidth="3" />
      <rect x="46" y="76" width="22" height="54" rx="6" fill="#fff" stroke="#111827" strokeWidth="3" />
      <rect x="74" y="84" width="30" height="16" rx="6" fill={PINK} stroke="#111827" strokeWidth="3" />
      <path d="M54 130v12M158 130v12" stroke="#111827" strokeWidth="4" strokeLinecap="round" />
      <g transform="translate(140 30)">
        <rect x="0" y="0" width="58" height="72" rx="10" fill="#fff" stroke="#111827" strokeWidth="3" />
        {[0, 1, 2].map((r) => (
          <g key={r}><rect x="10" y={14 + r * 18} width="10" height="10" rx="3" fill="#10B981" /><path d={`M12 ${19 + r * 18}l3 3 5-6`} stroke="#fff" strokeWidth="2" fill="none" /><rect x="26" y={16 + r * 18} width="22" height="6" rx="3" fill="#E5E7EB" /></g>
        ))}
      </g>
    </svg>
  ),
  segnala: (
    <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
      <circle cx="120" cy="92" r="70" fill="#FEF3C7" />
      <rect x="58" y="66" width="104" height="72" rx="14" fill="#fff" stroke="#111827" strokeWidth="3" />
      <rect x="88" y="54" width="44" height="16" rx="6" fill="#111827" />
      <circle cx="110" cy="102" r="22" fill="#DBEAFE" stroke="#111827" strokeWidth="3" />
      <circle cx="110" cy="102" r="10" fill="#111827" />
      <g transform="translate(146 34)">
        <path d="M26 4l24 42H2z" fill="#F59E0B" stroke="#111827" strokeWidth="3" strokeLinejoin="round" />
        <path d="M26 18v14" stroke="#fff" strokeWidth="4" strokeLinecap="round" /><circle cx="26" cy="38" r="2.5" fill="#fff" />
      </g>
    </svg>
  ),
};

// Passi del tutorial: pochi e brevi, solo per le sezioni che il cliente ha davvero
function stepsFor(kind, sections = {}) {
  if (kind === "addetta") {
    return [
      { art: "turni", bg: "from-rose-50", title: "I tuoi turni", text: "Qui trovi le pulizie di ogni giorno, con orario e numero di ospiti." },
      { art: "chiudi", bg: "from-emerald-50", title: "Chiudi la pulizia", text: "A fine lavoro indica i letti preparati e conferma. Ci vuole un minuto." },
      { art: "segnala", bg: "from-amber-50", title: "Qualcosa non va?", text: "Danni o cose mancanti: premi Segnala e manda una foto." },
      { art: "aiuto", bg: "from-amber-50", title: "Serve aiuto?", text: "Tocca ? in alto per rivedere questa guida o leggere le domande frequenti." },
    ];
  }
  const out = [];
  if (sections.biancheria !== false) out.push({ art: "biancheria", bg: "from-rose-50", title: "Ordina la biancheria", text: "Scegli i capi e il giorno di consegna. Al resto pensiamo noi." });
  if (sections.pulizie) out.push({ art: "pulizie", bg: "from-blue-50", title: "Pulizie in automatico", text: "Colleghi il calendario delle prenotazioni: ogni check-out crea la sua pulizia." });
  if (sections.guida) out.push({ art: "guida", bg: "from-emerald-50", title: "La guida per gli ospiti", text: "Wi-Fi, arrivo e consigli in una pagina: la condividi con un QR." });
  out.push({ art: "aiuto", bg: "from-amber-50", title: "Serve aiuto?", text: "Tocca ? in alto per rivedere questa guida o leggere le domande frequenti." });
  return out;
}

export function Tutorial({ kind, sections, name, onClose }) {
  const steps = stepsFor(kind, sections);
  const [i, setI] = useState(0);
  const touch = useRef(null);
  const last = i === steps.length - 1;
  const next = () => (last ? onClose() : setI(i + 1));
  return (
    <div className="absolute inset-0 z-50 bg-white flex flex-col" role="dialog" aria-label="Tutorial"
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touch.current == null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        if (dx < -40) next(); else if (dx > 40 && i > 0) setI(i - 1);
        touch.current = null;
      }}>
      <div className="flex justify-between items-center px-5 pt-5">
        <img src="/logo.png" alt="LavaBNB" className="h-6" />
        {!last && <button onClick={onClose} className="text-sm font-semibold text-gray-400">Salta</button>}
      </div>
      <div className="flex-1 overflow-hidden relative">
        <div className="flex h-full transition-transform duration-300 ease-out" style={{ width: `${steps.length * 100}%`, transform: `translateX(-${(i * 100) / steps.length}%)` }}>
          {steps.map((st, k) => (
            <div key={k} className={`h-full flex flex-col items-center justify-center px-8 text-center bg-gradient-to-b ${st.bg} to-white`} style={{ width: `${100 / steps.length}%` }}>
              {k === 0 && name && <div className="text-sm font-semibold text-gray-500 mb-1">Ciao {name}!</div>}
              <div className="w-64 h-48 mb-6">{Art[st.art]}</div>
              <h2 className="text-2xl font-bold text-gray-900 mb-2">{st.title}</h2>
              <p className="text-base text-gray-600 leading-snug max-w-[280px]">{st.text}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="px-6 pb-7 pt-3">
        <div className="flex justify-center gap-1.5 mb-5">
          {steps.map((_, k) => (
            <button key={k} onClick={() => setI(k)} aria-label={`Passo ${k + 1}`} className={`h-2 rounded-full transition-all ${k === i ? "w-6" : "w-2 bg-gray-300"}`} style={k === i ? { background: PINK } : undefined} />
          ))}
        </div>
        <button onClick={next} className="w-full text-white rounded-2xl py-3.5 font-bold text-base" style={{ background: last ? "#111827" : PINK }}>{last ? "Inizia" : "Avanti"}</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Aiuto: rivedi il tutorial + domande frequenti + contatto
// ---------------------------------------------------------------------
function faqFor(kind, sections = {}) {
  if (kind === "addetta") {
    return [
      ["Dove vedo i miei turni?", "Nella schermata Turni: ogni pulizia mostra appartamento, orario e ospiti in arrivo. Toccala per i dettagli e la strada."],
      ["Come chiudo una pulizia?", "Apri la pulizia e premi Ho finito. Indica i letti preparati; se hai impiegato più tempo, scrivi il motivo."],
      ["Mi chiede l'inventario: cos'è?", "Conta quanti pezzi puliti ci sono in casa (lenzuola, asciugamani…). Serve alla lavanderia per portare quelli che mancano."],
      ["Ho trovato un danno o manca qualcosa", "Nella pulizia premi Segnala: scegli cosa è successo e manda la foto nel gruppo WhatsApp."],
      ["Dove vedo ore e premi?", "Nella sezione Ore trovi le ore del mese, gli straordinari e i premi."],
      ["Come cambio la password?", "Nella sezione Mance, in fondo, premi Cambia password: ti arriva un codice via email."],
    ];
  }
  const f = [];
  if (sections.biancheria !== false) {
    f.push(["Come ordino la biancheria?", "Nella Home premi Nuovo ordine, scegli i capi, la struttura e i giorni in cui va bene la consegna. Ti avvisiamo quando è programmata."]);
    f.push(["Posso cambiare il giorno di consegna?", "Sì: apri l'ordine e modifica i giorni proposti finché non è stato programmato. Dopo, scrivici."]);
  }
  if (sections.riepilogo !== false) f.push(["Dove vedo quanto ho speso?", "Nella sezione Riepilogo trovi il totale del mese e gli ordini da pagare."]);
  if (sections.pulizie) {
    f.push(["Come nascono le pulizie?", "Colleghi il calendario delle prenotazioni (Airbnb, Booking o il tuo channel manager): ogni check-out crea la pulizia da sola."]);
    f.push(["Arriva una prenotazione all'ultimo minuto?", "Il calendario si aggiorna ogni 30 minuti: la pulizia compare da sola e chi la fa riceve l'avviso."]);
  }
  if (sections.guida) f.push(["Come do la guida agli ospiti?", "In Guida trovi il QR e il link: stampali o mandali agli ospiti prima dell'arrivo."]);
  f.push(["Come cambio la password?", "Nella Home premi I miei dati e poi Cambia password: ti arriva un codice via email. L'email dell'account resta la stessa."]);
  return f;
}

export function HelpSheet({ kind, sections, onTutorial, onCoach, onContact, onClose }) {
  const [open, setOpen] = useState(0);
  const faq = faqFor(kind, sections);
  return (
    <div className="absolute inset-0 z-40 bg-black/40 flex items-end" onClick={onClose}>
      <div className="w-full bg-white rounded-t-3xl max-h-[88%] overflow-y-auto px-5 pt-3 pb-6" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Aiuto">
        <div className="w-10 h-1.5 rounded-full bg-gray-200 mx-auto mb-4" />
        <div className="flex justify-between items-center mb-3">
          <h2 className="text-xl font-bold text-gray-900">Aiuto</h2>
          <button onClick={onClose} className="text-sm font-semibold text-gray-400">Chiudi</button>
        </div>
        <button onClick={onTutorial} className="w-full flex items-center gap-3 rounded-2xl p-3 mb-5 text-left" style={{ background: "#FFE3EC" }}>
          <span className="w-16 h-12 shrink-0">{Art.aiuto}</span>
          <span className="flex-1"><span className="block text-sm font-bold text-gray-900">Rivedi il tutorial</span><span className="block text-xs text-gray-600">Come funziona l'app in pochi passi</span></span>
          <span className="text-lg font-bold" style={{ color: PINK }}>›</span>
        </button>
        {onCoach && <button onClick={onCoach} className="w-full text-left text-sm font-semibold text-gray-700 border border-gray-200 rounded-2xl px-4 py-3 -mt-2 mb-5">Mostrami di nuovo i suggerimenti nelle schermate</button>}
        <div className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">Domande frequenti</div>
        <div className="border border-gray-200 rounded-2xl overflow-hidden">
          {faq.map(([q, a], k) => (
            <div key={k} className={k ? "border-t border-gray-100" : ""}>
              <button onClick={() => setOpen(open === k ? -1 : k)} className="w-full flex justify-between items-center gap-3 px-4 py-3 text-left" aria-expanded={open === k}>
                <span className="text-sm font-semibold text-gray-900">{q}</span>
                <span className={`text-gray-400 transition-transform ${open === k ? "rotate-45" : ""}`}>+</span>
              </button>
              {open === k && <p className="px-4 pb-3 -mt-1 text-sm text-gray-600 leading-snug">{a}</p>}
            </div>
          ))}
        </div>
        {onContact && (
          <button onClick={onContact} className="w-full mt-5 bg-gray-900 text-white rounded-2xl py-3 font-bold text-sm">Non trovi la risposta? Scrivici</button>
        )}
      </div>
    </div>
  );
}

// Pulsante "?" piccolo, uguale ovunque
export function HelpButton({ onClick }) {
  return (
    <button onClick={onClick} aria-label="Aiuto" className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center text-sm font-bold text-gray-600 shrink-0">?</button>
  );
}

// Interfaccia con tutorial e aiuto (avvolge la schermata del cliente o dell'addetta)
export function WithOnboarding({ uid, kind, sections, name, onContact, children, off }) {
  const tut = useOnboarding(uid, kind, !off);
  const [help, setHelp] = useState(false);
  const [coachKey, setCoachKey] = useState(0);
  const rootRef = useRef(null);
  return (
    <Ctx.Provider value={off ? null : { uid, root: rootRef, blocked: tut.show || help, coachKey }}>
      <div ref={rootRef} className="relative flex flex-col h-full" data-coach-root>
        {children({ openHelp: () => setHelp(true) })}
        {help && !tut.show && (
          <HelpSheet kind={kind} sections={sections} onClose={() => setHelp(false)}
            onTutorial={() => { setHelp(false); tut.open(); }}
            onCoach={async () => { await resetCoach(uid); setHelp(false); setCoachKey((k) => k + 1); }}
            onContact={onContact ? () => { setHelp(false); onContact(); } : null} />
        )}
        {tut.show && <Tutorial kind={kind} sections={sections} name={name} onClose={tut.close} />}
      </div>
    </Ctx.Provider>
  );
}

// ---------------------------------------------------------------------
// Suggerimenti dentro le schermate: evidenziano un punto e spiegano cosa fare.
// Si vedono la prima volta che si entra nella schermata (per ogni account).
// Ogni passo: { target: valore di data-tour, title, text }
// ---------------------------------------------------------------------
export function Coach({ id, steps }) {
  const ctx = useContext(Ctx);
  const uid = ctx && ctx.uid;
  const [seen, setSeen] = useState(true);
  const [i, setI] = useState(0);
  const [box, setBox] = useState(null);
  useEffect(() => {
    let alive = true;
    if (!ctx) return undefined;
    setI(0);
    wasSeen(uid, `coach-${id}`).then((v) => alive && setSeen(v));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, id, ctx && ctx.coachKey]);
  const live = steps.filter(Boolean);
  const st = live[i];
  const show = ctx && !seen && !ctx.blocked && st;
  useLayoutEffect(() => {
    if (!show) return undefined;
    const root = ctx.root.current;
    const el = root && root.querySelector(`[data-tour="${st.target}"]`);
    if (!el) {
      // il punto da mostrare non c'è in questa schermata: si passa al successivo
      if (i < live.length - 1) setI(i + 1); else setBox(null);
      return undefined;
    }
    el.scrollIntoView({ block: "center" });
    const measure = () => {
      const r = el.getBoundingClientRect();
      const R = root.getBoundingClientRect();
      setBox({ x: r.left - R.left, y: r.top - R.top, w: r.width, h: r.height, H: R.height });
    };
    const t = setTimeout(measure, 120);
    measure();
    return () => clearTimeout(t);
  }, [show, i, st && st.target]);
  if (!show) return null;
  const done = () => { setSeen(true); markSeen(uid, `coach-${id}`); };
  const next = () => (i < live.length - 1 ? setI(i + 1) : done());
  const pad = 6;
  const below = box ? box.y + box.h + 190 < box.H : true;
  const target = ctx.root.current;
  if (!target) return null;
  return createPortal(
    <div className="absolute inset-0 z-[45]" role="dialog" aria-label="Suggerimento">
      {box ? (
        <div className="absolute rounded-2xl transition-all duration-200 pointer-events-none" style={{ left: box.x - pad, top: box.y - pad, width: box.w + pad * 2, height: box.h + pad * 2, boxShadow: "0 0 0 9999px rgba(17,24,39,.6)", outline: `3px solid ${PINK}` }} />
      ) : <div className="absolute inset-0 bg-gray-900/60" />}
      <div className="absolute left-4 right-4 bg-white rounded-2xl p-4 shadow-xl" style={box ? (below ? { top: Math.min(box.y + box.h + pad + 12, box.H - 200) } : { bottom: box.H - box.y + pad + 12 }) : { top: "35%" }}>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-[10px] font-bold rounded-full px-2 py-0.5 text-white" style={{ background: PINK }}>{i + 1}/{live.length}</span>
          <span className="text-sm font-bold text-gray-900">{st.title}</span>
        </div>
        <p className="text-sm text-gray-600 leading-snug">{st.text}</p>
        <div className="flex justify-between items-center mt-3">
          <button onClick={done} className="text-xs font-semibold text-gray-400">Salta i suggerimenti</button>
          <button onClick={next} className="text-sm font-bold text-white rounded-xl px-4 py-2" style={{ background: i < live.length - 1 ? PINK : "#111827" }}>{i < live.length - 1 ? "Avanti" : "Ho capito"}</button>
        </div>
      </div>
    </div>,
    target
  );
}

// "Primi passi": invita a completare le cose importanti, con la spunta quando sono fatte
export function FirstSteps({ steps, onHide }) {
  const ctx = useContext(Ctx);
  const uid = ctx && ctx.uid;
  const [hidden, setHidden] = useState(true);
  useEffect(() => { let a = true; wasSeen(uid, "primi-passi").then((v) => a && setHidden(v)); return () => { a = false; }; }, [uid]);
  const live = steps.filter(Boolean);
  const n = live.filter((x) => x.done).length;
  if (!ctx || hidden || !live.length || n === live.length) return null;
  const hide = () => { setHidden(true); markSeen(uid, "primi-passi"); if (onHide) onHide(); };
  return (
    <div className="rounded-2xl p-4 mb-5 border" style={{ borderColor: "#FFC2D4", background: "linear-gradient(180deg,#FFF1F5,#fff)" }} data-tour="primi-passi">
      <div className="flex justify-between items-center">
        <div className="text-sm font-bold text-gray-900">Primi passi · {n} di {live.length}</div>
        <button onClick={hide} className="text-[11px] font-semibold text-gray-400">Nascondi</button>
      </div>
      <div className="h-1.5 rounded-full bg-white mt-2 mb-3 overflow-hidden"><div className="h-full rounded-full transition-all" style={{ width: `${(n / live.length) * 100}%`, background: PINK }} /></div>
      {live.map((x) => (
        <button key={x.key} onClick={() => !x.done && x.go()} className="w-full flex items-center gap-3 py-2 text-left" disabled={x.done}>
          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${x.done ? "text-white" : "border-2 border-gray-300 text-gray-400"}`} style={x.done ? { background: "#10B981" } : undefined}>{x.done ? "✓" : ""}</span>
          <span className="flex-1 min-w-0"><span className={`block text-sm font-semibold ${x.done ? "text-gray-400 line-through" : "text-gray-900"}`}>{x.title}</span>{!x.done && <span className="block text-[11px] text-gray-500">{x.text}</span>}</span>
          {!x.done && <span className="text-lg font-bold" style={{ color: PINK }}>›</span>}
        </button>
      ))}
    </div>
  );
}
