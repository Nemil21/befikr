// One family's care log in SQLite (node:sqlite, built into Node: no database
// server and no dependency, so `docker compose up` stays one step). The app
// works on the whole record in memory as before; saving writes only the rows
// that changed, so a new sentence or message touches one row, not the whole
// data set. Every care event also gets its own row in `events`, so readings,
// doses and symptoms can be queried directly.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DATA_DIR = process.env.BEFIKR_DATA_DIR || path.resolve("data");
// Rows are scoped by family, ready for more than one family per server.
const FAMILY = process.env.BEFIKR_FAMILY || "default";

let sql = null;
let file = null;
let db = null;
let timer = null;
let q = null;
const written = new Map(); // what each row held when last written, so unchanged rows are skipped
let mirror = null; // optional copy elsewhere (Neon Postgres): told what each save wrote
let pending = []; // what this save wrote, for the mirror

// Every save's writes are also handed to fn (see src/postgres.js).
export function setMirror(fn) { mirror = fn; }

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS meta (family TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (family, key));
  CREATE TABLE IF NOT EXISTS docs (family TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL, ts INTEGER, body TEXT NOT NULL,
    PRIMARY KEY (family, collection, id));
  CREATE TABLE IF NOT EXISTS events (family TEXT NOT NULL, entry_id TEXT NOT NULL, ts INTEGER NOT NULL, type TEXT NOT NULL,
    kind TEXT, name TEXT, medicine_id TEXT, status TEXT, slot TEXT, value REAL, systolic INTEGER, diastolic INTEGER, red INTEGER,
    body TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS events_by_kind ON events (family, type, kind, ts);
  CREATE INDEX IF NOT EXISTS events_by_entry ON events (family, entry_id);
`;

// Opens the database (once). Tests pass ":memory:".
export function open(where = path.join(DATA_DIR, "befikr.db")) {
  if (sql && where === file) return sql;
  close();
  if (where !== ":memory:") fs.mkdirSync(path.dirname(where), { recursive: true });
  sql = new DatabaseSync(where);
  file = where;
  sql.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
  sql.exec(SCHEMA);
  q = {
    meta: sql.prepare("INSERT INTO meta (family, key, body) VALUES (?, ?, ?) ON CONFLICT (family, key) DO UPDATE SET body = excluded.body"),
    dropMeta: sql.prepare("DELETE FROM meta WHERE family = ? AND key = ?"),
    doc: sql.prepare(`INSERT INTO docs (family, collection, id, ts, body) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (family, collection, id) DO UPDATE SET ts = excluded.ts, body = excluded.body`),
    dropDoc: sql.prepare("DELETE FROM docs WHERE family = ? AND collection = ? AND id = ?"),
    event: sql.prepare(`INSERT INTO events (family, entry_id, ts, type, kind, name, medicine_id, status, slot, value, systolic, diastolic, red, body)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    dropEvents: sql.prepare("DELETE FROM events WHERE family = ? AND entry_id = ?"),
  };
  return sql;
}

export function close() {
  if (timer) flush();
  sql?.close();
  sql = null;
  file = null;
  db = null;
  written.clear();
}

// A list of records that each have an id is stored a row per record;
// anything else (the profile, settings) is stored whole.
const isCollection = (v) => Array.isArray(v) && v.every((x) => x && typeof x === "object" && typeof x.id === "string");

export function load() {
  if (db) return db;
  const s = open();
  const meta = s.prepare("SELECT key, body FROM meta WHERE family = ?").all(FAMILY);
  if (!meta.length) return importJson();
  db = {};
  for (const m of meta) {
    written.set(`\0${m.key}`, m.body);
    if (m.key === "$collections") for (const name of JSON.parse(m.body)) db[name] ||= [];
    else db[m.key] = JSON.parse(m.body);
  }
  for (const row of s.prepare("SELECT collection, id, body FROM docs WHERE family = ? ORDER BY rowid").all(FAMILY)) {
    (db[row.collection] ||= []).push(JSON.parse(row.body));
    written.set(`${row.collection}\0${row.id}`, row.body);
  }
  return db;
}

// A care log from before the database (data/befikr.json) is brought over once,
// and the file is kept, renamed, in case anything needs checking.
function importJson(from = path.join(DATA_DIR, "befikr.json")) {
  if (file === ":memory:" || !fs.existsSync(from)) return null;
  db = JSON.parse(fs.readFileSync(from, "utf8"));
  saveNow();
  fs.renameSync(from, `${from}.imported`);
  console.log(`[befikr] Imported ${from} into the database.`);
  return db;
}

export function replace(next) {
  open();
  clearTimeout(timer);
  timer = null;
  sql.exec("BEGIN");
  try {
    for (const table of ["meta", "docs", "events"]) sql.prepare(`DELETE FROM ${table} WHERE family = ?`).run(FAMILY);
    sql.exec("COMMIT");
  } catch (err) {
    sql.exec("ROLLBACK");
    throw err;
  }
  written.clear();
  db = next;
  pending.push({ op: "reset" });
  saveNow();
  return db;
}

