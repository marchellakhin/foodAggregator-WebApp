import test from "node:test";
import assert from "node:assert/strict";

import {
  retryLatePromotionRefundForAdmin,
  LatePromotionPaymentServiceError,
} from "../lib/server/payment/late-promotion-payment.service.js";

const INVOICE_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_ID = "22222222-2222-4222-8222-222222222222";
const ORDER_ID = "BNB-PROMO-ORDER-001";
const TRANSACTION_ID = "midtrans-transaction-001";
const REFUND_KEY = "BNB-LATE-REFUND-11111111111141118111111111111111";
const FIRST_ATTEMPTED_AT = new Date(Date.now() - 60_000).toISOString();
const ENV = { MIDTRANS_MERCHANT_ID: "G123456789" };

function invoice(overrides = {}) {
  return {
    id: INVOICE_ID,
    provider: "midtrans",
    external_reference: ORDER_ID,
    transaction_id: TRANSACTION_ID,
    amount: 125000,
    currency: "IDR",
    payment_status: "paid",
    payment_type: "gopay",
    refund_status: "failed",
    refund_reference: REFUND_KEY,
    late_payment_action: "refund",
    late_payment_action_status: "failed",
    late_payment_action_reference: REFUND_KEY,
    late_payment_action_first_attempted_at: FIRST_ATTEMPTED_AT,
    late_payment_action_attempt_count: 1,
    ...overrides,
  };
}

function claim(overrides = {}) {
  return {
    claimed: true,
    duplicate: false,
    invoiceId: INVOICE_ID,
    action: "refund",
    actionStatus: "processing",
    transactionId: TRANSACTION_ID,
    refundKey: REFUND_KEY,
    actionReference: REFUND_KEY,
    leaseToken: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    leaseExpiresAt: new Date(Date.now() + 60_000).toISOString(),
    firstAttemptedAt: FIRST_ATTEMPTED_AT,
    attemptCount: 2,
    ...overrides,
  };
}

const SETTLEMENT_STATUS = {
  orderId: ORDER_ID,
  transactionId: TRANSACTION_ID,
  transactionStatus: "settlement",
  fraudStatus: "accept",
  paymentType: "gopay",
  amount: 125000,
  currency: "IDR",
  refunds: null,
};

function createClient({ invoiceRow = invoice(), rpcResponses = {}, rpcErrors = {} } = {}) {
  const calls = [];
  const queryCalls = [];
  const client = {
    from(table) {
      queryCalls.push({ table });
      const query = {
        select(columns) {
          queryCalls[queryCalls.length - 1].columns = columns;
          return query;
        },
        eq(column, value) {
          queryCalls[queryCalls.length - 1][column] = value;
          return query;
        },
        async maybeSingle() {
          return { data: invoiceRow, error: null };
        },
      };
      return query;
    },
    async rpc(name, args) {
      calls.push({ name, args });
      if (rpcErrors[name]) return { data: null, error: rpcErrors[name] };
      if (name === "claim_admin_late_promotion_refund_retry") {
        return { data: rpcResponses[name] ?? claim(), error: null };
      }
      if (name === "complete_late_promotion_payment_action") {
        return {
          data: rpcResponses[name] ?? {
            updated: true,
            duplicate: false,
            invoiceId: INVOICE_ID,
            action: "refund",
            actionStatus: args.p_action_status,
            refundStatus: args.p_action_status === "succeeded" ? "refunded" : "pending",
            refundReference: args.p_refund_reference ?? REFUND_KEY,
          },
          error: null,
        };
      }
      throw new Error(`RPC tidak terduga: ${name}`);
    },
  };
  return { client, calls, queryCalls };
}

function options(harness, overrides = {}) {
  return {
    env: ENV,
    serviceClient: harness.client,
    getTransactionStatusImpl: async (transactionId) => {
      assert.equal(transactionId, TRANSACTION_ID);
      return { provider: "verified-by-test-double" };
    },
    verifyStatusImpl: (providerResponse, invoiceRow, { env }) => {
      assert.deepEqual(providerResponse, { provider: "verified-by-test-double" });
      assert.equal(invoiceRow.id, INVOICE_ID);
      assert.equal(env, ENV);
      return SETTLEMENT_STATUS;
    },
    requestRefundImpl: async () => ({ status_code: "200" }),
    ...overrides,
  };
}

test("Admin retry memverifikasi status, mengambil lease atomik, dan memakai refund key lama", async () => {
  const harness = createClient();
  const refundCalls = [];
  const result = await retryLatePromotionRefundForAdmin(
    { invoiceId: INVOICE_ID, adminUserId: ADMIN_ID },
    options(harness, {
      requestRefundImpl: async (transactionId, refundInput, requestOptions) => {
        refundCalls.push({ transactionId, refundInput, requestOptions });
        return { status_code: "200" };
      },
    })
  );

  assert.equal(harness.queryCalls[0].table, "payment_invoices");
  assert.equal(harness.queryCalls[0].id, INVOICE_ID);
  assert.deepEqual(harness.calls[0], {
    name: "claim_admin_late_promotion_refund_retry",
    args: { p_invoice_id: INVOICE_ID, p_admin_user_id: ADMIN_ID },
  });
  assert.equal(refundCalls.length, 1);
  assert.equal(refundCalls[0].transactionId, TRANSACTION_ID);
  assert.equal(refundCalls[0].refundInput.refundKey, REFUND_KEY);
  assert.equal(result.actionStatus, "submitted");
  assert.equal(result.providerRequestSubmitted, true);
  assert.equal(result.attemptCount, 2);
  assert.equal(harness.calls[1].name, "complete_late_promotion_payment_action");
  assert.equal(harness.calls[1].args.p_action_status, "submitted");
  assert.equal(harness.calls[1].args.p_lease_token, claim().leaseToken);
});

