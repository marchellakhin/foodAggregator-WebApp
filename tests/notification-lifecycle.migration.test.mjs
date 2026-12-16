import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/018_notification_lifecycle_and_catalog_price_alerts.sql", import.meta.url),
  "utf8"
);

test("creates a private alert projection with one open alert per platform", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.catalog_price_alerts/i);
  assert.match(migration, /status IN \('stale', 'resolved'\)/i);
  assert.match(migration, /uq_catalog_price_alerts_one_stale_per_platform[\s\S]*?WHERE status = 'stale'/i);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(migration, /GRANT ALL ON public\.catalog_price_alerts TO service_role/i);
});

test("promotion lifecycle RPC emits active and completed events idempotently", () => {
  assert.match(migration, /FUNCTION public\.dispatch_due_promotion_status_notifications\(\s*p_batch_size INTEGER DEFAULT 100\s*\)/i);
  assert.match(migration, /'promotion\.status_changed'/i);
  assert.match(migration, /'active'::TEXT AS event_status/i);
  assert.match(migration, /'completed'::TEXT AS event_status/i);
  assert.match(migration, /ON CONFLICT \(event_key\) WHERE event_key IS NOT NULL DO NOTHING/i);
  assert.match(migration, /payment_status = 'paid'/i);
  assert.match(migration, /invoice\.paid_at <= invoice\.due_at/i);
  assert.match(migration, /invoice\.refund_status = 'not_requested'/i);
});

test("promotion notification RPC can only run as service role", () => {
  assert.match(migration, /auth\.role\(\) IS DISTINCT FROM 'service_role'/i);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.dispatch_due_promotion_status_notifications\(INTEGER\)[\s\S]*?FROM PUBLIC, anon, authenticated/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.dispatch_due_promotion_status_notifications\(INTEGER\)[\s\S]*?TO service_role/i);
});

test("catalog alert RPC supports stale and recovered events and stable alert IDs", () => {
  assert.match(migration, /FUNCTION public\.process_catalog_price_alert_event/i);
  assert.match(migration, /catalog\.price_update_stale/i);
  assert.match(migration, /catalog\.price_update_recovered/i);
  assert.match(migration, /ON CONFLICT \(alert_id\) DO UPDATE/i);
  assert.match(migration, /'alertStatus', 'resolved'/i);
  assert.match(migration, /ON CONFLICT \(event_key\) WHERE event_key IS NOT NULL DO NOTHING/i);
});

test("catalog event RPC execution is restricted to service role", () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.process_catalog_price_alert_event\([\s\S]*?FROM PUBLIC, anon, authenticated/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.process_catalog_price_alert_event\([\s\S]*?TO service_role/i);
});
