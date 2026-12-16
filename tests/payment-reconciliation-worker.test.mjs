import test from "node:test";
import assert from "node:assert/strict";

import {
  processOverduePromotionPayments,
  PaymentReconciliationWorkerError,
} from "../lib/server/payment/payment-reconciliation-worker.js";

const NOW = new Date("2026-12-16T12:00:00.000Z");
const ENV = {
  MIDTRANS_ENVIRONMENT: "sandbox",
  MIDTRANS_SERVER_KEY: "midtrans-server-key-test",
  MIDTRANS_MERCHANT_ID: "G123456789",
};

function candidate(overrides = {}) {
  return {
    id: "invoice-001",
    external_reference: "BNB-PROMO-ORDER-001",
    transaction_id: "midtrans-transaction-001",
    amount: "125000.00",
    currency: "IDR",
    payment_status: "pending",
    due_at: "2026-12-16T10:00:00.000Z",
    ...overrides,
  };
}

function createClient({ rows = [], queryError = null, rpcErrors = {}, rpcResults = {} } = {}) {
  const calls = {
    query: [],
    update: [],
    rpc: [],
  };

  const queryState = {
    table: null,
    columns: null,
    eq: [],
    lte: [],
    order: [],
    limit: null,
  };

  const query = {
    select(columns) {
      queryState.columns = columns;
      return query;
    },
    eq(column, value) {
      queryState.eq.push([column, value]);
      return query;
    },
    or(filters) {
      queryState.or = filters;
      return query;
    },
    lte(column, value) {
      queryState.lte.push([column, value]);
      return query;
    },
    order(column, options) {
      queryState.order.push([column, options]);
      return query;
    },
    limit(value) {
      queryState.limit = value;
      return query;
    },
    then(resolve, reject) {
      return Promise.resolve({ data: rows, error: queryError }).then(resolve, reject);
    },
  };

  const client = {
    from(table) {
      calls.query.push({ table });
      queryState.table = table;
      return {
        ...query,
        update(values) {
          calls.update.push({ table, values });
          return {
            async eq(column, value) {
              calls.update[calls.update.length - 1].filter = [column, value];
              return { data: null, error: null };
            },
          };
        },
      };
    },
    async rpc(name, args) {
      calls.rpc.push({ name, args });
      if (rpcErrors[name]) return { data: null, error: rpcErrors[name] };
      return {
        data: rpcResults[name] ?? null,
        error: null,
      };
    },
  };

  return { calls, queryState, client };
}

function defaultDependencies(harness, overrides = {}) {
  const calls = {
    status: [],
    verify: [],
    lateAction: [],
  };

  return {
    calls,
    dependencies: {
      env: ENV,
      serviceClient: harness.client,
      now: NOW,
      getTransactionStatusImpl: async (identifier, options) => {
        calls.status.push({ identifier, options });
        return { transaction_status: "pending" };
      },
      verifyStatusImpl: (response, invoice, options) => {
        calls.verify.push({ response, invoice, options });
        return {
          orderId: invoice.external_reference,
          transactionId: invoice.transaction_id ?? "midtrans-transaction-from-order",
          transactionStatus: "pending",
          fraudStatus: null,
          paymentType: "gopay",
          grossAmount: "125000.00",
          amount: 125000,
          currency: "IDR",
          paidAt: null,
          providerEventAt: "2026-12-16T09:00:00.000Z",
          refunds: null,
        };
      },
      processLatePaymentActionImpl: async (input, options) => {
        calls.lateAction.push({ input, options });
        return { action: "none", actionStatus: "not_required" };
      },
      ...overrides,
    },
  };
}

function rpcResults({ paymentStatus = "pending", stale = false, expiryCount = 1 } = {}) {
  return {
    process_midtrans_payment_notification: {
      processed: true,
      duplicate: false,
      stale,
      invoiceId: "invoice-001",
      submissionId: "submission-001",
      paymentStatus,
      providerTransactionStatus: "pending",
    },
    expire_due_promotion_invoices: {
      scanned: 1,
      expired: expiryCount,
      invoiceIds: expiryCount ? ["invoice-001"] : [],
      processedAt: NOW.toISOString(),
    },
  };
}

test("menolak konfigurasi batch dan concurrency yang tidak valid", async () => {
  const harness = createClient();

  await assert.rejects(
    processOverduePromotionPayments({ serviceClient: harness.client, batchSize: 0 }),
    { code: "INVALID_PAYMENT_RECONCILIATION_CONFIG" }
  );
  await assert.rejects(
    processOverduePromotionPayments({ serviceClient: harness.client, concurrency: 6 }),
    { code: "INVALID_PAYMENT_RECONCILIATION_CONFIG" }
  );
  assert.equal(harness.calls.query.length, 0);
});

