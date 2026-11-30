// The SQLite store: what goes in comes back out, and a save writes only what changed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "befikr-store-"));
process.env.BEFIKR_DATA_DIR = dir;
const store = await import("../src/store.js");
const { seed } = await import("../src/seed.js");
const { talk } = await import("../src/care.js");

const now = Date.parse("2026-11-30T10:30:00+05:30");
const FILE = path.join(dir, "befikr.db");
const reopen = () => { store.close(); store.open(FILE); return store.load(); };
const plain = (x) => JSON.parse(JSON.stringify(x));

before(async () => { store.open(FILE); store.replace(await seed(now)); });
after(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test("the whole care log comes back as it was saved", async () => {
  const saved = plain(store.get());
  assert.deepEqual(reopen(), saved);
});

test("a new sentence writes its own row and nothing else", async () => {
  const db = store.load();
  await talk(db, "BP 138 ઉપર 84 આવ્યું.", now + 60000, { useAi: false });
  const rows = store._saveNow();
  assert.ok(rows >= 1 && rows <= 3, `wrote ${rows} rows`); // the entry, plus anything the rules updated
  assert.equal(store._saveNow(), 0, "an unchanged log writes nothing");
  assert.equal(reopen().entries.at(-1).text, "BP 138 ઉપર 84 આવ્યું.");
});

test("records removed in memory are removed from the database, and order is kept", async () => {
  const db = store.load();
  const first = db.alerts[0].id;
  db.alerts[db.alerts.length - 1].acknowledged = now;
  db.alerts.shift();
  store._saveNow();
  const back = reopen();
  assert.ok(!back.alerts.some((a) => a.id === first));
  assert.deepEqual(back.alerts.map((a) => a.id), db.alerts.map((a) => a.id));
  assert.equal(back.alerts.at(-1).acknowledged, now);
});

test("care events can be queried straight from SQL", () => {
  const bp = store.events({ type: "vital", kind: "bp", from: now - 3 * 86400000 });
  assert.ok(bp.length >= 2);
  assert.ok(bp.every((e) => e.systolic > e.diastolic && e.ts >= now - 3 * 86400000));
  assert.ok(bp.some((e) => e.systolic === 138 && e.diastolic === 84));
  assert.ok(store.events({ type: "medicine", medicineId: "amlodipine" }).every((e) => e.medicineId === "amlodipine"));
});

test("a care log from before the database is imported once", async () => {
  const old = path.join(dir, "old");
  fs.mkdirSync(old);
  const data = plain(await seed(now));
  fs.writeFileSync(path.join(old, "befikr.json"), JSON.stringify(data));
  store.close();
  // A fresh process pointed at a folder holding only befikr.json.
  const script = `process.env.BEFIKR_DATA_DIR = ${JSON.stringify(old)};
    const s = await import(${JSON.stringify(new URL("../src/store.js", import.meta.url).href)});
    console.log(JSON.stringify({ n: s.load().entries.length }));`;
  const { execFileSync } = await import("node:child_process");
  const out = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" }).trim().split("\n").at(-1));
  assert.equal(out.n, data.entries.length);
  assert.ok(fs.existsSync(path.join(old, "befikr.json.imported")));
  assert.ok(!fs.existsSync(path.join(old, "befikr.json")));
  store.open(FILE);
});

test("a backup is a working copy of the database", () => {
  const to = store.backup(path.join(dir, "backups", "copy.db"));
  const copy = new DatabaseSync(to);
  const n = copy.prepare("SELECT count(*) AS n FROM docs WHERE collection = 'entries'").get().n;
  copy.close();
  assert.equal(n, store.load().entries.length);
});
