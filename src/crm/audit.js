// Registro delle modifiche (tabella pz_audit): chi ha cambiato cosa, con il valore di prima per poterlo annullare.
// Lo scrivono il CRM della lavanderia e le modifiche ai dati fatte dagli host; lo legge solo la lavanderia.
import { useSyncExternalStore } from "react";
import { neon } from "../neonClient";

let state = { list: [], loaded: false, available: true };
const subs = new Set();
const emit = () => subs.forEach((f) => f());
export function useAudit() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
}
const id = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `a-${Date.now()}-${Math.random().toString(36).slice(2)}`);
const hasDb = () => !!(neon && typeof neon.from === "function");
const fromDb = (r) => ({ id: r.id, at: r.created_at, who: r.who, role: r.who_role, entity: r.entity, entityId: r.entity_id, label: r.label, op: r.op, before: r.before, after: r.after, undone: r.undone, seen: r.seen });

export async function loadAudit() {
  if (!hasDb()) { state = { ...state, loaded: true }; emit(); return; }
  const { data, error } = await neon.from("pz_audit").select("*").order("created_at", { ascending: false }).limit(300);
  state = { ...state, loaded: true, available: !error, list: error ? state.list : (data || []).map(fromDb) };
  emit();
}
// op: tipo di modifica, per sapere come annullarla (vedi undoOps nel CRM)
export async function logChange({ who, role = "lavanderia", entity, entityId, label, op, before = null, after = null }) {
  const row = { id: id(), at: new Date().toISOString(), who, role, entity, entityId: String(entityId ?? ""), label, op, before, after, undone: false, seen: role === "lavanderia" };
  state = { ...state, list: [row, ...state.list] };
  emit();
  if (!hasDb()) return;
  const { error } = await neon.from("pz_audit").insert([{ id: row.id, who, who_role: role, entity, entity_id: row.entityId, label, op, before, after, seen: row.seen }]);
  if (error) { state = { ...state, available: false }; emit(); }
}
export async function markAudit(auditId, fields) {
  state = { ...state, list: state.list.map((r) => (r.id === auditId ? { ...r, ...fields } : r)) };
  emit();
  if (hasDb()) await neon.from("pz_audit").update(fields).eq("id", auditId);
}
