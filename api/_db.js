// Collegamento diretto al database per le funzioni su Vercel.
// Usa PZ_DATABASE_URL (stringa di connessione del branch "main" di Neon, lo stesso usato dall'app).
// DATABASE_URL resta come riserva: il collegamento Neon-Vercel la imposta e negli indirizzi di prova
// punta a una copia del database, quindi non va bene per le prove.
import { neon } from "@neondatabase/serverless";

let sql;
export function db() {
  const url = process.env.PZ_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("Manca PZ_DATABASE_URL nelle variabili di Vercel");
  if (!sql) sql = neon(url);
  return sql;
}
export const q = (text, params = []) => db().query(text, params);
export const uuid = () => crypto.randomUUID();
