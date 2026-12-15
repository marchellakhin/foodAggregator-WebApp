import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const migrationPath = fileURLToPath(
  new URL(
    "../supabase/migrations/014_late_promotion_payment_actions.sql",
    import.meta.url
  )
);

const sql = readFileSync(migrationPath, "utf8");

function getFunction(name) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = sql.match(
    new RegExp(
      `CREATE OR REPLACE FUNCTION public\\.${escapedName}\\([\\s\\S]*?\\$function\\$;`,
      "i"
    )
  );

  assert.ok(match, `Function ${name} must exist in migration`);
  return match[0];
}

const prepareFunction = getFunction("prepare_late_promotion_payment_action");
const claimFunction = getFunction("claim_late_promotion_payment_action");
const recoveryFunction = getFunction("claim_late_promotion_payment_recovery");
const completeFunction = getFunction("complete_late_promotion_payment_action");

test("menambahkan metadata payment type dan late payment action", () => {
  for (const column of [
    "payment_type TEXT",
    "late_payment_action TEXT",
    "late_payment_action_status TEXT",
    "late_payment_action_reference TEXT",
    "late_payment_action_requested_at TIMESTAMPTZ",
    "late_payment_action_completed_at TIMESTAMPTZ",
    "late_payment_action_failure_reason TEXT",
    "late_payment_action_first_attempted_at TIMESTAMPTZ",
    "late_payment_action_attempt_count INTEGER",
    "late_payment_action_lease_token UUID",
    "late_payment_action_lease_expires_at TIMESTAMPTZ",
  ]) {
    assert.ok(sql.includes(`ADD COLUMN IF NOT EXISTS ${column}`), `Missing ${column}`);
  }
});

