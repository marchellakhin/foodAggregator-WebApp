import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const migrationPath = fileURLToPath(
  new URL(
    "../supabase/migrations/023_payment_attempts_and_channel_expiry.sql",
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

test("membuat tabel percobaan pembayaran yang terhubung ke satu invoice", () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.payment_invoice_attempts/i);
  assert.match(sql, /invoice_id UUID NOT NULL[\s\S]*?REFERENCES public\.payment_invoices\(id\)/i);
  assert.match(sql, /UNIQUE \(invoice_id, attempt_number\)/i);
  assert.match(sql, /external_reference TEXT NOT NULL UNIQUE/i);
  assert.match(sql, /ALTER TABLE public\.payment_invoice_attempts ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /FROM PUBLIC, anon, authenticated/i);
});

test("migrasi mempertahankan attempt pertama dari invoice yang sudah ada", () => {
  assert.match(sql, /INSERT INTO public\.payment_invoice_attempts[\s\S]*?FROM public\.payment_invoices AS invoice/i);
  assert.match(sql, /CREATE TRIGGER trg_create_initial_payment_invoice_attempt[\s\S]*?AFTER INSERT ON public\.payment_invoices/i);
});

test("reservation attempt memakai row lock dan hanya mengizinkan attempt terminal", () => {
  const fn = getFunction("begin_umkm_promotion_payment_attempt");
  assert.match(fn, /auth\.role\(\) IS DISTINCT FROM 'service_role'/i);
  assert.match(fn, /FOR UPDATE/i);
  assert.match(fn, /invoice\.payment_status <> 'pending'/i);
  assert.match(fn, /invoice\.due_at <= pg_catalog\.clock_timestamp\(\)/i);
  assert.match(fn, /v_latest\.attempt_status NOT IN \('expired', 'failed', 'cancelled'\)/i);
  assert.match(fn, /current_attempt_status = 'creating'/i);
});

test("attempt checkout dapat diselesaikan atau ditandai perlu rekonsiliasi", () => {
  const completeFn = getFunction("complete_umkm_promotion_payment_attempt");
  const failFn = getFunction("fail_umkm_promotion_payment_attempt");
  assert.match(completeFn, /attempt_status = 'pending'/i);
  assert.match(completeFn, /payment_url = v_attempt\.payment_url/i);
  assert.match(failFn, /'failed', 'requires_reconciliation'/i);
});

test("webhook mencari provider order id pada attempt, bukan hanya invoice", () => {
  const fn = getFunction("process_midtrans_payment_notification");
  assert.match(fn, /FROM public\.payment_invoice_attempts AS attempt[\s\S]*?WHERE attempt\.external_reference = v_order_id/i);
  assert.match(fn, /attempt_status = v_next_attempt_status/i);
  assert.match(fn, /IF v_next_attempt_status = 'paid' THEN/i);
  assert.match(fn, /invoice\.payment_status = 'paid'/i);
});

test("attempt yang expire tidak meng-expire invoice application", () => {
  const fn = getFunction("process_midtrans_payment_notification");
  assert.match(fn, /ELSIF v_invoice\.external_reference = v_attempt\.external_reference[\s\S]*?AND v_invoice\.payment_status = 'pending' THEN/i);
  assert.match(fn, /current_attempt_status = v_next_attempt_status/i);
  assert.match(fn, /payment_url = CASE[\s\S]*?THEN NULL/i);
  const pendingAttemptBranch = fn.match(
    /ELSIF v_invoice\.external_reference = v_attempt\.external_reference\s+AND v_invoice\.payment_status = 'pending' THEN([\s\S]*?)(?=\n    ELSIF|\n    END IF;)/i
  )?.[1] ?? "";
  assert.ok(pendingAttemptBranch.length > 0);
  assert.doesNotMatch(pendingAttemptBranch, /payment_status\s*=\s*v_next_attempt_status/i);
});

test("deadline invoice tetap dibatasi pada tujuh hari melalui due_at", () => {
  assert.match(sql, /invoice\.due_at <= pg_catalog\.clock_timestamp\(\)/i);
  assert.match(sql, /p_invoice_id UUID,[\s\S]*?p_external_reference TEXT/i);
});
