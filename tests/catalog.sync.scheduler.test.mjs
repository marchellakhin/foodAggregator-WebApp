import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  extractCatalogSyncSecret,
  readCatalogSyncConfig,
  verifyCatalogSyncSecret,
} from "../lib/server/catalog/sync/scheduler.js";

test("catalog sync config defaults to demo and rejects an invalid max", () => {
  const config = readCatalogSyncConfig({});

  assert.equal(config.providerCode, "demo");
  assert.equal(config.maxOffers, 500);
  assert.equal(config.secretConfigured, false);
  assert.equal(config.schedulerConfigured, false);

  assert.throws(
    () => readCatalogSyncConfig({ CATALOG_SYNC_MAX_OFFERS: "0" }),
    /lebih dari 0/
  );
});

test("catalog sync config caps max offers and marks a verified scheduler", () => {
  const config = readCatalogSyncConfig({
    CATALOG_SYNC_SECRET: "secret-value",
    CATALOG_SYNC_PROVIDER: " MANUAL ",
    CATALOG_SYNC_MAX_OFFERS: "99999",
    CATALOG_SYNC_SCHEDULER_ENABLED: "true",
  });

  assert.equal(config.secretConfigured, true);
  assert.equal(config.schedulerEnabled, true);
  assert.equal(config.schedulerConfigured, true);
  assert.equal(config.providerCode, "manual");
  assert.equal(config.maxOffers, 2000);
});

test("a secret alone does not claim the scheduler is configured", () => {
  const config = readCatalogSyncConfig({
    CATALOG_SYNC_SECRET: "secret-value",
  });

  assert.equal(config.secretConfigured, true);
  assert.equal(config.schedulerEnabled, false);
  assert.equal(config.schedulerConfigured, false);
});

test("the scheduler workflow runs every three hours and authenticates the internal endpoint", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/catalog-sync.yml", import.meta.url),
    "utf8"
  );

  assert.match(workflow, /cron:\s*["']0 \*\/3 \* \* \*["']/);
  assert.match(workflow, /CATALOG_SYNC_SECRET:\s*\$\{\{\s*secrets\.CATALOG_SYNC_SECRET\s*\}\}/);
  assert.match(workflow, /APP_BASE_URL/);
  assert.match(workflow, /Authorization: Bearer \$\{CATALOG_SYNC_SECRET\}/);
  assert.match(workflow, /\/api\/internal\/catalog-sync/);
  assert.match(workflow, /if \[\[ -z "\$\{CATALOG_SYNC_SECRET\}" \]\]/);
});

test("a whitespace-only secret is not treated as configured", () => {
  const config = readCatalogSyncConfig({
    CATALOG_SYNC_SECRET: "   ",
    CATALOG_SYNC_SCHEDULER_ENABLED: "true",
  });

  assert.equal(config.secretConfigured, false);
  assert.equal(config.schedulerEnabled, true);
  assert.equal(config.schedulerConfigured, false);
  assert.equal(verifyCatalogSyncSecret("   ", config.secret), false);
});

test("catalog sync secret comparison is exact", () => {
  assert.equal(verifyCatalogSyncSecret("abc", "abc"), true);
  assert.equal(verifyCatalogSyncSecret("abc", "abd"), false);
  assert.equal(verifyCatalogSyncSecret("abc", "abcd"), false);
  assert.equal(verifyCatalogSyncSecret("", "abc"), false);
  assert.equal(verifyCatalogSyncSecret(null, "abc"), false);
});

test("catalog sync secret can be read from a header or bearer token", () => {
  const headerRequest = {
    headers: {
      get(name) {
        return name === "x-catalog-sync-secret" ? "header-secret" : null;
      },
    },
  };
  const bearerRequest = {
    headers: {
      get(name) {
        return name === "authorization" ? "Bearer bearer-secret" : null;
      },
    },
  };

  assert.equal(extractCatalogSyncSecret(headerRequest), "header-secret");
  assert.equal(extractCatalogSyncSecret(bearerRequest), "bearer-secret");
  assert.equal(extractCatalogSyncSecret({ headers: { get: () => null } }), null);
});
