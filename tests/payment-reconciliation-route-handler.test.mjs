import test from "node:test";
import assert from "node:assert/strict";

import {
  handlePaymentReconciliationRequest,
} from "../lib/server/payment/payment-reconciliation-route-handler.js";
import {
  PaymentReconciliationWorkerError,
} from "../lib/server/payment/payment-reconciliation-worker.js";

const SECRET = "payment-reconciliation-secret-test";
const NOW = new Date("2026-12-16T12:00:00.000Z");
const ENV = {
  INTERNAL_PAYMENT_RECONCILIATION_SECRET: SECRET,
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SECRET_KEY: "supabase-secret-test",
  MIDTRANS_SERVER_KEY: "midtrans-server-key-test",
  MIDTRANS_MERCHANT_ID: "G123456789",
  MIDTRANS_ENVIRONMENT: "sandbox",
};

function createRequest(secret = SECRET, method = "POST") {
  return new Request("https://example.test/api/internal/payments/reconcile", {
    method,
    headers: secret === null
      ? {}
      : { authorization: `Bearer ${secret}` },
  });
}

test("menolak endpoint ketika secret belum dikonfigurasi", async () => {
  let clientCreated = false;
  const response = await handlePaymentReconciliationRequest(
    createRequest(),
    {
      env: { ...ENV, INTERNAL_PAYMENT_RECONCILIATION_SECRET: "" },
      createServiceClientImpl: () => {
        clientCreated = true;
        return {};
      },
    }
  );

  assert.equal(response.status, 503);
  assert.equal(
    (await response.json()).error.code,
    "PAYMENT_RECONCILIATION_NOT_CONFIGURED"
  );
  assert.equal(clientCreated, false);
});

test("menolak bearer token yang hilang atau tidak cocok", async () => {
  const missing = await handlePaymentReconciliationRequest(
    createRequest(null),
    { env: ENV }
  );
  const incorrect = await handlePaymentReconciliationRequest(
    createRequest("wrong"),
    { env: ENV }
  );

  assert.equal(missing.status, 401);
  assert.equal(incorrect.status, 401);
});

test("memvalidasi konfigurasi Supabase dan Midtrans", async () => {
  let workerCalled = false;
  const response = await handlePaymentReconciliationRequest(
    createRequest(),
    {
      env: { ...ENV, MIDTRANS_SERVER_KEY: "" },
      createServiceClientImpl: () => ({}),
      processOverduePaymentsImpl: async () => {
        workerCalled = true;
        return {};
      },
    }
  );

  assert.equal(response.status, 503);
  assert.deepEqual(
    (await response.json()).error.missing,
    ["MIDTRANS_SERVER_KEY"]
  );
  assert.equal(workerCalled, false);
});

test("menjalankan worker rekonsiliasi invoice dan late payment recovery", async () => {
  const serviceClient = { from() {}, rpc() {} };
  const received = [];
  const response = await handlePaymentReconciliationRequest(
    createRequest(),
    {
      env: ENV,
      now: NOW,
      createServiceClientImpl: () => serviceClient,
      processOverduePaymentsImpl: async (options) => {
        received.push({ worker: "overdue", options });
        return {
          scanned: 2,
          verified: 2,
          paid: 1,
          providerPending: 1,
          providerExpired: 0,
          providerTerminal: 0,
          notFound: 0,
          unresolvedWithoutTransactionId: 0,
          expiredStillPending: 0,
          expired: 1,
          skipped: 0,
          failed: 0,
          retryableErrors: 0,
          errors: [],
        };
      },
      processLateRecoveriesImpl: async (options) => {
        received.push({ worker: "late", options });
        return {
          scanned: 1,
          completed: 1,
          providerRequestsSubmitted: 0,
          awaitingBankConfirmation: 0,
          manualReviewRequired: 0,
          leaseBusy: 0,
          failed: 0,
          retryableErrors: 0,
          errors: [],
        };
      },
    }
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, "completed");
  assert.equal(body.processedAt, NOW.toISOString());
  assert.equal(body.overduePayments.expired, 1);
  assert.equal(body.latePaymentRecovery.completed, 1);
  assert.equal(received.length, 2);
  assert.deepEqual(received[0].options, {
    env: ENV,
    serviceClient,
    batchSize: 4,
    concurrency: 2,
    now: NOW,
  });
  assert.deepEqual(received[1].options, {
    env: ENV,
    serviceClient,
    batchSize: 2,
    concurrency: 2,
    now: NOW,
  });
});

test("mengembalikan completed_with_errors jika rekonsiliasi memiliki error", async () => {
  const response = await handlePaymentReconciliationRequest(
    createRequest(),
    {
      env: ENV,
      createServiceClientImpl: () => ({}),
      processOverduePaymentsImpl: async () => ({ failed: 1 }),
      processLateRecoveriesImpl: async () => ({ failed: 0 }),
    }
  );

  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "completed_with_errors");
});

test("memetakan worker error tanpa membocorkan cause", async () => {
  const response = await handlePaymentReconciliationRequest(
    createRequest(),
    {
      env: ENV,
      createServiceClientImpl: () => ({}),
      processOverduePaymentsImpl: async () => {
        throw new PaymentReconciliationWorkerError("private detail", {
          code: "PAYMENT_RECONCILIATION_QUERY_FAILED",
          status: 503,
          cause: new Error("private database cause"),
        });
      },
    }
  );

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, "PAYMENT_RECONCILIATION_QUERY_FAILED");
  assert.equal(body.error.message.includes("private"), false);
});


test("menandai hasil rekonsiliasi yang belum dapat diverifikasi sebagai completed_with_errors", async () => {
  const response = await handlePaymentReconciliationRequest(
    createRequest(),
    {
      env: ENV,
      createServiceClientImpl: () => ({}),
      processOverduePaymentsImpl: async () => ({
        failed: 0,
        unresolvedWithoutTransactionId: 1,
      }),
      processLateRecoveriesImpl: async () => ({ failed: 0 }),
    }
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, "completed_with_errors");
  assert.equal(body.overduePayments.unresolvedWithoutTransactionId, 1);
});
