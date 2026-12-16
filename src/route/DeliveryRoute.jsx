// =====================================================================
// Giro consegne del giorno: tappe in ordine di percorso (dalla lavanderia),
// con un solo link Google Maps che apre tutte le tappe.
// Le posizioni: GPS dell'appartamento se c'è, altrimenti l'indirizzo cercato su OpenStreetMap (salvato sul telefono).
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";

const mem = {};
const KEY = "lavabnb.geo";
function cacheGet(addr) {
  const k = addr.trim().toLowerCase();
  if (mem[k]) return mem[k];
  try { const c = JSON.parse(localStorage.getItem(KEY) || "{}"); if (c[k]) { mem[k] = c[k]; return c[k]; } } catch (e) { /* */ }
  return null;
}
function cacheSet(addr, v) {
  const k = addr.trim().toLowerCase();
  mem[k] = v;
  try { const c = JSON.parse(localStorage.getItem(KEY) || "{}"); c[k] = v; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* */ }
}
// Posizioni già note (anteprima o indirizzi inseriti a mano)
export function seedGeo(map) { Object.entries(map).forEach(([a, v]) => { mem[a.trim().toLowerCase()] = v; }); }

let lastCall = 0;
async function geocode(addr) {
  if (!addr || !addr.trim()) return null;
  const hit = cacheGet(addr);
  if (hit) return hit.lat == null ? null : hit;
  // OpenStreetMap chiede al massimo una ricerca al secondo
  const wait = Math.max(0, lastCall + 1100 - Date.now());
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=it&q=${encodeURIComponent(addr)}`, { headers: { Accept: "application/json" } });
    const j = await r.json();
    const v = j && j[0] ? { lat: Number(j[0].lat), lng: Number(j[0].lon) } : { lat: null, lng: null };
    cacheSet(addr, v);
    return v.lat == null ? null : v;
  } catch (e) {
    return null;
  }
}

const rad = (d) => (d * Math.PI) / 180;
function km(a, b) {
  const R = 6371;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// Percorso più corto (vicino più vicino + miglioramento 2-opt), partendo da "start"
function shortest(start, pts) {
  if (pts.length < 2) return pts;
  const left = [...pts];
  const out = [];
  let cur = start || left[0].pos;
  while (left.length) {
    let bi = 0;
    left.forEach((p, i) => { if (km(cur, p.pos) < km(cur, left[bi].pos)) bi = i; });
    const [p] = left.splice(bi, 1);
    out.push(p);
    cur = p.pos;
  }
  const len = (r) => r.reduce((t, p, i) => t + km(i ? r[i - 1].pos : start || r[0].pos, p.pos), 0);
  let best = out, improved = true, guard = 0;
  while (improved && guard++ < 50) {
    improved = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const r = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
        if (len(r) + 0.01 < len(best)) { best = r; improved = true; }
      }
    }
  }
  return best;
}
// Le fasce orarie restano in ordine (mattina prima del pomeriggio): si ottimizza dentro ogni fascia
const band = (t) => { const h = Number(String(t || "").slice(0, 2)); return !t ? 1 : h < 12 ? 0 : h < 15 ? 1 : 2; };

export function DeliveryRoute({ orders, apartments = [], start, startLabel = "Lavanderia", clientName, onDelivered, onOpen }) {
  const [pos, setPos] = useState({});
  const [origin, setOrigin] = useState(null);
  const [loading, setLoading] = useState(true);
  const todo = orders.filter((o) => o.status !== "consegnato");
  const done = orders.filter((o) => o.status === "consegnato");
  const key = todo.map((o) => o.id).join(",");
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      const o = start ? await geocode(start) : null;
      const found = {};
      for (const ord of todo) {
        const apt = apartments.find((a) => ord.addressId && String(a.addressId) === String(ord.addressId) && a.info && a.info.lat != null && a.info.lat !== "");
        found[ord.id] = apt ? { lat: Number(apt.info.lat), lng: Number(apt.info.lng) } : await geocode(ord.addressSnapshot || "");
        if (!alive) return;
      }
      if (alive) { setOrigin(o); setPos(found); setLoading(false); }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, start]);

  const route = useMemo(() => {
    const withPos = todo.filter((o) => pos[o.id]).map((o) => ({ o, pos: pos[o.id] }));
    const without = todo.filter((o) => !pos[o.id]);
    const res = [];
    let cur = origin;
    [0, 1, 2].forEach((b) => {
      const part = shortest(cur, withPos.filter((x) => band(x.o.deliveryTime) === b));
      res.push(...part);
      if (part.length) cur = part[part.length - 1].pos;
    });
    let dist = 0;
    res.forEach((x, i) => { const prev = i ? res[i - 1].pos : origin; if (prev) dist += km(prev, x.pos); });
    return { stops: res, without, dist: dist * 1.3 };
  }, [pos, origin, key]);

  const q = (x) => (x.pos ? `${x.pos.lat},${x.pos.lng}` : encodeURIComponent(x.o.addressSnapshot));
  const links = [];
  const st = route.stops;
  for (let i = 0; i < st.length; i += 9) {
    const chunk = st.slice(i, i + 9);
    const from = i === 0 ? (origin ? `${origin.lat},${origin.lng}` : start ? encodeURIComponent(start) : "") : q(st[i - 1]);
    const dest = q(chunk[chunk.length - 1]);
    const mid = chunk.slice(0, -1).map(q).join("|");
    links.push(`https://www.google.com/maps/dir/?api=1${from ? `&origin=${from}` : ""}&destination=${dest}${mid ? `&waypoints=${mid}` : ""}&travelmode=driving`);
  }
  const min = Math.round((route.dist / 30) * 60 + st.length * 6);

  if (!orders.length) return <p className="text-gray-400 text-sm py-6 text-center">Nessuna consegna in questo giorno.</p>;
  return (
    <div data-route>
      <div className="rounded-2xl p-4 mb-3 text-white" style={{ background: "linear-gradient(135deg,#111827,#374151)" }}>
        <div className="text-xs opacity-70">Giro consegne</div>
        <div className="text-lg font-bold">{todo.length} {todo.length === 1 ? "tappa" : "tappe"}{route.dist > 0 ? ` · circa ${Math.round(route.dist)} km, ${min} min` : ""}</div>
        <div className="text-[11px] opacity-70 mb-3">{loading ? "Cerco le posizioni degli indirizzi…" : `Partenza: ${startLabel}${start ? "" : " (imposta l'indirizzo nei dati azienda)"} · mattina prima, poi pomeriggio`}</div>
        {links.map((h, i) => (
          <a key={i} href={h} target="_blank" rel="noreferrer" className="block text-center bg-white text-gray-900 rounded-xl py-2.5 text-sm font-bold mb-1.5">{links.length > 1 ? `Apri in Google Maps (parte ${i + 1})` : "Apri il percorso in Google Maps"}</a>
        ))}
      </div>
      {st.map((x, i) => (
        <div key={x.o.id} className="flex items-center gap-3 border border-gray-200 rounded-2xl p-3 mb-2">
          <span className="w-8 h-8 rounded-full text-white font-bold text-sm flex items-center justify-center shrink-0" style={{ background: "#FF5F8D" }}>{i + 1}</span>
          <button onClick={() => onOpen && onOpen(x.o)} className="flex-1 min-w-0 text-left">
            <div className="text-sm font-bold text-gray-900 truncate">{x.o.addressLabel || clientName(x.o.clientId)}{x.o.deliveryTime ? ` · ${x.o.deliveryTime}` : ""}</div>
            <div className="text-xs text-gray-500 truncate">{x.o.addressSnapshot} · {x.o.items.reduce((t, it) => t + it.qty, 0)} pezzi</div>
            {i > 0 && x.o.deliveryTime && st.slice(0, i).some((y) => y.o.deliveryTime && y.o.deliveryTime > x.o.deliveryTime) && <div className="text-[11px] text-amber-700">Orario {x.o.deliveryTime}: con questo giro arrivi dopo, avvisa il cliente o sposta la tappa</div>}
          </button>
          {onDelivered && <button onClick={() => onDelivered(x.o.id)} className="text-xs font-bold border border-gray-300 rounded-lg px-2.5 py-1.5 shrink-0">Consegnato</button>}
        </div>
      ))}
      {route.without.length > 0 && !loading && (
        <div className="border border-amber-200 bg-amber-50 rounded-2xl p-3 mb-2 text-xs text-amber-900">
          Non trovo la posizione di: {route.without.map((o) => o.addressLabel || o.addressSnapshot || `#${o.id}`).join(", ")}. Le aggiungo in fondo: controlla l'indirizzo della struttura.
          {route.without.map((o) => (
            <div key={o.id} className="flex items-center justify-between mt-1.5 text-gray-900"><span>{o.addressLabel || clientName(o.clientId)} · {o.addressSnapshot}</span>{onDelivered && <button onClick={() => onDelivered(o.id)} className="font-bold underline">Consegnato</button>}</div>
          ))}
        </div>
      )}
      {done.length > 0 && <div className="text-xs text-gray-500 mt-2">Già consegnate: {done.map((o) => o.addressLabel || clientName(o.clientId)).join(", ")}</div>}
    </div>
  );
}
