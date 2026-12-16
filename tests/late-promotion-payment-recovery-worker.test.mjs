import test from "node:test";
import assert from "node:assert/strict";

import {
  processLatePromotionPaymentRecoveries,
  LatePromotionPaymentRecoveryWorkerError,
} from "../lib/server/payment/late-promotion-payment-recovery-worker.js";

const NOW = new Date("2026-12-16T00:00:00.000Z");

const ENV = {
  MIDTRANS_ENVIRONMENT: "sandbox",
  MIDTRANS_SERVER_KEY: "server-key-test",
  MIDTRANS_MERCHANT_ID: "G123456789",
};

function candidate(overrides = {}) {
  return {
    external_reference: "BNB-PROMO-ORDER-001",
    transaction_id: "midtrans-transaction-001",
    amount: "125000.00",
    currency: "IDR",
    payment_status: "paid",
    late_payment_action: "refund",
    late_payment_action_status: "submitted",
    late_payment_action_requested_at: "2026-12-15T08:00:00.000Z",
    late_payment_action_lease_expires_at: null,
    ...overrides,
  };
}

function createQueryClient({ rows = [], queryError = null } = {}) {
  const calls = [];

  const queryState = {
    table: null,
    columns: null,
    eq: [],
    in: [],
    not: [],
    or: [],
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
    in(column, values) {
      queryState.in.push([column, values]);
      return query;
    },
    not(column, operator, value) {
      queryState.not.push([column, operator, value]);
      return query;
    },
    or(expression) {
      queryState.or.push(expression);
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
      return Promise.resolve({
        data: rows,
        error: queryError,
      }).then(resolve, reject);
    },
  };

  return {
    calls,
    queryState,
    client: {
      from(table) {
        calls.push({ table });
        queryState.table = table;
        return query;
      },
      async rpc() {
        throw new Error("RPC tidak diharapkan dalam test worker ini");
      },
    },
  };
}

function defaultDependencies(harness, overrides = {}) {
  const calls = {
    status: [],
    verify: [],
    process: [],
  };

  return {
    calls,
    dependencies: {
      env: ENV,
      serviceClient: harness.client,
      now: NOW,
      getTransactionStatusImpl: async (identifier, options) => {
        calls.status.push({ identifier, options });
        return { provider: "status-response" };
      },
      verifyStatusImpl: (response, invoice, options) => {
        calls.verify.push({ response, invoice, options });

        return {
          orderId: invoice.external_reference,
          transactionId: invoice.transaction_id,
          transactionStatus: "settlement",
          fraudStatus: "accept",
          paymentType: "gopay",
          grossAmount: "125000.00",
          amount: 125000,
          currency: "IDR",
          paidAt: "2026-12-15T08:00:00.000Z",
          providerEventAt: "2026-12-15T08:00:00.000Z",
          refunds: null,
        };
      },
      processLatePaymentActionImpl: async (input, options) => {
        calls.process.push({ input, options });

        return {
          action: "refund",
          actionStatus: "submitted",
          providerRequestSubmitted: true,
          reconciliationRequired: true,
        };
      },
      ...overrides,
    },
  };
}

test("menolak konfigurasi batch size yang tidak valid", async () => {
  const harness = createQueryClient();

  await assert.rejects(
    processLatePromotionPaymentRecoveries({
      serviceClient: harness.client,
      batchSize: 0,
      now: NOW,
    }),
    {
      code: "INVALID_LATE_PAYMENT_RECOVERY_CONFIG",
    }
  );

  assert.equal(harness.calls.length, 0);
});

test("mewajibkan service-role Supabase client", async () => {
  await assert.rejects(
    processLatePromotionPaymentRecoveries({
      createServiceClientImpl: () => {
        throw new Error("Supabase unavailable");
      },
      now: NOW,
    }),
    {
      code: "DATABASE_CLIENT_UNAVAILABLE",
      retryable: true,
    }
  );
});

test("memilih invoice Midtrans paid dengan status recoverable dan lease kedaluwarsa", async () => {
  const harness = createQueryClient({
    rows: [candidate()],
  });

  const { dependencies } = defaultDependencies(harness);

  await processLatePromotionPaymentRecoveries(dependencies);

  assert.equal(harness.queryState.table, "payment_invoices");

  assert.ok(
    harness.queryState.columns.includes("transaction_id")
  );

  assert.deepEqual(harness.queryState.eq, [
    ["provider", "midtrans"],
  ]);

  assert.deepEqual(harness.queryState.in, [
    ["payment_status", ["paid", "cancelled"]],
    ["late_payment_action", ["cancel", "refund"]],
    [
      "late_payment_action_status",
      ["pending", "processing", "submitted", "unknown"],
    ],
  ]);

  assert.deepEqual(harness.queryState.not, [
    ["transaction_id", "is", null],
  ]);

  assert.deepEqual(harness.queryState.or, [
    "payment_status.eq.paid,late_payment_action_status.neq.pending",
    `late_payment_action_lease_expires_at.is.null,late_payment_action_lease_expires_at.lte.${NOW.toISOString()}`,
  ]);

  assert.equal(harness.queryState.limit, 10);
});

