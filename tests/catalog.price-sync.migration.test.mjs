import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(
  new URL(
    "../supabase/migrations/019_sprint4_p2_price_sync.sql",
    import.meta.url
  ),
  "utf8"
);

const P2_TABLES = [
  "catalog_price_sync_jobs",
  "catalog_offer_sync_state",
  "catalog_stale_alerts",
  "catalog_offer_overrides",
];

function assertTable(table) {
  assert.match(
    migration,
    new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}`, "i")
  );
}

test("creates the four P2 catalog tables", () => {
  for (const table of P2_TABLES) {
    assertTable(table);
  }
});

test("sync jobs enforce status, finish time, counts, and idempotent job key", () => {
  assert.match(
    migration,
    /status TEXT NOT NULL DEFAULT 'running'\s+CHECK \(status IN \('running', 'succeeded', 'partial', 'failed'\)\)/i
  );
  assert.match(migration, /UNIQUE \(job_key\)/i);
  assert.match(
    migration,
    /status = 'running' AND finished_at IS NULL/i
  );
  assert.match(
    migration,
    /status <> 'running' AND finished_at IS NOT NULL/i
  );
  assert.match(
    migration,
    /items_succeeded \+ items_failed <= items_total/i
  );
  assert.match(
    migration,
    /triggered_by UUID REFERENCES auth\.users\(id\) ON DELETE SET NULL/i
  );
});

test("offer sync state tracks freshness and failures per offer and platform", () => {
  assert.match(
    migration,
    /CONSTRAINT catalog_offer_sync_state_offer_platform_unique\s+UNIQUE \(offer_id, platform_id\)/i
  );
  assert.match(migration, /last_price_updated_at TIMESTAMPTZ/i);
  assert.match(migration, /last_availability_updated_at TIMESTAMPTZ/i);
  assert.match(
    migration,
    /consecutive_failures INTEGER NOT NULL DEFAULT 0\s+CHECK \(consecutive_failures >= 0\)/i
  );
  assert.match(
    migration,
    /last_success_at <= last_attempt_at/i
  );
});

test("stale alerts enforce the 24 hour threshold and open-alert uniqueness", () => {
  assert.match(
    migration,
    /hours_stale NUMERIC\(10,2\) NOT NULL\s+CHECK \(hours_stale > 24\)/i
  );
  assert.match(
    migration,
    /severity TEXT NOT NULL\s+CHECK \(severity IN \('warning', 'critical'\)\)/i
  );
  assert.match(
    migration,
    /stale_basis TEXT NOT NULL\s+CHECK \(stale_basis IN \('price', 'availability', 'both'\)\)/i
  );
  assert.match(
    migration,
    /CONSTRAINT catalog_stale_alerts_event_key_unique\s+UNIQUE \(event_key\)/i
  );
  assert.match(
    migration,
    /CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_stale_alerts_open_offer_platform\s+ON public\.catalog_stale_alerts \(offer_id, platform_id\)\s+WHERE closed_at IS NULL/i
  );
  assert.match(
    migration,
    /closed_at IS NULL OR closed_at >= opened_at/i
  );
});

test("manual overrides are admin-owned and require values while active", () => {
  assert.match(
    migration,
    /CONSTRAINT catalog_offer_overrides_offer_platform_unique\s+UNIQUE \(offer_id, platform_id\)/i
  );
  assert.match(
    migration,
    /price_override_active = FALSE\s+OR \(\s+override_price IS NOT NULL\s+AND price_override_set_at IS NOT NULL\s+\)/i
  );
  assert.match(
    migration,
    /availability_override_active = FALSE\s+OR \(\s+override_availability IS NOT NULL\s+AND availability_override_set_at IS NOT NULL\s+\)/i
  );
  assert.match(
    migration,
    /override_availability IN \('available', 'unavailable', 'unknown'\)/i
  );
});

test("updated_at triggers cover state, alerts, and overrides", () => {
  assert.match(
    migration,
    /CREATE OR REPLACE FUNCTION public\.set_sprint4_p2_updated_at\(\)/i
  );

  for (const table of [
    "catalog_offer_sync_state",
    "catalog_stale_alerts",
    "catalog_offer_overrides",
  ]) {
    assert.match(
      migration,
      new RegExp(
        `CREATE TRIGGER trg_${table}_updated_at\\s+BEFORE UPDATE ON public\\.${table}\\s+FOR EACH ROW EXECUTE FUNCTION public\\.set_sprint4_p2_updated_at\\(\\)`,
        "i"
      )
    );
  }
});

test("P2 tables keep browser roles out and grant service_role access", () => {
  for (const table of P2_TABLES) {
    assert.match(
      migration,
      new RegExp(
        `ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`,
        "i"
      )
    );
    assert.match(
      migration,
      new RegExp(
        `REVOKE ALL ON public\\.${table}\\s+FROM PUBLIC, anon, authenticated`,
        "i"
      )
    );
    assert.match(
      migration,
      new RegExp(`GRANT ALL ON public\\.${table} TO service_role`, "i")
    );
  }

  assert.match(
    migration,
    /REVOKE ALL ON FUNCTION public\.set_sprint4_p2_updated_at\(\)\s+FROM PUBLIC, anon, authenticated/i
  );
  assert.match(
    migration,
    /GRANT EXECUTE ON FUNCTION public\.set_sprint4_p2_updated_at\(\)\s+TO service_role/i
  );
});

test("migration respects P2/P3 ownership and does not implement automation", () => {
  assert.match(migration, /P3 migrations 013-018 precede this P2 migration 019/i);
  assert.doesNotMatch(migration, /ALTER TABLE public\.notifications/i);
  assert.doesNotMatch(migration, /CREATE TABLE[^;]*public\.notifications/i);
  assert.doesNotMatch(migration, /pg_cron|cron\.schedule|net\.http/i);
});