test("membatasi tipe dan status late payment action", () => {
  assert.match(sql, /late_payment_action IS NULL[\s\S]*?'cancel'[\s\S]*?'refund'[\s\S]*?'manual_refund'/i);
  assert.match(sql, /late_payment_action_status IN \([\s\S]*?'not_required'[\s\S]*?'pending'[\s\S]*?'processing'[\s\S]*?'submitted'[\s\S]*?'unknown'[\s\S]*?'succeeded'[\s\S]*?'failed'[\s\S]*?'manual_required'/i);
  assert.match(sql, /late_payment_action_attempt_count >= 0/i);
  assert.match(sql, /late_payment_action_lease_token IS NULL[\s\S]*?late_payment_action_lease_expires_at IS NULL/i);
});

test("menjaga konsistensi action dan refund reference", () => {
  assert.match(sql, /late_payment_action_status = 'not_required'[\s\S]*?late_payment_action IS NULL/i);
  assert.match(sql, /late_payment_action_status <> 'not_required'[\s\S]*?late_payment_action IS NOT NULL/i);
  assert.match(sql, /late_payment_action <> 'refund'[\s\S]*?refund_reference IS NOT NULL/i);
});

test("membuat partial index untuk action yang belum selesai", () => {
  assert.match(
    sql,
    /CREATE INDEX idx_payment_invoices_late_action_pending[\s\S]*?WHERE late_payment_action_status IN \([\s\S]*?'pending'[\s\S]*?'processing'[\s\S]*?'submitted'[\s\S]*?'unknown'/i
  );
});

test("mendefinisikan RPC persiapan late payment", () => {
  assert.match(prepareFunction, /p_order_id TEXT/i);
  assert.match(prepareFunction, /p_transaction_id TEXT/i);
  assert.match(prepareFunction, /p_payment_type TEXT/i);
  assert.match(prepareFunction, /RETURNS JSONB/i);
  assert.match(prepareFunction, /FOR UPDATE/i);
  assert.match(prepareFunction, /v_invoice\.paid_at <= v_promotion_starts_at/i);
});

test("prepare membedakan Cancel dan Refund berdasarkan status serta payment type", () => {
  assert.match(prepareFunction, /provider_transaction_status = 'capture'[\s\S]*?payment_type = 'credit_card'[\s\S]*?v_action := 'cancel'/i);
  assert.match(prepareFunction, /provider_transaction_status = 'settlement'[\s\S]*?v_payment_type IN \([\s\S]*?'gopay'[\s\S]*?'dana'[\s\S]*?'ovo'[\s\S]*?'kredivo'[\s\S]*?v_action := 'refund'/i);
  assert.match(prepareFunction, /MIDTRANS_REFUND_UNSUPPORTED_FOR_PAYMENT_TYPE/i);
});

test("prepare membuat refund key deterministik dan tidak menimpa refund lama", () => {
  assert.match(prepareFunction, /'BNB-LATE-REFUND-' \|\|[\s\S]*?replace\(v_invoice\.id::TEXT, '-', ''\)/i);
  assert.match(prepareFunction, /refund_status <> 'not_requested'/i);
  assert.match(prepareFunction, /refund_reference IS NOT NULL/i);
  assert.match(prepareFunction, /refund_requested_at IS NOT NULL/i);
  assert.match(prepareFunction, /refunded_at IS NOT NULL/i);
  assert.match(prepareFunction, /refund_reference = CASE[\s\S]*?WHEN v_action = 'refund' THEN v_refund_key/i);
});

test("prepare membatalkan submission dan menyembunyikan promosi", () => {
  assert.match(prepareFunction, /UPDATE public\.umkm_submissions[\s\S]*?status = 'cancelled'/i);
  assert.match(prepareFunction, /UPDATE public\.promotions[\s\S]*?cancelled_at = COALESCE/i);
});

test("claim pertama mengunci invoice, memberi lease, dan mencatat percobaan pertama", () => {
  assert.match(claimFunction, /FROM public\.payment_invoices AS invoice[\s\S]*?FOR UPDATE/i);
  assert.match(claimFunction, /late_payment_action_status <> 'pending'/i);
  assert.match(claimFunction, /late_payment_action_status = 'processing'/i);
  assert.match(claimFunction, /late_payment_action_lease_token = v_token/i);
  assert.match(claimFunction, /late_payment_action_lease_expires_at = v_lease_expires_at/i);
  assert.match(claimFunction, /late_payment_action_first_attempted_at = COALESCE/i);
  assert.match(claimFunction, /late_payment_action_attempt_count \+ 1/i);
  assert.match(claimFunction, /INTERVAL '60 seconds'/i);
});

test("recovery hanya mengambil alih lease yang kedaluwarsa atau action tanpa lease", () => {
  assert.match(recoveryFunction, /'processing'[\s\S]*?'submitted'[\s\S]*?'unknown'/i);
  assert.match(recoveryFunction, /late_payment_action_lease_expires_at > v_now/i);
  assert.match(recoveryFunction, /late_payment_action_lease_token = v_token/i);
  assert.match(recoveryFunction, /late_payment_action_status = 'processing'/i);
  assert.match(recoveryFunction, /INTERVAL '60 seconds'/i);
  assert.match(recoveryFunction, /INTERVAL '7 days'/i);
  assert.match(recoveryFunction, /'refundRetryExpiresAt'/i);
});

test("complete memvalidasi lease token untuk hasil request dan manual review", () => {
  assert.match(completeFunction, /p_lease_token UUID DEFAULT NULL/i);
  assert.match(completeFunction, /p_lease_token IS DISTINCT FROM[\s\S]*?late_payment_action_lease_token/i);
  assert.match(completeFunction, /late_payment_action_lease_expires_at <= v_now/i);
  assert.match(completeFunction, /ELSIF v_action_status = 'manual_required'[\s\S]*?p_lease_token IS NULL[\s\S]*?p_lease_token IS DISTINCT FROM[\s\S]*?late_payment_action_lease_token/i);
  assert.match(completeFunction, /late_payment_action_lease_token = NULL/i);
  assert.match(completeFunction, /late_payment_action_lease_expires_at = NULL/i);
});

test("refund sukses hanya dicatat setelah key dan bank confirmation tervalidasi", () => {
  assert.match(completeFunction, /p_refund_reference IS NULL/i);
  assert.match(completeFunction, /p_refund_reference IS DISTINCT FROM v_invoice\.refund_reference/i);
  assert.match(completeFunction, /p_refunded_at IS NULL/i);
  assert.match(completeFunction, /refund_status = 'refunded'/i);
  assert.match(completeFunction, /refunded_at = p_refunded_at/i);
  assert.match(completeFunction, /late_payment_action_status = 'succeeded'/i);
});

test("cancel sukses memerlukan status Midtrans cancel", () => {
  assert.match(completeFunction, /payment_status <> 'cancelled'/i);
  assert.match(completeFunction, /provider_transaction_status <> 'cancel'/i);
});

test("hasil action mendukung submitted, unknown, failed, dan manual_required", () => {
  assert.match(completeFunction, /'submitted'[\s\S]*?'unknown'[\s\S]*?'succeeded'[\s\S]*?'failed'[\s\S]*?'manual_required'/i);
  assert.match(completeFunction, /late_payment_action_status = 'submitted'/i);
  assert.match(completeFunction, /late_payment_action_status = 'unknown'/i);
  assert.match(completeFunction, /late_payment_action_status = 'failed'/i);
  assert.match(completeFunction, /late_payment_action_status = 'manual_required'/i);
});

test("action succeeded tetap idempotent", () => {
  assert.match(completeFunction, /late_payment_action_status = 'succeeded'[\s\S]*?'duplicate', TRUE/i);
});

test("semua RPC dibatasi untuk service_role", () => {
  for (const [name, body] of [
    ["prepare", prepareFunction],
    ["claim", claimFunction],
    ["recovery", recoveryFunction],
    ["complete", completeFunction],
  ]) {
    assert.match(body, /auth\.role\(\) IS DISTINCT FROM 'service_role'/i, `${name} must check service_role`);
    assert.match(body, /SECURITY DEFINER/i);
    assert.match(body, /SET search_path = ''/i);
  }

  for (const name of [
    "prepare_late_promotion_payment_action",
    "claim_late_promotion_payment_action",
    "claim_late_promotion_payment_recovery",
    "complete_late_promotion_payment_action",
  ]) {
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}`, "i"));
    assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}`, "i"));
  }
});