test("memverifikasi status provider lalu meneruskan snapshot terverifikasi ke service", async () => {
  const harness = createQueryClient({
    rows: [candidate()],
  });

  const { calls, dependencies } = defaultDependencies(harness);

  const result = await processLatePromotionPaymentRecoveries(dependencies);

  assert.equal(calls.status.length, 1);
  assert.equal(
    calls.status[0].identifier,
    "midtrans-transaction-001"
  );
  assert.deepEqual(calls.status[0].options, {
    env: ENV,
  });

  assert.equal(calls.verify.length, 1);
  assert.equal(
    calls.verify[0].invoice.external_reference,
    "BNB-PROMO-ORDER-001"
  );

  assert.equal(calls.process.length, 1);

  assert.deepEqual(calls.process[0].input, {
    orderId: "BNB-PROMO-ORDER-001",
    transactionId: "midtrans-transaction-001",
    paymentType: "gopay",
    verifiedStatus: {
      orderId: "BNB-PROMO-ORDER-001",
      transactionId: "midtrans-transaction-001",
      transactionStatus: "settlement",
      fraudStatus: "accept",
      paymentType: "gopay",
      grossAmount: "125000.00",
      amount: 125000,
      currency: "IDR",
      paidAt: "2026-12-15T08:00:00.000Z",
      providerEventAt: "2026-12-15T08:00:00.000Z",
      refunds: null,
    },
  });

  assert.equal(result.scanned, 1);
  assert.equal(result.providerRequestsSubmitted, 1);
});

test("memproses invoice paid dengan status pending melalui late payment action service", async () => {
  const pendingCandidate = candidate({
    late_payment_action_status: "pending",
  });

  const harness = createQueryClient({
    rows: [pendingCandidate],
  });

  const { calls, dependencies } = defaultDependencies(harness);

  const result = await processLatePromotionPaymentRecoveries(dependencies);

  assert.equal(result.scanned, 1);
  assert.equal(calls.status.length, 1);
  assert.equal(calls.verify.length, 1);
  assert.equal(calls.process.length, 1);

  assert.equal(
    calls.process[0].input.orderId,
    pendingCandidate.external_reference
  );

  assert.equal(
    calls.process[0].input.transactionId,
    pendingCandidate.transaction_id
  );

  assert.equal(
    calls.process[0].input.verifiedStatus.transactionStatus,
    "settlement"
  );

  assert.equal(calls.process[0].options.serviceClient, harness.client);
  assert.equal(result.providerRequestsSubmitted, 1);
});

test("tidak menghubungi provider saat tidak ada kandidat", async () => {
  const harness = createQueryClient();
  const { calls, dependencies } = defaultDependencies(harness);

  const result = await processLatePromotionPaymentRecoveries(dependencies);

  assert.equal(result.scanned, 0);
  assert.equal(calls.status.length, 0);
  assert.equal(calls.verify.length, 0);
  assert.equal(calls.process.length, 0);
});

test("melanjutkan kandidat berikutnya setelah Get Status API gagal", async () => {
  const harness = createQueryClient({
    rows: [
      candidate(),
      candidate({
        external_reference: "BNB-PROMO-ORDER-002",
        transaction_id: "midtrans-transaction-002",
      }),
    ],
  });

  let callCount = 0;

  const { calls, dependencies } = defaultDependencies(harness, {
    getTransactionStatusImpl: async (identifier) => {
      callCount += 1;

      if (identifier === "midtrans-transaction-001") {
        const error = new Error("temporary provider error");
        error.code = "MIDTRANS_STATUS_NETWORK_ERROR";
        error.retryable = true;
        throw error;
      }

      return {
        provider: "second-response",
      };
    },
  });

  const result = await processLatePromotionPaymentRecoveries(dependencies);

  assert.equal(callCount, 2);
  assert.equal(calls.process.length, 1);
  assert.equal(result.scanned, 2);
  assert.equal(result.failed, 1);
  assert.equal(result.retryableErrors, 1);
  assert.equal(
    result.errors[0].code,
    "MIDTRANS_STATUS_NETWORK_ERROR"
  );
});

test("lease yang masih aktif dihitung sebagai busy dan bukan kegagalan", async () => {
  const harness = createQueryClient({
    rows: [candidate()],
  });

  const { dependencies } = defaultDependencies(harness, {
    processLatePaymentActionImpl: async () => {
      const error = new Error("lease busy");
      error.code = "LATE_PAYMENT_RECOVERY_LEASE_BUSY";
      error.retryable = true;
      throw error;
    },
  });

  const result = await processLatePromotionPaymentRecoveries(dependencies);

  assert.equal(result.leaseBusy, 1);
  assert.equal(result.failed, 0);
});

test("menghitung hasil refund yang menunggu konfirmasi bank", async () => {
  const harness = createQueryClient({
    rows: [candidate()],
  });

  const { dependencies } = defaultDependencies(harness, {
    processLatePaymentActionImpl: async () => ({
      action: "refund",
      actionStatus: "submitted",
      awaitingBankConfirmation: true,
      reconciliationRequired: true,
    }),
  });

  const result = await processLatePromotionPaymentRecoveries(dependencies);

  assert.equal(result.awaitingBankConfirmation, 1);
  assert.equal(result.providerRequestsSubmitted, 0);
});

