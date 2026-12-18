import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/016_paid_promotion_schedule_and_feed.sql", import.meta.url),
  "utf8"
);

test("migration membuat schedule promosi hanya dari invoice paid", () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.create_p3_paid_promotion_schedule\(\)/i);
  assert.match(migration, /NEW\.payment_status IS DISTINCT FROM 'paid'/i);
  assert.match(migration, /NEW\.paid_at > NEW\.due_at/i);
  assert.match(migration, /NEW\.late_payment_action_status IS DISTINCT FROM 'not_required'/i);
  assert.match(migration, /v_submission_status <> 'pending_payment'/i);
  assert.match(migration, /NEW\.paid_at > v_starts_at/i);
  assert.match(migration, /detail\.package_duration_days_snapshot/i);
  assert.match(migration, /ON CONFLICT \(submission_id\) DO NOTHING/i);
});

test("migration mengaitkan pembuatan schedule setelah sinkronisasi status invoice", () => {
  assert.match(migration, /trg_z_create_p3_paid_promotion_schedule/i);
  assert.match(migration, /trg_sync_p3_promotion_submission_payment_status/i);
  assert.match(migration, /AFTER INSERT OR UPDATE OF payment_status, paid_at, due_at, refund_status/i);
});

test("public feed hanya mengembalikan promosi aktif dengan invoice paid tepat waktu", () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.get_active_promotion_feed\(/i);
  assert.match(migration, /promotion\.starts_at <= pg_catalog\.now\(\)/i);
  assert.match(migration, /promotion\.ends_at > pg_catalog\.now\(\)/i);
  assert.match(migration, /invoice\.payment_status = 'paid'/i);
  assert.match(migration, /invoice\.paid_at <= invoice\.due_at/i);
  assert.match(migration, /invoice\.paid_at <= promotion\.starts_at/i);
  assert.match(migration, /invoice\.refund_status = 'not_requested'/i);
  assert.match(migration, /invoice\.late_payment_action_status = 'not_required'/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.get_active_promotion_feed\(INTEGER\)\s+TO anon, authenticated/i);
});

test("public feed membatasi field dan ukuran hasil", () => {
  assert.match(migration, /p_limit < 1 OR p_limit > 50/i);
  assert.match(migration, /restaurant_image_url TEXT/i);
  assert.match(migration, /promotion_title TEXT/i);
  assert.match(migration, /LIMIT p_limit/i);
  assert.match(migration, /SECURITY DEFINER/i);
  assert.match(migration, /SET search_path = ''/i);
});


test("direct public promotion reads memakai eligibility yang sama dengan feed", () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION p3_private\.is_p3_promotion_publicly_visible\(/i);
  assert.match(migration, /submission\.submission_type = 'promotion'/i);
  assert.match(migration, /submission\.status NOT IN \('cancelled', 'expired'\)/i);
  assert.match(migration, /invoice\.late_payment_action_status = 'not_required'/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION p3_private\.is_p3_promotion_publicly_visible/i);
});

test("direct public promotion reads juga mengecualikan restoran nonaktif", () => {
  const helperMatch = migration.match(
    /CREATE OR REPLACE FUNCTION p3_private\.is_p3_promotion_publicly_visible\([\s\S]*?\$function\$([\s\S]*?)\$function\$/i
  );

  assert.ok(helperMatch, "visibility helper harus ditemukan");
  assert.match(helperMatch[1], /INNER JOIN public\.restaurants AS restaurant/i);
  assert.match(helperMatch[1], /restaurant\.is_active = TRUE/i);
});
