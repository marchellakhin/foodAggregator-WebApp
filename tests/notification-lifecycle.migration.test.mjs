import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const lifecycleMigration = await readFile(
  new URL("../supabase/migrations/018_notification_lifecycle_and_catalog_price_alerts.sql", import.meta.url),
  "utf8"
);

const compatibilityMigration = await readFile(
  new URL("../supabase/migrations/020_p2_catalog_price_alert_compatibility.sql", import.meta.url),
  "utf8"
);

test("migration 018 retains the original P3 alert projection for history", () => {
  assert.match(
    lifecycleMigration,
    /CREATE TABLE IF NOT EXISTS public\.catalog_price_alerts/i
  );
  assert.match(lifecycleMigration, /status IN \('stale', 'resolved'\)/i);
  assert.match(
    lifecycleMigration,
    /uq_catalog_price_alerts_one_stale_per_platform[\s\S]*?WHERE status = 'stale'/i
  );
  assert.match(lifecycleMigration, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(
    lifecycleMigration,
    /GRANT ALL ON public\.catalog_price_alerts TO service_role/i
  );
});

test("promotion lifecycle RPC emits active and completed events idempotently", () => {
  assert.match(
    lifecycleMigration,
    /FUNCTION public\.dispatch_due_promotion_status_notifications\(\s*p_batch_size INTEGER DEFAULT 100\s*\)/i
  );
  assert.match(lifecycleMigration, /'promotion\.status_changed'/i);
  assert.match(lifecycleMigration, /'active'::TEXT AS event_status/i);
  assert.match(lifecycleMigration, /'completed'::TEXT AS event_status/i);
  assert.match(
    lifecycleMigration,
    /ON CONFLICT \(event_key\) WHERE event_key IS NOT NULL DO NOTHING/i
  );
  assert.match(lifecycleMigration, /payment_status = 'paid'/i);
  assert.match(lifecycleMigration, /invoice\.paid_at <= invoice\.due_at/i);
  assert.match(lifecycleMigration, /invoice\.refund_status = 'not_requested'/i);
});

test("promotion notification RPC can only run as service role", () => {
  assert.match(
    lifecycleMigration,
    /auth\.role\(\) IS DISTINCT FROM 'service_role'/i
  );
  assert.match(
    lifecycleMigration,
    /REVOKE ALL ON FUNCTION public\.dispatch_due_promotion_status_notifications\(INTEGER\)[\s\S]*?FROM PUBLIC, anon, authenticated/i
  );
  assert.match(
    lifecycleMigration,
    /GRANT EXECUTE ON FUNCTION public\.dispatch_due_promotion_status_notifications\(INTEGER\)[\s\S]*?TO service_role/i
  );
});

test("migration 020 extends the projection with P2 offer/platform identity", () => {
  assert.match(
    compatibilityMigration,
    /ADD COLUMN IF NOT EXISTS event_key TEXT/i
  );
  assert.match(
    compatibilityMigration,
    /ADD COLUMN IF NOT EXISTS offer_id UUID/i
  );
  assert.match(
    compatibilityMigration,
    /ADD COLUMN IF NOT EXISTS source_platform_id BIGINT/i
  );
  assert.match(
    compatibilityMigration,
    /ADD COLUMN IF NOT EXISTS platform_code TEXT/i
  );
  assert.match(
    compatibilityMigration,
    /DROP INDEX IF EXISTS public\.uq_catalog_price_alerts_one_stale_per_platform/i
  );
  assert.match(
    compatibilityMigration,
    /uq_catalog_price_alerts_event_key[\s\S]*?ON public\.catalog_price_alerts \(event_key\)/i
  );
});

test("migration 020 consumes the P2 eventKey and reads authoritative P2 source rows", () => {
  assert.match(
    compatibilityMigration,
    /FUNCTION public\.process_catalog_price_alert_event\(\s*p_event_key TEXT\s*\)/i
  );
  assert.match(
    compatibilityMigration,
    /FROM public\.catalog_stale_alerts AS alert[\s\S]*?INNER JOIN public\.platforms AS platform/i
  );
  assert.match(compatibilityMigration, /WHERE alert\.event_key = p_event_key/i);
  assert.match(compatibilityMigration, /alert\.closed_at/i);
  assert.doesNotMatch(
    compatibilityMigration,
    /catalog\.price_update_recovered/i
  );
});

test("migration 020 reconciles source updates and closures in bounded batches", () => {
  assert.match(
    compatibilityMigration,
    /FUNCTION public\.reconcile_catalog_price_alerts\(\s*p_batch_size INTEGER DEFAULT 100\s*\)/i
  );
  assert.match(
    compatibilityMigration,
    /projection\.source_updated_at IS DISTINCT FROM source\.updated_at/i
  );
  assert.match(
    compatibilityMigration,
    /source\.closed_at/i
  );
  assert.match(
    compatibilityMigration,
    /LIMIT p_batch_size/i
  );
});

test("catalog alert RPCs are restricted to service role", () => {
  for (const fn of [
    "sync_p2_catalog_price_alert(TEXT)",
    "process_catalog_price_alert_event(TEXT)",
    "reconcile_catalog_price_alerts(INTEGER)",
  ]) {
    const escaped = fn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(
      compatibilityMigration,
      new RegExp(`REVOKE ALL ON FUNCTION public\\.${escaped}[\\s\\S]*?FROM PUBLIC, anon, authenticated`, "i")
    );
    assert.match(
      compatibilityMigration,
      new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${escaped}[\\s\\S]*?TO service_role`, "i")
    );
  }
});
