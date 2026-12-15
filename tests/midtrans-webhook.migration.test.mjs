import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migrationUrl = new URL(
  "../supabase/migrations/013_midtrans_webhook.sql",
  import.meta.url
);

const sql = await readFile(migrationUrl, "utf8");

test("menambahkan metadata transaksi Midtrans", () => {
  for (const column of [
    "transaction_id",
    "provider_transaction_status",
    "provider_fraud_status",
    "provider_event_at",
  ]) {
    assert.match(
      sql,
      new RegExp(`ADD COLUMN IF NOT EXISTS ${column}\\b`)
    );
  }
});

test("membatasi transaction ID agar unik per provider", () => {
  assert.match(
    sql,
    /CREATE UNIQUE INDEX IF NOT EXISTS\s+uq_payment_invoices_provider_transaction_id[\s\S]*?ON public\.payment_invoices\s*\(provider,\s*transaction_id\)\s*WHERE transaction_id IS NOT NULL/i
  );
});

test("mendefinisikan RPC dengan parameter transaksi yang lengkap", () => {
  assert.match(
    sql,
    /CREATE OR REPLACE FUNCTION public\.process_midtrans_payment_notification\s*\(/i
  );

  for (const parameter of [
    "p_order_id TEXT",
    "p_transaction_id TEXT",
    "p_transaction_status TEXT",
    "p_fraud_status TEXT",
    "p_gross_amount NUMERIC",
    "p_currency TEXT",
    "p_paid_at TIMESTAMPTZ DEFAULT NULL",
    "p_provider_event_at TIMESTAMPTZ DEFAULT NULL",
  ]) {
    assert.ok(
      sql.includes(parameter),
      `Parameter RPC tidak ditemukan: ${parameter}`
    );
  }
});

test("menggunakan SECURITY DEFINER dengan search_path kosong", () => {
  assert.match(
    sql,
    /SECURITY DEFINER\s+SET search_path = ''/i
  );
});

test("membatasi pemanggilan RPC ke service role", () => {
  assert.match(
    sql,
    /auth\.role\(\)\s+IS DISTINCT FROM 'service_role'/i
  );

  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.process_midtrans_payment_notification\([\s\S]*?\)\s+FROM PUBLIC, anon, authenticated/i
  );

  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.process_midtrans_payment_notification\([\s\S]*?\)\s+TO service_role/i
  );
});

test("memvalidasi field wajib dan nominal transaksi", () => {
  assert.match(sql, /v_order_id IS NULL/);
  assert.match(sql, /v_transaction_id IS NULL/);
  assert.match(sql, /p_gross_amount IS NULL/);
  assert.match(sql, /p_gross_amount <= 0/);
  assert.match(sql, /v_currency = ''/);
});

test("mengunci invoice berdasarkan order ID dan provider Midtrans", () => {
  assert.match(
    sql,
    /FROM public\.payment_invoices AS invoice\s+WHERE invoice\.external_reference = v_order_id\s+AND invoice\.provider = 'midtrans'\s+FOR UPDATE/i
  );
});

test("mencocokkan nominal, currency, dan transaction ID invoice", () => {
  assert.match(
    sql,
    /v_invoice\.amount <> p_gross_amount/
  );

  assert.match(
    sql,
    /v_invoice\.currency <> v_currency/
  );

  assert.match(
    sql,
    /v_invoice\.transaction_id <> v_transaction_id/
  );
});

test("memetakan capture dan settlement berdasarkan fraud status", () => {
  assert.match(
    sql,
    /v_transaction_status IN \('capture', 'settlement'\)\s+AND v_fraud_status = 'deny'\s+THEN 'failed'/i
  );

  assert.match(
    sql,
    /v_transaction_status IN \('capture', 'settlement'\)\s+AND v_fraud_status = 'challenge'\s+THEN 'pending'/i
  );

  assert.match(
    sql,
    /v_transaction_status IN \('capture', 'settlement'\)\s+THEN 'paid'/i
  );
});

test("menerapkan idempotensi untuk status dan fraud status yang sama", () => {
  assert.match(
    sql,
    /v_current_transaction_status = v_transaction_status[\s\S]*?v_current_fraud_status = v_fraud_status[\s\S]*?v_duplicate := TRUE/i
  );

  assert.match(
    sql,
    /IF v_duplicate THEN\s+RETURN jsonb_build_object/i
  );
});

test("melindungi transisi capture, settlement, dan reversal", () => {
  assert.match(
    sql,
    /WHEN 'capture' THEN\s+IF v_transaction_status NOT IN \(\s*'settlement',\s*'cancel'/i
  );

  assert.match(
    sql,
    /WHEN 'settlement' THEN[\s\S]*?IF v_transaction_status <> 'deny' THEN\s+v_stale := TRUE/i
  );
});

test("mencegah penurunan status paid yang tidak diizinkan", () => {
  assert.match(
    sql,
    /IF v_invoice\.payment_status = 'paid'[\s\S]*?v_next_payment_status <> 'paid'[\s\S]*?v_stale := TRUE/i
  );
});

test("menyimpan metadata provider dan status invoice secara atomik", () => {
  assert.match(
    sql,
    /UPDATE public\.payment_invoices AS invoice\s+SET[\s\S]*?transaction_id = COALESCE/i
  );

  assert.match(sql, /provider_transaction_status = v_transaction_status/);
  assert.match(sql, /provider_fraud_status = COALESCE/);
  assert.match(sql, /provider_event_at = COALESCE/);
  assert.match(sql, /payment_status = v_next_payment_status/);
  assert.match(sql, /RETURNING invoice\.\* INTO v_invoice/);
});
