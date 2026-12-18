import test from "node:test";
import assert from "node:assert/strict";

import {
  processMidtransWebhookNotification,
  syncPendingMidtransInvoicePaymentStatus,
  MidtransWebhookServiceError,
} from "../lib/server/payment/midtrans-webhook.service.js";
import { MidtransStatusClientError } from "../lib/server/payment/midtrans-status-client.js";
import { MidtransSignatureError } from "../lib/server/payment/midtrans-signature.js";

const ORDER_ID = "BNB-PROMO-11111111-1111-4111-8111-111111111111";
const TRANSACTION_ID = "57d5293c-e65f-4a29-95e4-5959c3fa335b";
const INVOICE_ID = "33333333-3333-4333-8333-333333333333";
const SUBMISSION_ID = "11111111-1111-4111-8111-111111111111";
const REFUND_KEY = "BNB-LATE-REFUND-33333333333343338333111111111111";

const ENV = {
  MIDTRANS_ENVIRONMENT: "sandbox",
  MIDTRANS_SERVER_KEY: "server-key-test",
  MIDTRANS_MERCHANT_ID: "G123456789",
  MIDTRANS_SIGNATURE_SECRET_KEY: "signature-secret-test",
};

function createNotification(overrides = {}) {
  return {
    order_id: ORDER_ID,
    transaction_id: TRANSACTION_ID,
    merchant_id: "G123456789",
    status_code: "200",
    gross_amount: "125000.00",
    currency: "IDR",
    transaction_status: "settlement",
    fraud_status: "accept",
    transaction_time: "2026-12-15 16:00:00",
    settlement_time: "2026-12-15 16:01:00",
    signature_key: "mock-signature",
    ...overrides,
  };
}

function createProviderResponse(overrides = {}) {
  return {
    status_code: "200",
    order_id: ORDER_ID,
    transaction_id: TRANSACTION_ID,
    merchant_id: "G123456789",
    gross_amount: "125000.00",
    currency: "IDR",
    payment_type: "credit_card",
    transaction_status: "settlement",
    fraud_status: "accept",
    transaction_time: "2026-12-15 16:00:00",
    settlement_time: "2026-12-15 16:01:00",
    ...overrides,
  };
}

function createRpcResult(overrides = {}) {
  return {
    processed: true,
    duplicate: false,
    stale: false,
    invoiceId: INVOICE_ID,
    submissionId: SUBMISSION_ID,
    paymentStatus: "paid",
    providerTransactionStatus: "settlement",
    ...overrides,
  };
}

function createHarness({
  notification = createNotification(),
  providerResponse = createProviderResponse(),
  rpcResult = createRpcResult(),
  rpcError = null,
  rpcThrow = null,
  completionResult = {
    updated: true,
    duplicate: false,
    action: "cancel",
    actionStatus: "succeeded",
  },
  completionError = null,
  lateActionRecord = null,
  lookupError = null,
  signatureValid = true,
  signatureThrow = null,
  statusThrow = null,
  serviceClientThrow = null,
  latePaymentActionThrow = null,
  latePaymentActionResult = {
    action: "none",
    actionStatus: "not_required",
  },
  env = ENV,
} = {}) {
  const calls = {
    signature: [],
    status: [],
    serviceClient: 0,
    rpc: [],
    lookup: [],
    latePaymentAction: [],
  };

  const serviceClient = {
    async rpc(name, args) {
      calls.rpc.push({ name, args });
      if (name === "complete_late_promotion_payment_action") {
        if (completionError) return { data: null, error: completionError };
        return { data: completionResult, error: null };
      }
      if (rpcThrow) throw rpcThrow;
      return { data: rpcResult, error: rpcError };
    },
    from(table) {
      const filters = {};
      let selectedColumns = null;
      const query = {
        select(columns) {
          selectedColumns = columns;
          return query;
        },
        eq(column, value) {
          filters[column] = value;
          return query;
        },
        async maybeSingle() {
          calls.lookup.push({
            table,
            columns: selectedColumns,
            filters: { ...filters },
          });
          return { data: lateActionRecord, error: lookupError };
        },
      };
      return query;
    },
  };

  const dependencies = {
    env,
    verifySignatureImpl(input, options) {
      calls.signature.push({ input, options });
      if (signatureThrow) throw signatureThrow;
      return signatureValid;
    },
    async getTransactionStatusImpl(identifier, options) {
      calls.status.push({ identifier, options });
      if (statusThrow) throw statusThrow;
      return providerResponse;
    },
    createServiceClientImpl() {
      calls.serviceClient += 1;
      if (serviceClientThrow) throw serviceClientThrow;
      return serviceClient;
    },
    async processLatePaymentActionImpl(input, options) {
      calls.latePaymentAction.push({ input, options });
      if (latePaymentActionThrow) throw latePaymentActionThrow;
      return latePaymentActionResult;
    },
  };

  return { calls, dependencies, notification, serviceClient };
}