test("memilih invoice Midtrans pending yang melewati deadline lokal", async () => {
  const harness = createClient({
    rows: [candidate()],
    rpcResults: rpcResults(),
  });
  const { dependencies } = defaultDependencies(harness);

  await processOverduePromotionPayments(dependencies);

  assert.equal(harness.queryState.table, "payment_invoices");
  assert.ok(harness.queryState.columns.includes("transaction_id"));
  assert.ok(harness.queryState.columns.includes("provider_last_checked_at"));
  assert.deepEqual(harness.queryState.order[0], [
    "provider_last_checked_at",
    { ascending: true, nullsFirst: true },
  ]);
  assert.deepEqual(harness.queryState.eq, [
    ["provider", "midtrans"],
  ]);
  assert.match(harness.queryState.or, /payment_status\.eq\.pending/);
  assert.match(harness.queryState.or, /payment_status\.eq\.expired/);
  assert.deepEqual(harness.queryState.lte, [["due_at", NOW.toISOString()]]);
  assert.equal(harness.queryState.limit, 20);
});

test("tidak meminta status provider berulang sebelum interval pemeriksaan ulang", async () => {
  const harness = createClient({
    rows: [candidate({
      provider_last_checked_at: "2026-12-16T11:55:00.000Z",
    })],
  });
  const { dependencies } = defaultDependencies(harness);

  const result = await processOverduePromotionPayments(dependencies);

  assert.equal(result.scanned, 0);
  assert.equal(harness.calls.rpc.length, 0);
  assert.equal(harness.calls.update.length, 0);
});

test("memeriksa status Midtrans sebelum expiry dan memakai order ID jika transaction ID belum tersedia", async () => {
  const noTransactionId = candidate({ transaction_id: null });
  const harness = createClient({
    rows: [noTransactionId],
    rpcResults: rpcResults(),
  });
  const { calls, dependencies } = defaultDependencies(harness);

  const result = await processOverduePromotionPayments(dependencies);

  assert.equal(calls.status.length, 1);
  assert.equal(calls.status[0].identifier, noTransactionId.external_reference);
  assert.equal(calls.verify[0].invoice.transaction_id, null);
  assert.equal(
    harness.calls.rpc[0].name,
    "process_midtrans_payment_notification"
  );
  assert.deepEqual(harness.calls.rpc[1], {
    name: "expire_due_promotion_invoices",
    args: { p_invoice_ids: ["invoice-001"] },
  });
  assert.equal(result.verified, 1);
  assert.equal(result.providerPending, 1);
  assert.equal(result.expired, 1);
  assert.equal(harness.calls.update.length, 1);
  assert.deepEqual(harness.calls.update[0], {
    table: "payment_invoices",
    values: { provider_last_checked_at: NOW.toISOString() },
    filter: ["id", "invoice-001"],
  });
});

test("pembayaran yang sudah settlement disimpan sebagai paid dan tidak di-expire", async () => {
  const harness = createClient({
    rows: [candidate()],
    rpcResults: {
      process_midtrans_payment_notification: {
        processed: true,
        duplicate: false,
        stale: false,
        invoiceId: "invoice-001",
        submissionId: "submission-001",
        paymentStatus: "paid",
        providerTransactionStatus: "settlement",
      },
    },
  });
  const { calls, dependencies } = defaultDependencies(harness, {
    verifyStatusImpl: () => ({
      orderId: "BNB-PROMO-ORDER-001",
      transactionId: "midtrans-transaction-001",
      transactionStatus: "settlement",
      fraudStatus: "accept",
      paymentType: "gopay",
      grossAmount: "125000.00",
      amount: 125000,
      currency: "IDR",
      paidAt: "2026-12-16T09:30:00.000Z",
      providerEventAt: "2026-12-16T09:31:00.000Z",
      refunds: null,
    }),
  });

  const result = await processOverduePromotionPayments(dependencies);

  assert.equal(result.paid, 1);
  assert.equal(result.expired, 0);
  assert.equal(calls.lateAction.length, 1);
  assert.equal(
    harness.calls.rpc.some((call) => call.name === "expire_due_promotion_invoices"),
    false
  );
});

test("status Midtrans pending memicu expiry targeted", async () => {
  const harness = createClient({
    rows: [candidate()],
    rpcResults: rpcResults({ paymentStatus: "pending" }),
  });
  const { dependencies } = defaultDependencies(harness);

  const result = await processOverduePromotionPayments(dependencies);

  assert.equal(result.providerPending, 1);
  assert.equal(result.expired, 1);
});

test("provider 404 saat transaction ID tersedia mengizinkan expiry", async () => {
  const harness = createClient({
    rows: [candidate()],
    rpcResults: rpcResults(),
  });
  const { dependencies } = defaultDependencies(harness, {
    getTransactionStatusImpl: async () => {
      const error = new Error("not found");
      error.code = "MIDTRANS_TRANSACTION_NOT_FOUND";
      error.retryable = true;
      throw error;
    },
  });

  const result = await processOverduePromotionPayments(dependencies);

  assert.equal(result.notFound, 1);
  assert.equal(result.verified, 0);
  assert.equal(result.expired, 1);
  assert.equal(harness.calls.rpc.length, 1);
});

