import test from "node:test";
import assert from "node:assert/strict";

import {
  handleLatePromotionPaymentRecoveryRequest,
} from "../lib/server/payment/late-promotion-payment-recovery-route-handler.js";
import {
  LatePromotionPaymentRecoveryWorkerError,
} from "../lib/server/payment/late-promotion-payment-recovery-worker.js";

const SECRET = "payment-recovery-secret-test";
const ENV = {
  INTERNAL_PAYMENT_RECONCILIATION_SECRET: SECRET,
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SECRET_KEY: "supabase-secret-test",
  MIDTRANS_SERVER_KEY: "midtrans-server-key-test",
  MIDTRANS_MERCHANT_ID: "G123456789",
  MIDTRANS_ENVIRONMENT: "sandbox",
};

function createRequest(secret = SECRET) {
  return new Request(
    "https://example.test/api/internal/payments/reconcile",
    {
      method: "GET",
      headers: secret === null
        ? {}
        : { authorization: `Bearer ${secret}` },
    }
  );
}

async function readBody(response) {
  return response.json();
}

test("menolak endpoint jika secret internal belum dikonfigurasi", async () => {
  let clientCreated = false;
  const response = await handleLatePromotionPaymentRecoveryRequest(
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
  assert.equal((await readBody(response)).error.code, "PAYMENT_RECONCILIATION_NOT_CONFIGURED");
  assert.equal(clientCreated, false);
});

test("menolak request tanpa bearer token", async () => {
  const response = await handleLatePromotionPaymentRecoveryRequest(
    createRequest(null),
    { env: ENV }
  );

  assert.equal(response.status, 401);
  assert.equal((await readBody(response)).error.code, "UNAUTHORIZED");
});

test("menolak bearer token yang tidak cocok", async () => {
  const response = await handleLatePromotionPaymentRecoveryRequest(
    createRequest("wrong-secret"),
    { env: ENV }
  );

  assert.equal(response.status, 401);
  assert.equal((await readBody(response)).error.code, "UNAUTHORIZED");
});

test("memastikan konfigurasi Supabase dan Midtrans lengkap sebelum worker dibuat", async () => {
  let workerCalled = false;
  const response = await handleLatePromotionPaymentRecoveryRequest(
    createRequest(),
    {
      env: { ...ENV, MIDTRANS_SERVER_KEY: "" },
      createServiceClientImpl: () => ({}),
      processRecoveriesImpl: async () => {
        workerCalled = true;
        return {};
      },
    }
  );

  assert.equal(response.status, 503);
  const body = await readBody(response);
  assert.equal(body.error.code, "PAYMENT_RECONCILIATION_CONFIG_INCOMPLETE");
  assert.deepEqual(body.error.missing, ["MIDTRANS_SERVER_KEY"]);
  assert.equal(workerCalled, false);
});

test("menjalankan batch recovery dengan service-role client dan konfigurasi terbatas", async () => {
  const serviceClient = { rpc() {}, from() {} };
  let receivedOptions;
  const response = await handleLatePromotionPaymentRecoveryRequest(
    createRequest(),
    {
      env: ENV,
      createServiceClientImpl: () => serviceClient,
      processRecoveriesImpl: async (options) => {
        receivedOptions = options;
        return {
          scanned: 3,
          completed: 1,
          providerRequestsSubmitted: 1,
          awaitingBankConfirmation: 1,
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
  const body = await readBody(response);
  assert.equal(body.status, "completed");
  assert.equal(body.scanned, 3);
  assert.ok(body.processedAt);
  assert.equal(receivedOptions.env, ENV);
  assert.equal(receivedOptions.serviceClient, serviceClient);
  assert.equal(receivedOptions.batchSize, 2);
  assert.equal(receivedOptions.concurrency, 2);
});

test("mengembalikan completed_with_errors jika beberapa invoice gagal diproses", async () => {
  const response = await handleLatePromotionPaymentRecoveryRequest(
    createRequest(),
    {
      env: ENV,
      createServiceClientImpl: () => ({}),
      processRecoveriesImpl: async () => ({
        scanned: 2,
        completed: 0,
        providerRequestsSubmitted: 0,
        awaitingBankConfirmation: 0,
        manualReviewRequired: 0,
        leaseBusy: 0,
        failed: 1,
        retryableErrors: 1,
        errors: [{ orderId: "BNB-ORDER", code: "MIDTRANS_STATUS_NETWORK_ERROR", retryable: true }],
      }),
    }
  );

  assert.equal(response.status, 200);
  const body = await readBody(response);
  assert.equal(body.status, "completed_with_errors");
  assert.equal(body.failed, 1);
});

test("memetakan worker error sesuai HTTP status tanpa membocorkan cause", async () => {
  const workerError = new LatePromotionPaymentRecoveryWorkerError(
    "Sensitive database details",
    {
      code: "LATE_PAYMENT_RECOVERY_QUERY_FAILED",
      status: 503,
      retryable: true,
      cause: new Error("private error"),
    }
  );
  const response = await handleLatePromotionPaymentRecoveryRequest(
    createRequest(),
    {
      env: ENV,
      createServiceClientImpl: () => ({}),
      processRecoveriesImpl: async () => {
        throw workerError;
      },
    }
  );

  assert.equal(response.status, 503);
  const body = await readBody(response);
  assert.equal(body.error.code, "LATE_PAYMENT_RECOVERY_QUERY_FAILED");
  assert.equal(body.error.message.includes("private error"), false);
  assert.equal(body.error.message.includes("Sensitive"), false);
});

test("memetakan unexpected error sebagai HTTP 500", async () => {
  const response = await handleLatePromotionPaymentRecoveryRequest(
    createRequest(),
    {
      env: ENV,
      createServiceClientImpl: () => ({}),
      processRecoveriesImpl: async () => {
        throw new Error("sensitive internal error");
      },
    }
  );

  assert.equal(response.status, 500);
  assert.equal((await readBody(response)).error.code, "PAYMENT_RECONCILIATION_FAILED");
});


test("memetakan kegagalan pembuatan service client sebagai HTTP 503", async () => {
  const response = await handleLatePromotionPaymentRecoveryRequest(
    createRequest(),
    {
      env: ENV,
      createServiceClientImpl: () => {
        throw new Error("private Supabase configuration error");
      },
      processRecoveriesImpl: async () => {
        assert.fail("Worker must not run without a service client");
      },
    }
  );

  assert.equal(response.status, 503);
  const body = await readBody(response);
  assert.equal(body.error.code, "DATABASE_CLIENT_UNAVAILABLE");
  assert.equal(body.error.message.includes("private"), false);
});