async function assertWebhookError(operation, code, status) {
  await assert.rejects(operation, (error) => {
    assert.ok(error instanceof MidtransWebhookServiceError);
    assert.equal(error.code, code);
    if (status !== undefined) assert.equal(error.status, status);
    return true;
  });
}

const LATE_REFUND_RECORD = {
  late_payment_action: "refund",
  late_payment_action_status: "submitted",
  late_payment_action_reference: REFUND_KEY,
  refund_reference: REFUND_KEY,
};

const LATE_CANCEL_RECORD = {
  late_payment_action: "cancel",
  late_payment_action_status: "processing",
  late_payment_action_reference: "BNB-LATE-CANCEL-33333333333343338333111111111111",
  refund_reference: null,
};

test("memverifikasi signature, mengambil status terbaru, dan memproses invoice", async () => {
  const harness = createHarness();
  const result = await processMidtransWebhookNotification(
    harness.notification,
    harness.dependencies
  );

  assert.equal(result.paymentStatus, "paid");
  assert.equal(result.providerPaymentType, "credit_card");
  assert.equal(result.latePaymentAction.action, "none");
  assert.equal(harness.calls.signature.length, 1);
  assert.equal(harness.calls.status.length, 1);
  assert.equal(harness.calls.serviceClient, 1);
  assert.equal(harness.calls.rpc.length, 1);
  assert.equal(harness.calls.rpc[0].name, "process_midtrans_payment_notification");
  assert.equal(harness.calls.latePaymentAction.length, 1);
});

test("menggunakan transaction ID dari notifikasi untuk Get Status API", async () => {
  const harness = createHarness();
  await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.status[0].identifier, TRANSACTION_ID);
  assert.deepEqual(harness.calls.status[0].options, { env: ENV });
});

test("status Get Status API menjadi acuan, bukan status dari notifikasi", async () => {
  const harness = createHarness({
    notification: createNotification({ transaction_status: "pending" }),
    providerResponse: createProviderResponse({ transaction_status: "settlement" }),
  });
  await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.rpc[0].args.p_transaction_status, "settlement");
});

test("mengirim nominal asli provider ke RPC tanpa konversi", async () => {
  const harness = createHarness();
  await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.rpc[0].args.p_gross_amount, "125000.00");
  assert.equal(harness.calls.rpc[0].args.p_currency, "IDR");
});

test("mengonversi waktu Midtrans GMT+7 menjadi ISO UTC", async () => {
  const harness = createHarness();
  await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.rpc[0].args.p_paid_at, "2026-12-15T09:01:00.000Z");
  assert.equal(harness.calls.rpc[0].args.p_provider_event_at, "2026-12-15T09:01:00.000Z");
});

test("mengambil payment type dari Get Status API sebagai metadata terverifikasi", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({ payment_type: "GoPay" }),
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(result.providerPaymentType, "gopay");
});

test("menggunakan transaction_time untuk paidAt pada status capture", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({
      transaction_status: "capture",
      transaction_time: "2026-12-15 16:00:00",
      settlement_time: undefined,
    }),
    rpcResult: createRpcResult({ providerTransactionStatus: "capture" }),
  });
  await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.rpc[0].args.p_paid_at, "2026-12-15T09:00:00.000Z");
  assert.equal(harness.calls.rpc[0].args.p_provider_event_at, "2026-12-15T09:00:00.000Z");
});

test("tidak menetapkan paidAt untuk capture dengan fraud challenge", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({
      transaction_status: "capture",
      fraud_status: "challenge",
      settlement_time: undefined,
    }),
    rpcResult: createRpcResult({
      paymentStatus: "pending",
      providerTransactionStatus: "capture",
    }),
  });
  await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.rpc[0].args.p_paid_at, null);
  assert.equal(harness.calls.latePaymentAction.length, 0);
});