test("menghitung action yang masuk manual review", async () => {
  const harness = createQueryClient({
    rows: [candidate()],
  });

  const { dependencies } = defaultDependencies(harness, {
    processLatePaymentActionImpl: async () => ({
      action: "refund",
      actionStatus: "manual_required",
      failureReason: "PARTIAL_REFUND",
    }),
  });

  const result = await processLatePromotionPaymentRecoveries(dependencies);

  assert.equal(result.manualReviewRequired, 1);
  assert.equal(result.failed, 0);
});

test("memproses kandidat dengan concurrency sesuai batas konfigurasi", async () => {
  const harness = createQueryClient({
    rows: Array.from({ length: 5 }, (_, index) => candidate({
      external_reference: `BNB-PROMO-ORDER-${index}`,
      transaction_id: `midtrans-transaction-${index}`,
    })),
  });

  let active = 0;
  let peak = 0;

  const { dependencies } = defaultDependencies(harness, {
    concurrency: undefined,
    processLatePaymentActionImpl: async () => {
      active += 1;
      peak = Math.max(peak, active);

      await new Promise((resolve) => setImmediate(resolve));

      active -= 1;

      return {
        action: "refund",
        actionStatus: "succeeded",
      };
    },
  });

  const result = await processLatePromotionPaymentRecoveries({
    ...dependencies,
    concurrency: 2,
  });

  assert.equal(result.scanned, 5);
  assert.equal(result.completed, 5);
  assert.equal(peak, 2);
});

test("memetakan database query error sebagai worker error retryable", async () => {
  const harness = createQueryClient({
    queryError: new Error("Database offline"),
  });

  await assert.rejects(
    processLatePromotionPaymentRecoveries({
      serviceClient: harness.client,
      env: ENV,
      now: NOW,
    }),
    (error) => {
      assert.ok(
        error instanceof LatePromotionPaymentRecoveryWorkerError
      );
      assert.equal(
        error.code,
        "LATE_PAYMENT_RECOVERY_QUERY_FAILED"
      );
      assert.equal(error.retryable, true);
      return true;
    }
  );
});

test("menyelesaikan late cancel jika invoice sudah cancelled dan Get Status mengonfirmasi cancel", async () => {
  const cancelledCandidate = candidate({
    payment_status: "cancelled",
    late_payment_action: "cancel",
    late_payment_action_status: "submitted",
  });

  const harness = createQueryClient({
    rows: [cancelledCandidate],
  });

  const { calls, dependencies } = defaultDependencies(harness, {
    verifyStatusImpl: () => ({
      orderId: cancelledCandidate.external_reference,
      transactionId: cancelledCandidate.transaction_id,
      transactionStatus: "cancel",
      fraudStatus: "accept",
      paymentType: "credit_card",
      grossAmount: "125000.00",
      amount: 125000,
      currency: "IDR",
      paidAt: null,
      providerEventAt: "2026-12-15T08:00:00.000Z",
      refunds: null,
    }),
  });

  harness.client.rpc = async (functionName, arguments_) => {
    calls.rpc = {
      functionName,
      arguments_,
    };

    return {
      data: {
        updated: true,
        duplicate: false,
        action: "cancel",
        actionStatus: "succeeded",
      },
      error: null,
    };
  };

  const result = await processLatePromotionPaymentRecoveries(dependencies);

  assert.equal(calls.process.length, 0);
  assert.equal(
    calls.rpc.functionName,
    "complete_late_promotion_payment_action"
  );
  assert.equal(calls.rpc.arguments_.p_action_status, "succeeded");
  assert.equal(calls.rpc.arguments_.p_lease_token, null);
  assert.equal(result.completed, 1);
});

test("tidak menyelesaikan invoice cancelled jika Get Status API tidak menunjukkan cancel", async () => {
  const cancelledCandidate = candidate({
    payment_status: "cancelled",
    late_payment_action: "cancel",
    late_payment_action_status: "submitted",
  });

  const harness = createQueryClient({
    rows: [cancelledCandidate],
  });

  const { dependencies } = defaultDependencies(harness, {
    verifyStatusImpl: () => ({
      orderId: cancelledCandidate.external_reference,
      transactionId: cancelledCandidate.transaction_id,
      transactionStatus: "capture",
      fraudStatus: "accept",
      paymentType: "credit_card",
      grossAmount: "125000.00",
      amount: 125000,
      currency: "IDR",
      paidAt: "2026-12-15T08:00:00.000Z",
      providerEventAt: "2026-12-15T08:00:00.000Z",
      refunds: null,
    }),
  });

  const result = await processLatePromotionPaymentRecoveries(dependencies);

  assert.equal(result.failed, 1);
  assert.equal(
    result.errors[0].code,
    "CANCELLED_INVOICE_PROVIDER_STATUS_MISMATCH"
  );
});