test("provider 404 tanpa transaction ID tidak cukup untuk meng-expire invoice", async () => {
  const harness = createClient({
    rows: [candidate({ transaction_id: null })],
    rpcResults: rpcResults(),
  });
  const { dependencies } = defaultDependencies(harness, {
    getTransactionStatusImpl: async () => {
      const error = new Error("not found");
      error.code = "MIDTRANS_TRANSACTION_NOT_FOUND";
      error.retryable = true;
      throw error;
    },
  });

  const result = await processOverduePromotionPayments(dependencies);

  assert.equal(result.notFound, 1);
  assert.equal(result.unresolvedWithoutTransactionId, 1);
  assert.deepEqual(result.unresolvedInvoices, ["BNB-PROMO-ORDER-001"]);
  assert.equal(result.expired, 0);
  assert.equal(harness.calls.rpc.length, 0);
  assert.equal(harness.calls.update.length, 1);
});

test("invoice expired dengan provider pending tetap expired sambil menunggu perubahan provider", async () => {
  const harness = createClient({
    rows: [candidate({
      payment_status: "expired",
      provider_transaction_status: "pending",
    })],
    rpcResults: {
      process_midtrans_payment_notification: {
        processed: false,
        duplicate: true,
        stale: false,
        invoiceId: "invoice-001",
        submissionId: "submission-001",
        paymentStatus: "expired",
        providerTransactionStatus: "pending",
      },
    },
  });
  const { dependencies } = defaultDependencies(harness);

  const result = await processOverduePromotionPayments(dependencies);

  assert.equal(result.expiredStillPending, 1);
  assert.equal(result.expired, 0);
  assert.equal(
    harness.calls.rpc.some((call) => call.name === "expire_due_promotion_invoices"),
    false
  );
  assert.equal(harness.calls.update.length, 1);
});

test("invoice yang sudah expired tetap direkonsiliasi dan pembayaran tepat waktu dapat dipulihkan", async () => {
  const harness = createClient({
    rows: [candidate({
      payment_status: "expired",
      provider_transaction_status: "pending",
    })],
    rpcResults: {
      process_midtrans_payment_notification: {
        processed: true,
        duplicate: false,
        stale: false,
        invoiceId: "invoice-001",
        submissionId: "submission-001",
        paymentStatus: "paid",
        providerTransactionStatus: "settlement",
      },
    },
  });
  const { calls, dependencies } = defaultDependencies(harness, {
    verifyStatusImpl: () => ({
      orderId: "BNB-PROMO-ORDER-001",
      transactionId: "midtrans-transaction-001",
      transactionStatus: "settlement",
      fraudStatus: "accept",
      paymentType: "gopay",
      grossAmount: "125000.00",
      amount: 125000,
      currency: "IDR",
      paidAt: "2026-12-16T09:30:00.000Z",
      providerEventAt: "2026-12-16T09:31:00.000Z",
      refunds: null,
    }),
  });

  const result = await processOverduePromotionPayments(dependencies);

  assert.equal(result.paid, 1);
  assert.equal(result.expired, 0);
  assert.equal(calls.lateAction.length, 1);
  assert.equal(
    harness.calls.rpc.some((call) => call.name === "expire_due_promotion_invoices"),
    false
  );
});

test("provider/network error selain 404 tidak membuat invoice expired", async () => {
  const harness = createClient({ rows: [candidate()] });
  const { dependencies } = defaultDependencies(harness, {
    getTransactionStatusImpl: async () => {
      const error = new Error("temporary network issue");
      error.code = "MIDTRANS_STATUS_NETWORK_ERROR";
      error.retryable = true;
      throw error;
    },
  });

  const result = await processOverduePromotionPayments(dependencies);

  assert.equal(result.failed, 1);
  assert.equal(result.retryableErrors, 1);
  assert.equal(result.expired, 0);
  assert.equal(harness.calls.rpc.length, 0);
});

test("status RPC stale tidak langsung menyebabkan expiry", async () => {
  const harness = createClient({
    rows: [candidate()],
    rpcResults: rpcResults({ stale: true }),
  });
  const { dependencies } = defaultDependencies(harness);

  const result = await processOverduePromotionPayments(dependencies);

  assert.equal(result.skipped, 1);
  assert.equal(result.expired, 0);
  assert.equal(harness.calls.rpc.length, 1);
});

test("memetakan kegagalan database sebagai worker error", async () => {
  const harness = createClient({ queryError: new Error("private database details") });

  await assert.rejects(
    processOverduePromotionPayments({ serviceClient: harness.client, now: NOW }),
    (error) => {
      assert.ok(error instanceof PaymentReconciliationWorkerError);
      assert.equal(error.code, "PAYMENT_RECONCILIATION_QUERY_FAILED");
      assert.equal(error.message.includes("private"), false);
      return true;
    }
  );
});
