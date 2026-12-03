// Collegamento diretto al database per le funzioni su Vercel.
// Richiede la variabile DATABASE_URL (stringa di connessione di Neon) nelle impostazioni del progetto Vercel.
import { neon } from "@neondatabase/serverless";

let sql;
export function db() {
  if (!process.env.DATABASE_URL) throw new Error("Manca DATABASE_URL nelle variabili di Vercel");
  if (!sql) sql = neon(process.env.DATABASE_URL);
  return sql;
}
export const q = (text, params = []) => db().query(text, params);
export const uuid = () => crypto.randomUUID();