test("menggunakan transaction_time sebagai fallback settlement_time", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({ settlement_time: undefined }),
  });
  await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.rpc[0].args.p_paid_at, "2026-12-15T09:00:00.000Z");
});

test("menolak Status API tanpa payment_type", async () => {
  const providerResponse = createProviderResponse();
  delete providerResponse.payment_type;
  const harness = createHarness({ providerResponse });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "INVALID_MIDTRANS_STATUS_RESPONSE",
    503
  );
  assert.equal(harness.calls.serviceClient, 0);
});

test("menolak payload non-object sebelum memanggil dependency", async () => {
  const harness = createHarness();
  for (const payload of [null, undefined, [], "invalid"]) {
    await assertWebhookError(
      processMidtransWebhookNotification(payload, harness.dependencies),
      "INVALID_NOTIFICATION_PAYLOAD",
      400
    );
  }
  assert.equal(harness.calls.signature.length, 0);
  assert.equal(harness.calls.status.length, 0);
  assert.equal(harness.calls.serviceClient, 0);
});

test("menolak payload tanpa order ID", async () => {
  const harness = createHarness({ notification: createNotification({ order_id: "" }) });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "INVALID_NOTIFICATION_PAYLOAD",
    400
  );
  assert.equal(harness.calls.signature.length, 0);
});

test("menolak nominal notifikasi yang tidak valid", async () => {
  for (const grossAmount of [125000, "", "abc", "125000.001", "0.00", "-125000.00"]) {
    const harness = createHarness({
      notification: createNotification({ gross_amount: grossAmount }),
    });
    await assertWebhookError(
      processMidtransWebhookNotification(harness.notification, harness.dependencies),
      "INVALID_NOTIFICATION_AMOUNT",
      400
    );
    assert.equal(harness.calls.signature.length, 0);
  }
});

test("menolak notification status yang tidak dikenal", async () => {
  const harness = createHarness({
    notification: createNotification({ transaction_status: "unknown" }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "UNSUPPORTED_TRANSACTION_STATUS",
    503
  );
  assert.equal(harness.calls.status.length, 0);
});

test("menolak signature yang tidak valid sebelum menghubungi Midtrans", async () => {
  const harness = createHarness({ signatureValid: false });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "INVALID_MIDTRANS_SIGNATURE",
    401
  );
  assert.equal(harness.calls.signature.length, 1);
  assert.equal(harness.calls.status.length, 0);
  assert.equal(harness.calls.serviceClient, 0);
  assert.equal(harness.calls.rpc.length, 0);
});

test("memetakan kesalahan konfigurasi signature", async () => {
  const harness = createHarness({
    signatureThrow: new MidtransSignatureError("Signature secret missing", {
      code: "MIDTRANS_SIGNATURE_CONFIG_ERROR",
      status: 500,
    }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "MIDTRANS_SIGNATURE_CONFIG_ERROR",
    500
  );
  assert.equal(harness.calls.status.length, 0);
});

test("menolak Merchant ID notifikasi yang tidak sesuai environment", async () => {
  const harness = createHarness({
    notification: createNotification({ merchant_id: "G000000000" }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "MIDTRANS_MERCHANT_MISMATCH",
    401
  );
  assert.equal(harness.calls.status.length, 0);
});

test("menolak jika Merchant ID belum dikonfigurasi", async () => {
  const harness = createHarness({ env: { ...ENV, MIDTRANS_MERCHANT_ID: "" } });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "MIDTRANS_WEBHOOK_CONFIG_ERROR",
    500
  );
  assert.equal(harness.calls.status.length, 0);
});

test("memetakan kegagalan Get Status API Midtrans", async () => {
  const harness = createHarness({
    statusThrow: new MidtransStatusClientError("Status request failed", {
      code: "MIDTRANS_STATUS_NETWORK_ERROR",
      status: 503,
      retryable: true,
      outcomeUnknown: true,
    }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "MIDTRANS_STATUS_NETWORK_ERROR",
    503
  );
  assert.equal(harness.calls.serviceClient, 0);
  assert.equal(harness.calls.rpc.length, 0);
});

test("memetakan error Status API yang tidak dikenal sebagai retryable", async () => {
  const harness = createHarness({ statusThrow: new Error("Connection lost") });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "MIDTRANS_STATUS_LOOKUP_FAILED",
    503
  );
  assert.equal(harness.calls.serviceClient, 0);
});

test("menolak response Status API dengan status code tidak berhasil", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({ status_code: "404" }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "MIDTRANS_STATUS_NOT_CONFIRMED",
    503
  );
  assert.equal(harness.calls.serviceClient, 0);
});

test("menolak order ID yang berbeda pada Status API", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({ order_id: "BNB-PROMO-DIFFERENT" }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "MIDTRANS_TRANSACTION_IDENTITY_MISMATCH",
    401
  );
  assert.equal(harness.calls.serviceClient, 0);
});

test("menolak transaction ID yang berbeda pada Status API", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({ transaction_id: "different-transaction-id" }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "MIDTRANS_TRANSACTION_IDENTITY_MISMATCH",
    401
  );
  assert.equal(harness.calls.serviceClient, 0);
});

test("menolak Merchant ID Status API yang tidak cocok", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({ merchant_id: "G000000000" }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "MIDTRANS_MERCHANT_MISMATCH",
    401
  );
  assert.equal(harness.calls.serviceClient, 0);
});

test("menolak nominal Status API yang berbeda dari notifikasi", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({ gross_amount: "175000.00" }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "MIDTRANS_AMOUNT_MISMATCH",
    400
  );
  assert.equal(harness.calls.serviceClient, 0);
});

