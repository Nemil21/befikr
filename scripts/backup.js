// A dated copy of the care log, safe to take while Befikr is running:
//   npm run backup                       (data/backups/befikr-YYYY-MM-DD-HHMM.db)
//   docker compose exec befikr npm run backup   (into the befikr-data volume, at /data/backups)
import path from "node:path";
import * as store from "../src/store.js";

const dir = process.argv[2] || path.join(process.env.BEFIKR_DATA_DIR || "data", "backups");
const stamp = new Date().toISOString().slice(0, 16).replace("T", "-").replace(":", "");
if (!store.load()) {
  console.error("There is no care log to back up yet.");
  process.exit(1);
}
console.log(`Backed up to ${store.backup(path.join(dir, `befikr-${stamp}.db`))}`);
store.close();
