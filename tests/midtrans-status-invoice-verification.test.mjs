import test from "node:test";
import assert from "node:assert/strict";

import {
  verifyMidtransStatusForInvoice,
} from "../lib/server/payment/midtrans-webhook.service.js";

const ENV = {
  MIDTRANS_MERCHANT_ID: "G123456789",
};

const INVOICE = {
  external_reference: "BNB-PROMO-ORDER-001",
  transaction_id: "midtrans-transaction-001",
  amount: "125000.00",
  currency: "IDR",
};

function providerResponse(overrides = {}) {
  return {
    status_code: "200",
    order_id: INVOICE.external_reference,
    transaction_id: INVOICE.transaction_id,
    merchant_id: "G123456789",
    gross_amount: "125000.00",
    currency: "IDR",
    payment_type: "gopay",
    transaction_status: "settlement",
    fraud_status: "accept",
    transaction_time: "2026-12-15 16:00:00",
    settlement_time: "2026-12-15 16:01:00",
    refunds: null,
    ...overrides,
  };
}

test("memverifikasi Get Status API terhadap identitas dan nominal invoice", () => {
  const result = verifyMidtransStatusForInvoice(
    providerResponse(),
    INVOICE,
    { env: ENV }
  );

  assert.equal(result.orderId, INVOICE.external_reference);
  assert.equal(result.transactionId, INVOICE.transaction_id);
  assert.equal(result.amount, 125000);
  assert.equal(result.currency, "IDR");
  assert.equal(result.paymentType, "gopay");
  assert.equal(result.transactionStatus, "settlement");
  assert.equal(result.paidAt, "2026-12-15T09:01:00.000Z");
});

test("mendukung amount numeric dari Supabase tanpa kehilangan presisi IDR", () => {
  const result = verifyMidtransStatusForInvoice(
    providerResponse(),
    { ...INVOICE, amount: 125000 },
    { env: ENV }
  );

  assert.equal(result.amount, 125000);
});

test("menolak Get Status API dengan order ID berbeda", () => {
  assert.throws(
    () => verifyMidtransStatusForInvoice(
      providerResponse({ order_id: "OTHER-ORDER" }),
      INVOICE,
      { env: ENV }
    ),
    { code: "MIDTRANS_TRANSACTION_IDENTITY_MISMATCH" }
  );
});

test("menolak Get Status API dengan transaction ID berbeda", () => {
  assert.throws(
    () => verifyMidtransStatusForInvoice(
      providerResponse({ transaction_id: "other-transaction" }),
      INVOICE,
      { env: ENV }
    ),
    { code: "MIDTRANS_TRANSACTION_IDENTITY_MISMATCH" }
  );
});

test("menolak merchant yang tidak sesuai environment", () => {
  assert.throws(
    () => verifyMidtransStatusForInvoice(
      providerResponse({ merchant_id: "G000000000" }),
      INVOICE,
      { env: ENV }
    ),
    { code: "MIDTRANS_MERCHANT_MISMATCH" }
  );
});

test("menolak nominal provider yang berbeda dari invoice", () => {
  assert.throws(
    () => verifyMidtransStatusForInvoice(
      providerResponse({ gross_amount: "125001.00" }),
      INVOICE,
      { env: ENV }
    ),
    { code: "MIDTRANS_AMOUNT_MISMATCH" }
  );
});

test("menolak currency invoice dan provider yang berbeda", () => {
  assert.throws(
    () => verifyMidtransStatusForInvoice(
      providerResponse(),
      { ...INVOICE, currency: "USD" },
      { env: ENV }
    ),
    { code: "MIDTRANS_CURRENCY_MISMATCH" }
  );
});

test("menolak nominal invoice yang bukan bilangan bulat IDR positif", () => {
  for (const amount of ["0.00", "125000.50", "abc", null]) {
    assert.throws(
      () => verifyMidtransStatusForInvoice(
        providerResponse(),
        { ...INVOICE, amount },
        { env: ENV }
      ),
      { code: "INVALID_RECOVERY_INVOICE_AMOUNT" }
    );
  }
});

test("menolak verifier saat merchant ID belum dikonfigurasi", () => {
  assert.throws(
    () => verifyMidtransStatusForInvoice(
      providerResponse(),
      INVOICE,
      { env: { MIDTRANS_MERCHANT_ID: "" } }
    ),
    { code: "MIDTRANS_WEBHOOK_CONFIG_ERROR" }
  );
});


test("menggunakan transaction ID dari Status API jika invoice belum menyimpannya", () => {
  const result = verifyMidtransStatusForInvoice(
    providerResponse(),
    { ...INVOICE, transaction_id: null },
    { env: ENV }
  );

  assert.equal(result.orderId, INVOICE.external_reference);
  assert.equal(result.transactionId, INVOICE.transaction_id);
});