export function save() {
  clearTimeout(timer);
  timer = setTimeout(() => { timer = null; saveNow(); }, 200);
}

// Write any pending save now (on shutdown).
export function flush() {
  if (!timer || !db) return;
  clearTimeout(timer);
  timer = null;
  saveNow();
}

function writeEvents(entry) {
  q.dropEvents.run(FAMILY, entry.id);
  for (const e of entry.events || []) {
    const value = e.kind === "sugar" ? e.value : null;
    q.event.run(FAMILY, entry.id, entry.ts, e.type, e.kind ?? null, e.name ?? null, e.medicineId ?? null, e.status ?? null,
      e.slot ?? null, value ?? null, e.systolic ?? null, e.diastolic ?? null, e.red === undefined ? null : Number(e.red), JSON.stringify(e));
  }
}

function saveNow() {
  open();
  const next = new Map(); // every row as it will be after this save
  const collections = [];
  let rows = 0;
  sql.exec("BEGIN");
  try {
    for (const [key, value] of Object.entries(db)) {
      if (isCollection(value)) {
        collections.push(key);
        for (const item of value) {
          const k = `${key}\0${item.id}`;
          const body = JSON.stringify(item);
          next.set(k, body);
          if (written.get(k) === body) continue;
          q.doc.run(FAMILY, key, item.id, typeof item.ts === "number" ? item.ts : null, body);
          pending.push({ op: "doc", collection: key, id: item.id, ts: typeof item.ts === "number" ? item.ts : null, body });
          if (key === "entries") writeEvents(item);
          rows++;
        }
      } else {
        const body = JSON.stringify(value ?? null);
        next.set(`\0${key}`, body);
        if (written.get(`\0${key}`) === body) continue;
        q.meta.run(FAMILY, key, body);
        pending.push({ op: "meta", key, body });
        rows++;
      }
    }
    next.set("\0$collections", JSON.stringify(collections));
    if (written.get("\0$collections") !== next.get("\0$collections")) {
      q.meta.run(FAMILY, "$collections", next.get("\0$collections"));
      pending.push({ op: "meta", key: "$collections", body: next.get("\0$collections") });
    }
    // Records that are gone from memory (old notifications, a removed key).
    for (const k of written.keys()) {
      if (next.has(k)) continue;
      const [collection, id] = k.split("\0");
      if (collection) {
        q.dropDoc.run(FAMILY, collection, id);
        pending.push({ op: "dropDoc", collection, id });
        if (collection === "entries") q.dropEvents.run(FAMILY, id);
      } else {
        q.dropMeta.run(FAMILY, id);
        pending.push({ op: "dropMeta", key: id });
      }
      rows++;
    }
    sql.exec("COMMIT");
  } catch (err) {
    sql.exec("ROLLBACK");
    written.clear(); // the next save writes everything again
    pending = [];
    throw err;
  }
  written.clear();
  for (const [k, body] of next) written.set(k, body);
  const ops = pending;
  pending = [];
  mirror?.(ops);
  return rows;
}

export const get = () => db;

// Every row as the mirror stores it, to bring a new or lagging copy up to date.
export function allRows() {
  const ops = [];
  for (const [k, body] of written) {
    const [collection, id] = k.split("\0");
    if (collection) {
      const ts = JSON.parse(body)?.ts;
      ops.push({ op: "doc", collection, id, ts: typeof ts === "number" ? ts : null, body });
    }
    else ops.push({ op: "meta", key: id, body });
  }
  return ops;
}

// Care events straight from SQL, newest last: { type, kind, medicineId, name, from, to }.
export function events({ type, kind, medicineId, name, from = 0, to = Number.MAX_SAFE_INTEGER } = {}) {
  open();
  const where = ["family = ?", "ts >= ?", "ts <= ?"];
  const args = [FAMILY, from, to];
  for (const [col, v] of [["type", type], ["kind", kind], ["medicine_id", medicineId], ["name", name]]) {
    if (v !== undefined) { where.push(`${col} = ?`); args.push(v); }
  }
  return sql.prepare(`SELECT entry_id AS entryId, ts, body FROM events WHERE ${where.join(" AND ")} ORDER BY ts, rowid`).all(...args)
    .map((r) => ({ entryId: r.entryId, ts: r.ts, ...JSON.parse(r.body) }));
}

// A consistent copy of the database, safe to take while Befikr is running.
export function backup(to) {
  open();
  flush();
  fs.mkdirSync(path.dirname(to), { recursive: true });
  sql.prepare("VACUUM INTO ?").run(to);
  return to;
}

export { saveNow as _saveNow };
