import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const migrationPath = fileURLToPath(
  new URL("../supabase/migrations/021_admin_refund_retry.sql", import.meta.url)
);
const sql = readFileSync(migrationPath, "utf8");
const functionMatch = sql.match(
  /CREATE OR REPLACE FUNCTION public\.claim_admin_late_promotion_refund_retry\([\s\S]*?\$function\$;/i
);
assert.ok(functionMatch, "Admin refund retry claim RPC must exist");
const claimFunction = functionMatch[0];

test("mencatat Admin terakhir yang meminta retry refund", () => {
  assert.match(sql, /late_payment_action_last_admin_retry_by UUID\s+REFERENCES auth\.users\(id\)/i);
  assert.match(sql, /late_payment_action_last_admin_retry_at TIMESTAMPTZ/i);
  assert.match(claimFunction, /user_role\.role = 'admin'/i);
  assert.match(claimFunction, /late_payment_action_last_admin_retry_by = p_admin_user_id/i);
  assert.match(claimFunction, /late_payment_action_last_admin_retry_at = v_now/i);
});

test("RPC hanya mengizinkan refund Midtrans gagal dengan refund key yang tetap", () => {
  assert.match(claimFunction, /v_invoice\.provider <> 'midtrans'/i);
  assert.match(claimFunction, /v_invoice\.late_payment_action <> 'refund'/i);
  assert.match(claimFunction, /v_invoice\.late_payment_action_status <> 'failed'/i);
  assert.match(claimFunction, /v_invoice\.refund_status <> 'failed'/i);
  assert.match(claimFunction, /late_payment_action_reference IS DISTINCT FROM\s+v_invoice\.refund_reference/i);
});

test("RPC menggunakan row lock dan lease untuk mencegah retry bersamaan", () => {
  assert.match(claimFunction, /FOR UPDATE/i);
  assert.match(claimFunction, /gen_random_uuid\(\)/i);
  assert.match(claimFunction, /INTERVAL '60 seconds'/i);
  assert.match(claimFunction, /late_payment_action_attempt_count =\s+late_payment_action_attempt_count \+ 1/i);
});

test("RPC hanya dapat dipanggil service role", () => {
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.claim_admin_late_promotion_refund_retry\(UUID, UUID\)\s+FROM PUBLIC, anon, authenticated/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.claim_admin_late_promotion_refund_retry\(UUID, UUID\)\s+TO service_role/i);
});
