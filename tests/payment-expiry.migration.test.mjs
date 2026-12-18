import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const migrationPath = fileURLToPath(
  new URL(
    "../supabase/migrations/015_payment_invoice_expiry.sql",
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

const syncFunction = getFunction(
  "sync_p3_promotion_submission_payment_status"
);
const expiryFunction = getFunction("expire_due_promotion_invoices");

test("membuat trigger sinkronisasi status invoice dan submission promosi", () => {
  assert.match(
    sql,
    /CREATE TRIGGER trg_sync_p3_promotion_submission_payment_status[\s\S]*?AFTER INSERT OR UPDATE OF payment_status, paid_at, due_at[\s\S]*?ON public\.payment_invoices/i
  );
  assert.match(syncFunction, /NEW\.payment_status = 'expired'/i);
  assert.match(syncFunction, /status = 'expired'/i);
  assert.match(syncFunction, /NEW\.payment_status = 'paid'/i);
});

test("pembayaran terverifikasi sebelum deadline dapat memulihkan submission expired", () => {
  assert.match(syncFunction, /NEW\.paid_at <= NEW\.due_at/i);
  assert.match(
    syncFunction,
    /status = 'pending_payment'[\s\S]*?submission\.status = 'expired'/i
  );
});

test("pembayaran setelah deadline tidak mengaktifkan kembali submission", () => {
  assert.match(syncFunction, /NEW\.paid_at > NEW\.due_at/i);
  assert.match(
    syncFunction,
    /submission\.status = 'pending_payment'/i
  );
});

test("RPC expiry hanya menerima invoice ID yang ditargetkan worker", () => {
  assert.match(expiryFunction, /p_invoice_ids UUID\[\]/i);
  assert.match(expiryFunction, /invoice\.id = ANY\(p_invoice_ids\)/i);
  assert.match(expiryFunction, /invoice\.payment_status = 'pending'/i);
  assert.match(expiryFunction, /invoice\.due_at <= v_now/i);
  assert.match(expiryFunction, /submission\.submission_type = 'promotion'/i);
  assert.match(expiryFunction, /submission\.status = 'pending_payment'/i);
  assert.match(expiryFunction, /FOR UPDATE OF invoice SKIP LOCKED/i);
});

test("RPC expiry membatasi ukuran batch dan memakai service role", () => {
  assert.match(expiryFunction, /cardinality\(p_invoice_ids\) > 200/i);
  assert.match(expiryFunction, /auth\.role\(\) IS DISTINCT FROM 'service_role'/i);
  assert.match(expiryFunction, /SECURITY DEFINER/i);
  assert.match(expiryFunction, /SET search_path = ''/i);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.expire_due_promotion_invoices\(UUID\[\]\)[\s\S]*?FROM PUBLIC, anon, authenticated/i
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.expire_due_promotion_invoices\(UUID\[\]\)[\s\S]*?TO service_role/i
  );
});


test("migration menambah timestamp pemeriksaan status provider", () => {
  assert.match(
    sql,
    /ADD COLUMN IF NOT EXISTS provider_last_checked_at TIMESTAMPTZ/i
  );
  assert.match(
    sql,
    /COMMENT ON COLUMN public\.payment_invoices\.provider_last_checked_at/i
  );
  assert.match(
    sql,
    /CREATE INDEX IF NOT EXISTS idx_payment_invoices_provider_reconciliation[\s\S]*?provider_last_checked_at ASC NULLS FIRST/i
  );
});
