// An optional copy of the care log in Neon Postgres. With DATABASE_URL set,
// every row the SQLite store writes is written here too, in the same order, and
// a fresh server (a new container, another machine) starts from what Postgres
// holds. Without it nothing here runs and Befikr is SQLite alone. SQLite stays
// the working copy, so a slow or unreachable database never holds up her reply.
import pg from "pg";

export const postgresEnabled = Boolean(process.env.DATABASE_URL);
const FAMILY = process.env.BEFIKR_FAMILY || "default";

let pool = null;
let chain = Promise.resolve();
let resync = false; // a batch failed: the next one sends everything again
let snapshot = null; // () => every row of the store, for that resync
export const status = { lastWrite: null, lastError: null, rows: 0 };

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS befikr_meta (family TEXT NOT NULL, key TEXT NOT NULL, body JSONB NOT NULL, PRIMARY KEY (family, key));
  CREATE TABLE IF NOT EXISTS befikr_docs (seq BIGSERIAL, family TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL,
    ts BIGINT, body JSONB NOT NULL, PRIMARY KEY (family, collection, id));
`;

function connect() {
  // Neon's URLs say sslmode=require, which pg already treats as verify-full;
  // saying so keeps that behaviour and quiets pg's warning about the change.
  const connectionString = process.env.DATABASE_URL.replace(/sslmode=(require|prefer|verify-ca)\b/, "sslmode=verify-full");
  pool ||= new pg.Pool({ connectionString, max: 3, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
  pool.on("error", (err) => { status.lastError = err.message; });
  return pool;
}

// The care log as Postgres holds it, or null when it holds nothing yet.
export async function pull() {
  const p = connect();
  await p.query(SCHEMA);
  const meta = (await p.query("SELECT key, body FROM befikr_meta WHERE family = $1", [FAMILY])).rows;
  if (!meta.length) return null;
  const db = {};
  for (const m of meta) {
    if (m.key === "$collections") for (const name of m.body) db[name] ||= [];
    else db[m.key] = m.body;
  }
  const docs = await p.query("SELECT collection, body FROM befikr_docs WHERE family = $1 ORDER BY seq", [FAMILY]);
  for (const row of docs.rows) (db[row.collection] ||= []).push(row.body);
  return db;
}

// Called by the store after each save with what it wrote:
// { op: "reset" | "meta" | "dropMeta" | "doc" | "dropDoc", key, collection, id, ts, body }.
export function push(ops) {
  if (!ops.length && !resync) return chain;
  chain = chain.then(() => write(resync && snapshot ? [{ op: "reset" }, ...snapshot()] : ops)).then(
    (n) => { resync = false; status.lastWrite = Date.now(); status.lastError = null; status.rows += n; },
    (err) => { resync = true; status.lastError = err.message; console.warn(`[befikr] Postgres copy is behind (${err.message}); it catches up on the next save.`); },
  );
  return chain;
}

export function onResync(fn) { snapshot = fn; }

async function write(ops) {
  const c = await connect().connect();
  try {
    await c.query("BEGIN");
    for (const o of ops) {
      if (o.op === "reset") {
        await c.query("DELETE FROM befikr_meta WHERE family = $1", [FAMILY]);
        await c.query("DELETE FROM befikr_docs WHERE family = $1", [FAMILY]);
      } else if (o.op === "meta") {
        await c.query(`INSERT INTO befikr_meta (family, key, body) VALUES ($1, $2, $3::jsonb)
          ON CONFLICT (family, key) DO UPDATE SET body = excluded.body`, [FAMILY, o.key, o.body]);
      } else if (o.op === "dropMeta") {
        await c.query("DELETE FROM befikr_meta WHERE family = $1 AND key = $2", [FAMILY, o.key]);
      } else if (o.op === "doc") {
        await c.query(`INSERT INTO befikr_docs (family, collection, id, ts, body) VALUES ($1, $2, $3, $4, $5::jsonb)
          ON CONFLICT (family, collection, id) DO UPDATE SET ts = excluded.ts, body = excluded.body`, [FAMILY, o.collection, o.id, o.ts, o.body]);
      } else if (o.op === "dropDoc") {
        await c.query("DELETE FROM befikr_docs WHERE family = $1 AND collection = $2 AND id = $3", [FAMILY, o.collection, o.id]);
      }
    }
    await c.query("COMMIT");
    return ops.length;
  } catch (err) {
    await c.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    c.release();
  }
}

// Wait for queued writes (on shutdown, and in tests).
export const settled = () => chain;
export async function end() { await chain; await pool?.end(); pool = null; }
