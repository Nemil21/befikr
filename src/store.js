// A single JSON file is enough for one family's care log, and keeps the
// prototype free of a database server. Writes go to a temp file first, then
// rename, so a crash never leaves a half-written file.
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.BEFIKR_DATA_DIR || path.resolve("data");
const FILE = path.join(DATA_DIR, "befikr.json");

let db = null;
let timer = null;

export function load() {
  if (db) return db;
  if (fs.existsSync(FILE)) db = JSON.parse(fs.readFileSync(FILE, "utf8"));
  return db;
}

export function replace(next) {
  db = next;
  saveNow();
  return db;
}

export function save() {
  clearTimeout(timer);
  timer = setTimeout(() => { timer = null; saveNow(); }, 200);
}

function saveNow() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  fs.renameSync(tmp, FILE);
}

// Write any pending save now (on shutdown).
export function flush() {
  if (!timer || !db) return;
  clearTimeout(timer);
  timer = null;
  saveNow();
}

export const get = () => db;
