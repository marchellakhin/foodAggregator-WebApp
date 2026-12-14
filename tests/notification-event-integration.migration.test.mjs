import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(
  new URL("../supabase/migrations/007_submission_notification_triggers.sql", import.meta.url),
  "utf8"
);

function getFunctionBody(name) {
  const start = migration.indexOf(`CREATE OR REPLACE FUNCTION public.${name}()`);
  assert.notEqual(start, -1, `Function ${name} must exist`);
  const end = migration.indexOf("$function$;", start);
  assert.notEqual(end, -1, `Function ${name} must terminate`);
  return migration.slice(start, end + "$function$;".length);
}

test("adds a nullable event key with a unique partial index", () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS event_key TEXT/i);
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_event_key[\s\S]*?WHERE event_key IS NOT NULL/i);
});

test("creates a private delivery outbox with supported channels and statuses", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.notification_deliveries/i);
  assert.match(migration, /channel IN \('in_app', 'email'\)/i);
  assert.match(migration, /status IN \('pending', 'delivered', 'failed', 'skipped'\)/i);
  assert.match(migration, /UNIQUE \(notification_id, channel\)/i);
});

test("keeps delivery metadata inaccessible to browser roles", () => {
  assert.match(migration, /ALTER TABLE public\.notification_deliveries ENABLE ROW LEVEL SECURITY/i);
  assert.match(migration, /REVOKE ALL ON public\.notification_deliveries\s+FROM PUBLIC, anon, authenticated/i);
  assert.match(migration, /GRANT ALL ON public\.notification_deliveries TO service_role/i);
});

test("new submission trigger targets the parent table after insert", () => {
  assert.match(migration, /CREATE TRIGGER trg_p3_umkm_submission_created_notification\s+AFTER INSERT ON public\.umkm_submissions/i);
  assert.match(getFunctionBody("notify_p3_umkm_submission_created"), /user_role\.role = 'admin'/i);
});

test("new submissions produce in-app delivery and queue Admin email", () => {
  const body = getFunctionBody("notify_p3_umkm_submission_created");
  assert.match(body, /'submission\.created'/i);
  assert.match(body, /'in_app',\s*'delivered'/i);
  assert.match(body, /'email',\s*'pending'/i);
});

test("Admin review trigger targets review inserts, not all submission status updates", () => {
  assert.match(migration, /CREATE TRIGGER trg_p3_umkm_submission_reviewed_notification\s+AFTER INSERT ON public\.submission_reviews/i);
  assert.doesNotMatch(migration, /CREATE TRIGGER[^;]*AFTER UPDATE[^;]*ON public\.umkm_submissions/is);
});

test("status notification includes review action and status for the applicant", () => {
  const body = getFunctionBody("notify_p3_umkm_submission_reviewed");
  assert.match(body, /'submission\.status_changed'/i);
  assert.match(body, /'reviewAction', NEW\.action/i);
  assert.match(body, /'status', v_submission_status/i);
  assert.match(body, /v_applicant_id/i);
});

test("review notes are included only when visible to the applicant", () => {
  const body = getFunctionBody("notify_p3_umkm_submission_reviewed");
  assert.match(body, /WHEN NEW\.visible_to_applicant THEN NEW\.note\s+ELSE NULL/i);
});

test("both trigger functions use SECURITY DEFINER and an empty search path", () => {
  for (const name of [
    "notify_p3_umkm_submission_created",
    "notify_p3_umkm_submission_reviewed",
  ]) {
    const body = getFunctionBody(name);
    assert.match(body, /SECURITY DEFINER/i);
    assert.match(body, /SET search_path = ''/i);
  }
});

test("event keys and delivery uniqueness prevent duplicate records", () => {
  assert.match(migration, /submission\.created:%s:%s/i);
  assert.match(migration, /submission\.status_changed:%s:%s/i);
  assert.equal((migration.match(/ON CONFLICT \(event_key\) WHERE event_key IS NOT NULL DO NOTHING/gi) ?? []).length, 2);
  assert.equal((migration.match(/ON CONFLICT \(notification_id, channel\) DO NOTHING/gi) ?? []).length, 2);
});

test("trigger function execution is revoked from API roles", () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.notify_p3_umkm_submission_created\(\)\s+FROM PUBLIC, anon, authenticated/i);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.notify_p3_umkm_submission_reviewed\(\)\s+FROM PUBLIC, anon, authenticated/i);
});
