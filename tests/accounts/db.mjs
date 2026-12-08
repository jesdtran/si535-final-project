// Builds an in-memory Postgres (PGlite) with the Supabase stub and the real accounts migration,
// and runs statements as a given user the way Supabase's API does (role + JWT claims per transaction).
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const migrations = join(here, "..", "..", "supabase", "migrations");

export async function makeDb() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(readFileSync(join(here, "supabase-stub.sql"), "utf8"));
  for (const f of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(migrations, f), "utf8"));
  }
  return db;
}

// claims: null for anonymous, otherwise { sub, amr: [{ method, timestamp }] , ... }
export async function as(db, claims, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify({ role: "authenticated", aud: "authenticated", ...claims }) : ""]);
    await tx.exec(`set local role ${claims ? "authenticated" : "anon"}`);
    return tx.query(sql, params);
  });
}

export const nowSec = () => Math.floor(Date.now() / 1000);
export const claimsFor = (id, method = "password", ageSec = 0) => ({ sub: id, amr: [{ method, timestamp: nowSec() - ageSec }], session_id: crypto.randomUUID() });