test("menolak currency Status API yang berbeda dari notifikasi", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({ currency: "USD" }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "MIDTRANS_CURRENCY_MISMATCH",
    400
  );
  assert.equal(harness.calls.serviceClient, 0);
});

test("menolak currency selain IDR", async () => {
  const harness = createHarness({
    notification: createNotification({ currency: "USD" }),
    providerResponse: createProviderResponse({ currency: "USD" }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "UNSUPPORTED_CURRENCY",
    400
  );
  assert.equal(harness.calls.serviceClient, 0);
});

test("tetap memproses notifikasi tanpa currency jika Status API mengonfirmasi IDR", async () => {
  const notification = createNotification();
  delete notification.currency;
  const harness = createHarness({ notification });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(result.paymentStatus, "paid");
  assert.equal(harness.calls.rpc[0].args.p_currency, "IDR");
});

test("menolak fraud status yang tidak dikenal", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({ fraud_status: "unknown" }),
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "UNSUPPORTED_FRAUD_STATUS",
    503
  );
  assert.equal(harness.calls.serviceClient, 0);
});

test("meneruskan fraud challenge tanpa menganggap pembayaran paid", async () => {
  const harness = createHarness({
    providerResponse: createProviderResponse({
      transaction_status: "capture",
      fraud_status: "challenge",
      settlement_time: undefined,
    }),
    rpcResult: createRpcResult({
      paymentStatus: "pending",
      providerTransactionStatus: "capture",
    }),
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.rpc[0].args.p_fraud_status, "challenge");
  assert.equal(harness.calls.rpc[0].args.p_paid_at, null);
  assert.equal(result.paymentStatus, "pending");
  assert.equal(harness.calls.latePaymentAction.length, 0);
});

test("meneruskan fraud status yang tidak tersedia sebagai null", async () => {
  const providerResponse = createProviderResponse();
  delete providerResponse.fraud_status;
  const harness = createHarness({ providerResponse });
  await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.rpc[0].args.p_fraud_status, null);
});

test("membuat Service Client hanya setelah semua verifikasi berhasil", async () => {
  const harness = createHarness({ signatureValid: false });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "INVALID_MIDTRANS_SIGNATURE",
    401
  );
  assert.equal(harness.calls.serviceClient, 0);
});

test("memetakan kegagalan pembuatan Service Client sebagai retryable", async () => {
  const harness = createHarness({ serviceClientThrow: new Error("Service key unavailable") });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "DATABASE_CLIENT_UNAVAILABLE",
    503
  );
  assert.equal(harness.calls.rpc.length, 0);
});

test("memanggil RPC dengan seluruh field transaksi yang sudah diverifikasi", async () => {
  const harness = createHarness();
  await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.deepEqual(harness.calls.rpc[0], {
    name: "process_midtrans_payment_notification",
    args: {
      p_order_id: ORDER_ID,
      p_transaction_id: TRANSACTION_ID,
      p_transaction_status: "settlement",
      p_fraud_status: "accept",
      p_gross_amount: "125000.00",
      p_currency: "IDR",
      p_paid_at: "2026-12-15T09:01:00.000Z",
      p_provider_event_at: "2026-12-15T09:01:00.000Z",
    },
  });
});

