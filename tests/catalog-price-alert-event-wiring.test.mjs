import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const handler = await readFile(
  new URL("../lib/server/catalog/sync/admin-sync-route-handler.js", import.meta.url),
  "utf8"
);

test("manual and scheduled catalog sync both install the P3 event sink", () => {
  assert.match(handler, /import \{ createCatalogPriceAlertEventSink \} from "\.\/catalog-price-alert-event-sink\.js"/);
  assert.equal(
    (handler.match(/eventSink:\s*createCatalogPriceAlertEventSink\(\)/g) ?? []).length,
    2
  );
});
