// Stop even a directly opened regression page before it can touch IndexedDB.
import { CONFIG } from "../js/config.js";

if (location.hostname !== "127.0.0.1" || !CONFIG.DB_NAME.endsWith("TEST")) {
  throw Error("Run regression pages with npm test on the isolated TEST server");
}