test("memetakan RPC duplicate sebagai hasil sukses yang idempotent", async () => {
  const harness = createHarness({
    rpcResult: createRpcResult({ processed: false, duplicate: true, stale: false }),
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(result.processed, false);
  assert.equal(result.duplicate, true);
  assert.equal(result.stale, false);
});

test("memetakan RPC stale tanpa mengubah hasil status invoice", async () => {
  const harness = createHarness({
    rpcResult: createRpcResult({
      processed: false,
      duplicate: false,
      stale: true,
      paymentStatus: "paid",
    }),
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(result.stale, true);
  assert.equal(result.paymentStatus, "paid");
});

test("memetakan database RPC error sebagai retryable", async () => {
  const harness = createHarness({
    rpcError: { code: "XX000", message: "Database unavailable" },
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "PAYMENT_NOTIFICATION_DATABASE_ERROR",
    503
  );
});

test("memetakan database RPC throw sebagai retryable", async () => {
  const harness = createHarness({ rpcThrow: new Error("Connection interrupted") });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "PAYMENT_NOTIFICATION_PROCESSING_FAILED",
    503
  );
});

test("menolak hasil RPC yang tidak lengkap", async () => {
  const harness = createHarness({ rpcResult: { processed: true } });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "INVALID_PAYMENT_PROCESSING_RESULT",
    503
  );
});

test("mengirim snapshot Get Status API terverifikasi ke late-payment service", async () => {
  const harness = createHarness();
  await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  const input = harness.calls.latePaymentAction[0].input;
  assert.equal(input.orderId, ORDER_ID);
  assert.equal(input.transactionId, TRANSACTION_ID);
  assert.equal(input.paymentType, "credit_card");
  assert.deepEqual(input.verifiedStatus, {
    orderId: ORDER_ID,
    transactionId: TRANSACTION_ID,
    transactionStatus: "settlement",
    fraudStatus: "accept",
    paymentType: "credit_card",
    grossAmount: "125000.00",
    amount: 125000,
    currency: "IDR",
    paidAt: "2026-12-15T09:01:00.000Z",
    providerEventAt: "2026-12-15T09:01:00.000Z",
    refunds: null,
  });
  assert.equal(harness.calls.latePaymentAction[0].options.serviceClient, harness.serviceClient);
});

test("memetakan error late-payment service sebagai retryable webhook error", async () => {
  const error = new Error("claim failed");
  error.code = "LATE_PAYMENT_DATABASE_ERROR";
  error.retryable = true;
  error.status = 503;
  const harness = createHarness({ latePaymentActionThrow: error });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "LATE_PAYMENT_ACTION_PROCESSING_FAILED",
    503
  );
});

test("refund notification tidak dikirim ke RPC pembayaran migration 013", async () => {
  const harness = createHarness({
    notification: createNotification({ transaction_status: "refund" }),
    providerResponse: createProviderResponse({ transaction_status: "refund" }),
    lateActionRecord: LATE_REFUND_RECORD,
    latePaymentActionResult: {
      action: "refund",
      actionStatus: "succeeded",
      refundConfirmed: true,
    },
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.rpc.length, 0);
  assert.equal(harness.calls.latePaymentAction.length, 1);
  assert.equal(harness.calls.latePaymentAction[0].input.verifiedStatus.transactionStatus, "refund");
  assert.equal(result.eventType, "refund");
  assert.equal(result.refundConfirmed, true);
});

test("refund yang belum dikonfirmasi bank mengembalikan status menunggu", async () => {
  const harness = createHarness({
    notification: createNotification({ transaction_status: "refund" }),
    providerResponse: createProviderResponse({ transaction_status: "refund" }),
    lateActionRecord: LATE_REFUND_RECORD,
    latePaymentActionResult: {
      action: "refund",
      actionStatus: "submitted",
      awaitingBankConfirmation: true,
      reconciliationRequired: true,
    },
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(result.refundConfirmed, false);
  assert.equal(result.awaitingBankConfirmation, true);
  assert.equal(result.requiresManualReview, false);
});

test("partial_refund late action ditandai memerlukan manual review", async () => {
  const harness = createHarness({
    notification: createNotification({ transaction_status: "partial_refund" }),
    providerResponse: createProviderResponse({ transaction_status: "partial_refund" }),
    lateActionRecord: LATE_REFUND_RECORD,
    latePaymentActionResult: {
      action: "refund",
      actionStatus: "manual_required",
      failureReason: "MIDTRANS_PARTIAL_REFUND_REQUIRES_MANUAL_REVIEW",
    },
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(result.refundConfirmed, false);
  assert.equal(result.requiresManualReview, true);
  assert.equal(harness.calls.rpc.length, 0);
});

test("refund untuk invoice yang bukan late refund diabaikan", async () => {
  const harness = createHarness({
    notification: createNotification({ transaction_status: "refund" }),
    providerResponse: createProviderResponse({ transaction_status: "refund" }),
    lateActionRecord: {
      late_payment_action: null,
      late_payment_action_status: "not_required",
      refund_reference: null,
    },
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(result.ignored, true);
  assert.equal(harness.calls.latePaymentAction.length, 0);
  assert.equal(harness.calls.rpc.length, 0);
});

test("refund lookup database error dipetakan sebagai retryable", async () => {
  const harness = createHarness({
    notification: createNotification({ transaction_status: "refund" }),
    providerResponse: createProviderResponse({ transaction_status: "refund" }),
    lateActionRecord: null,
    lookupError: { message: "database offline" },
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "LATE_PAYMENT_ACTION_LOOKUP_FAILED",
    503
  );
});

test("refund action yang tidak bisa diproses meminta retry webhook", async () => {
  const error = new Error("recovery lease active");
  error.code = "LATE_PAYMENT_RECOVERY_LEASE_BUSY";
  error.retryable = true;
  error.status = 503;
  const harness = createHarness({
    notification: createNotification({ transaction_status: "refund" }),
    providerResponse: createProviderResponse({ transaction_status: "refund" }),
    lateActionRecord: LATE_REFUND_RECORD,
    latePaymentActionThrow: error,
  });
  await assertWebhookError(
    processMidtransWebhookNotification(harness.notification, harness.dependencies),
    "LATE_PAYMENT_ACTION_PROCESSING_FAILED",
    503
  );
});

test("cancel notification menyelesaikan late cancel setelah status Midtrans terverifikasi", async () => {
  const harness = createHarness({
    notification: createNotification({ transaction_status: "cancel" }),
    providerResponse: createProviderResponse({
      transaction_status: "cancel",
      settlement_time: undefined,
    }),
    rpcResult: createRpcResult({
      paymentStatus: "cancelled",
      providerTransactionStatus: "cancel",
    }),
    lateActionRecord: LATE_CANCEL_RECORD,
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.rpc.length, 2);
  assert.equal(harness.calls.rpc[0].name, "process_midtrans_payment_notification");
  assert.equal(harness.calls.rpc[1].name, "complete_late_promotion_payment_action");
  assert.equal(harness.calls.rpc[1].args.p_action_status, "succeeded");
  assert.equal(result.latePaymentAction.completed, true);
});

test("cancel notification biasa tanpa late action tidak memanggil completion RPC", async () => {
  const harness = createHarness({
    notification: createNotification({ transaction_status: "cancel" }),
    providerResponse: createProviderResponse({
      transaction_status: "cancel",
      settlement_time: undefined,
    }),
    rpcResult: createRpcResult({
      paymentStatus: "cancelled",
      providerTransactionStatus: "cancel",
    }),
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(harness.calls.rpc.length, 1);
  assert.equal(result.providerPaymentType, "credit_card");
});

test("late cancel yang sudah succeeded diperlakukan sebagai duplicate", async () => {
  const harness = createHarness({
    notification: createNotification({ transaction_status: "cancel" }),
    providerResponse: createProviderResponse({
      transaction_status: "cancel",
      settlement_time: undefined,
    }),
    rpcResult: createRpcResult({
      paymentStatus: "cancelled",
      providerTransactionStatus: "cancel",
    }),
    lateActionRecord: {
      ...LATE_CANCEL_RECORD,
      late_payment_action_status: "succeeded",
    },
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(result.latePaymentAction.duplicate, true);
  assert.equal(harness.calls.rpc.length, 1);
});

test("late cancel pending belum diselesaikan tanpa claim provider", async () => {
  const harness = createHarness({
    notification: createNotification({ transaction_status: "cancel" }),
    providerResponse: createProviderResponse({
      transaction_status: "cancel",
      settlement_time: undefined,
    }),
    rpcResult: createRpcResult({
      paymentStatus: "cancelled",
      providerTransactionStatus: "cancel",
    }),
    lateActionRecord: {
      ...LATE_CANCEL_RECORD,
      late_payment_action_status: "pending",
    },
  });
  const result = await processMidtransWebhookNotification(harness.notification, harness.dependencies);
  assert.equal(result.latePaymentAction.completed, false);
  assert.equal(result.latePaymentAction.actionStatus, "pending");
  assert.equal(harness.calls.rpc.length, 1);
});

const PENDING_SYNC_INVOICE = {
  provider: "midtrans",
  payment_status: "pending",
  external_reference: ORDER_ID,
  transaction_id: TRANSACTION_ID,
  amount: 125000,
  currency: "IDR",
};

function createStatusSyncHarness({
  providerResponse = createProviderResponse(),
  statusThrow = null,
} = {}) {
  const calls = {
    status: [],
    rpc: [],
    latePaymentAction: [],
  };
  const serviceClient = {
    from() {
      throw new Error("Query tidak diharapkan pada service client test");
    },
    async rpc(name, args) {
      calls.rpc.push({ name, args });
      return { data: createRpcResult(), error: null };
    },
  };

  return {
    calls,
    options: {
      env: ENV,
      serviceClient,
      async getTransactionStatusImpl(identifier, options) {
        calls.status.push({ identifier, options });
        if (statusThrow) throw statusThrow;
        return providerResponse;
      },
      async processLatePaymentActionImpl(input, options) {
        calls.latePaymentAction.push({ input, options });
        return { action: "none", actionStatus: "not_required" };
      },
    },
  };
}

test("sinkronisasi on-demand memeriksa Get Status API lalu menyimpan paid lewat RPC", async () => {
  const harness = createStatusSyncHarness();
  const result = await syncPendingMidtransInvoicePaymentStatus(
    PENDING_SYNC_INVOICE,
    harness.options
  );

  assert.equal(result.paymentStatus, "paid");
  assert.equal(result.verifiedStatus.transactionStatus, "settlement");
  assert.equal(harness.calls.status.length, 1);
  assert.equal(harness.calls.status[0].identifier, TRANSACTION_ID);
  assert.equal(harness.calls.rpc.length, 1);
  assert.equal(harness.calls.rpc[0].name, "process_midtrans_payment_notification");
  assert.equal(harness.calls.rpc[0].args.p_transaction_status, "settlement");
  assert.equal(harness.calls.rpc[0].args.p_paid_at, "2026-12-15T09:01:00.000Z");
  assert.equal(harness.calls.latePaymentAction.length, 1);
});

test("sinkronisasi on-demand memakai order ID jika transaction ID belum tersimpan", async () => {
  const harness = createStatusSyncHarness();
  const result = await syncPendingMidtransInvoicePaymentStatus(
    { ...PENDING_SYNC_INVOICE, transaction_id: null },
    harness.options
  );

  assert.equal(result.paymentStatus, "paid");
  assert.equal(harness.calls.status[0].identifier, ORDER_ID);
  assert.equal(harness.calls.rpc[0].args.p_transaction_id, TRANSACTION_ID);
});

test("sinkronisasi on-demand melewati invoice yang bukan pending Midtrans", async () => {
  const harness = createStatusSyncHarness();
  const result = await syncPendingMidtransInvoicePaymentStatus(
    { ...PENDING_SYNC_INVOICE, payment_status: "paid" },
    harness.options
  );

  assert.equal(result.skipped, true);
  assert.equal(result.processed, false);
  assert.equal(harness.calls.status.length, 0);
  assert.equal(harness.calls.rpc.length, 0);
});

test("sinkronisasi on-demand memetakan kegagalan Get Status API", async () => {
  const harness = createStatusSyncHarness({
    statusThrow: new MidtransStatusClientError("Status request failed", {
      code: "MIDTRANS_STATUS_NETWORK_ERROR",
      status: 503,
      retryable: true,
    }),
  });

  await assertWebhookError(
    syncPendingMidtransInvoicePaymentStatus(PENDING_SYNC_INVOICE, harness.options),
    "MIDTRANS_STATUS_NETWORK_ERROR",
    503
  );
  assert.equal(harness.calls.rpc.length, 0);
});