test("retry merekonsiliasi refund yang sudah dikonfirmasi tanpa mengirim refund baru", async () => {
  const harness = createClient();
  let refundCalled = false;
  const confirmedStatus = {
    ...SETTLEMENT_STATUS,
    transactionStatus: "refund",
    refunds: [{
      refund_key: REFUND_KEY,
      refund_amount: "125000.00",
      bank_confirmed_at: "2026-12-15 16:30:00",
    }],
  };

  const result = await retryLatePromotionRefundForAdmin(
    { invoiceId: INVOICE_ID, adminUserId: ADMIN_ID },
    options(harness, {
      verifyStatusImpl: () => confirmedStatus,
      requestRefundImpl: async () => { refundCalled = true; },
    })
  );

  assert.equal(refundCalled, false);
  assert.equal(result.actionStatus, "succeeded");
  assert.equal(result.refundConfirmed, true);
  assert.equal(harness.calls.at(-1).args.p_action_status, "succeeded");
  assert.equal(harness.calls.at(-1).args.p_refund_reference, REFUND_KEY);
});

test("retry yang diklaim request lain tidak mengirim refund kedua", async () => {
  const harness = createClient({
    rpcResponses: {
      claim_admin_late_promotion_refund_retry: {
        claimed: false,
        duplicate: true,
        invoiceId: INVOICE_ID,
        action: "refund",
        actionStatus: "processing",
      },
    },
  });
  let refundCalled = false;
  const result = await retryLatePromotionRefundForAdmin(
    { invoiceId: INVOICE_ID, adminUserId: ADMIN_ID },
    options(harness, {
      requestRefundImpl: async () => { refundCalled = true; },
    })
  );

  assert.equal(refundCalled, false);
  assert.equal(result.duplicate, true);
  assert.equal(result.actionStatus, "processing");
  assert.equal(harness.calls.length, 1);
});

test("retry menolak manual_required tanpa memanggil Midtrans", async () => {
  const harness = createClient({
    invoiceRow: invoice({
      late_payment_action_status: "manual_required",
      refund_status: "pending",
    }),
  });
  let providerCalled = false;

  await assert.rejects(
    retryLatePromotionRefundForAdmin(
      { invoiceId: INVOICE_ID, adminUserId: ADMIN_ID },
      options(harness, {
        getTransactionStatusImpl: async () => { providerCalled = true; },
      })
    ),
    (error) => error instanceof LatePromotionPaymentServiceError
      && error.code === "REFUND_RETRY_NOT_ELIGIBLE"
      && error.status === 409
  );
  assert.equal(providerCalled, false);
  assert.equal(harness.calls.length, 0);
});

test("retry menolak status provider yang gagal diverifikasi sebelum claim", async () => {
  const harness = createClient();
  await assert.rejects(
    retryLatePromotionRefundForAdmin(
      { invoiceId: INVOICE_ID, adminUserId: ADMIN_ID },
      options(harness, {
        verifyStatusImpl: () => { throw new Error("private provider mismatch"); },
      })
    ),
    (error) => error instanceof LatePromotionPaymentServiceError
      && error.code === "MIDTRANS_STATUS_VERIFICATION_FAILED"
  );
  assert.equal(harness.calls.length, 0);
});

test("retry menolak payment type provider yang berbeda dari invoice sebelum claim", async () => {
  const harness = createClient();
  await assert.rejects(
    retryLatePromotionRefundForAdmin(
      { invoiceId: INVOICE_ID, adminUserId: ADMIN_ID },
      options(harness, {
        verifyStatusImpl: () => ({ ...SETTLEMENT_STATUS, paymentType: "credit_card" }),
      })
    ),
    (error) => error instanceof LatePromotionPaymentServiceError
      && error.code === "MIDTRANS_STATUS_INVOICE_MISMATCH"
      && error.status === 409
  );
  assert.equal(harness.calls.length, 0);
});

test("retry tidak mengirim refund setelah jendela retry tujuh hari habis", async () => {
  const harness = createClient({
    invoiceRow: invoice({
      late_payment_action_first_attempted_at: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
    }),
  });
  let refundCalled = false;

  await assert.rejects(
    retryLatePromotionRefundForAdmin(
      { invoiceId: INVOICE_ID, adminUserId: ADMIN_ID },
      options(harness, {
        requestRefundImpl: async () => { refundCalled = true; },
      })
    ),
    (error) => error instanceof LatePromotionPaymentServiceError
      && error.code === "MIDTRANS_REFUND_RETRY_WINDOW_EXPIRED"
      && error.status === 409
  );
  assert.equal(refundCalled, false);
  assert.equal(harness.calls.length, 0);
});

test("retry tidak mengubah invoice jika Get Status API gagal", async () => {
  const harness = createClient();
  await assert.rejects(
    retryLatePromotionRefundForAdmin(
      { invoiceId: INVOICE_ID, adminUserId: ADMIN_ID },
      options(harness, {
        getTransactionStatusImpl: async () => { throw new Error("network down"); },
      })
    ),
    (error) => error instanceof LatePromotionPaymentServiceError
      && error.code === "MIDTRANS_STATUS_VERIFICATION_FAILED"
  );
  assert.equal(harness.calls.length, 0);
});
