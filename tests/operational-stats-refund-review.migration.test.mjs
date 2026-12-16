import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const migrationPath = fileURLToPath(new URL(
  "../supabase/migrations/017_operational_stats_refund_review.sql",
  import.meta.url
));
const sql = await readFile(migrationPath, "utf8");

test("migration membuat RPC statistik operasional P3", () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_p3_operational_stats\(\)/i);
  assert.match(sql, /'activePromotions'/);
  assert.match(sql, /'submissionsByStatus'/);
  assert.match(sql, /'pending_approval'/);
  assert.match(sql, /'revision_requested'/);
  assert.match(sql, /restaurant\.is_active = TRUE/i);
  assert.match(sql, /invoice\.payment_status = 'paid'/i);
  assert.match(sql, /invoice\.refund_status = 'not_requested'/i);
});

test("RPC statistik hanya dapat dipanggil service role", () => {
  assert.match(sql, /IF auth\.role\(\) IS DISTINCT FROM 'service_role'/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.get_p3_operational_stats\(\)\s+FROM PUBLIC, anon, authenticated/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.get_p3_operational_stats\(\)\s+TO service_role/i);
});

test("migration menyediakan antrean refund review hanya untuk action refund yang gagal/manual", () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_p3_refund_review_queue\(/i);
  assert.match(sql, /invoice\.late_payment_action IN \('refund', 'manual_refund'\)/i);
  assert.match(sql, /invoice\.late_payment_action_status IN \('failed', 'manual_required'\)/i);
  assert.match(sql, /OR invoice\.refund_status = 'failed'/i);
  assert.match(sql, /'failureReason'/);
  assert.match(sql, /'attemptCount'/);
});

test("refund review RPC dibatasi service role dan pagination", () => {
  assert.match(sql, /IF p_limit IS NULL OR p_limit < 1 OR p_limit > 50/i);
  assert.match(sql, /p_offset IS NULL OR p_offset < 0/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.get_p3_refund_review_queue\(INTEGER, INTEGER\)\s+FROM PUBLIC, anon, authenticated/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.get_p3_refund_review_queue\(INTEGER, INTEGER\)\s+TO service_role/i);
});

test("refund review tidak mengubah status invoice dan tidak mengembalikan secret provider", () => {
  assert.doesNotMatch(sql, /UPDATE public\.payment_invoices/i);
  assert.doesNotMatch(sql, /provider_payload/);
  assert.doesNotMatch(sql, /transaction_id/);
  assert.doesNotMatch(sql, /refund_reference/);
});
