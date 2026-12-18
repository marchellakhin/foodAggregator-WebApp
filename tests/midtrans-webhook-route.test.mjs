import test from "node:test";
import assert from "node:assert/strict";

import {
  handleMidtransWebhookRequest,
} from "../lib/server/payment/midtrans-webhook-route-handler.js";

import {
  MidtransWebhookServiceError,
} from "../lib/server/payment/midtrans-webhook.service.js";

function createRequest(jsonImplementation) {
  return {
    json: jsonImplementation,
  };
}

function createServiceError({
  code = "WEBHOOK_ERROR",
  status = 400,
  retryable = false,
} = {}) {
  return new MidtransWebhookServiceError(
    "Internal test error",
    {
      code,
      status,
      retryable,
    }
  );
}

test("mengembalikan 200 setelah notifikasi berhasil diproses", async () => {
  const notification = {
    order_id: "BNB-PROMO-TEST",
    transaction_status: "settlement",
  };

  let receivedNotification;

  const response = await handleMidtransWebhookRequest(
    createRequest(async () => notification),
    {
      processNotification: async (payload) => {
        receivedNotification = payload;
        return { processed: true };
      },
    }
  );

  assert.equal(response.status, 200);
  assert.deepEqual(receivedNotification, notification);
  assert.deepEqual(await response.json(), {
    message: "OK",
  });
});

test("tetap mengembalikan 200 untuk notifikasi duplikat", async () => {
  const response = await handleMidtransWebhookRequest(
    createRequest(async () => ({ order_id: "BNB-TEST" })),
    {
      processNotification: async () => ({
        processed: false,
        duplicate: true,
      }),
    }
  );

  assert.equal(response.status, 200);
});

test("tetap mengembalikan 200 untuk notifikasi stale", async () => {
  const response = await handleMidtransWebhookRequest(
    createRequest(async () => ({ order_id: "BNB-TEST" })),
    {
      processNotification: async () => ({
        processed: false,
        stale: true,
      }),
    }
  );

  assert.equal(response.status, 200);
});

test("menolak request tanpa fungsi JSON", async () => {
  const response = await handleMidtransWebhookRequest(null, {
    processNotification: async () => {
      assert.fail("Processor tidak boleh dipanggil");
    },
  });

  assert.equal(response.status, 400);
  assert.equal(
    (await response.json()).error.code,
    "INVALID_REQUEST"
  );
});

test("mengembalikan 400 jika body JSON tidak valid", async () => {
  let processorCalled = false;

  const response = await handleMidtransWebhookRequest(
    createRequest(async () => {
      throw new SyntaxError("Invalid JSON");
    }),
    {
      processNotification: async () => {
        processorCalled = true;
      },
    }
  );

  assert.equal(response.status, 400);
  assert.equal(
    (await response.json()).error.code,
    "INVALID_JSON"
  );
  assert.equal(processorCalled, false);
});

test("mengembalikan 400 untuk error webhook non-retryable", async () => {
  const response = await handleMidtransWebhookRequest(
    createRequest(async () => ({})),
    {
      processNotification: async () => {
        throw createServiceError({
          code: "INVALID_NOTIFICATION_PAYLOAD",
          status: 400,
          retryable: false,
        });
      },
    }
  );

  assert.equal(response.status, 400);
  assert.equal(
    (await response.json()).error.code,
    "INVALID_NOTIFICATION_PAYLOAD"
  );
});

test("mengembalikan 503 untuk error webhook retryable", async () => {
  const response = await handleMidtransWebhookRequest(
    createRequest(async () => ({})),
    {
      processNotification: async () => {
        throw createServiceError({
          code: "MIDTRANS_STATUS_UNAVAILABLE",
          status: 503,
          retryable: true,
        });
      },
    }
  );

  assert.equal(response.status, 503);
  assert.equal(
    (await response.json()).error.code,
    "MIDTRANS_STATUS_UNAVAILABLE"
  );
});

test("mengembalikan 500 untuk error konfigurasi server", async () => {
  const response = await handleMidtransWebhookRequest(
    createRequest(async () => ({})),
    {
      processNotification: async () => {
        throw createServiceError({
          code: "MIDTRANS_SIGNATURE_CONFIG_ERROR",
          status: 500,
          retryable: false,
        });
      },
    }
  );

  assert.equal(response.status, 500);
});

test("mengembalikan 503 untuk error yang tidak dikenal", async () => {
  const response = await handleMidtransWebhookRequest(
    createRequest(async () => ({})),
    {
      processNotification: async () => {
        throw new Error("Internal database details");
      },
    }
  );

  assert.equal(response.status, 503);

  const body = await response.json();

  assert.equal(
    body.error.code,
    "MIDTRANS_WEBHOOK_PROCESSING_FAILED"
  );

  assert.equal(
    body.error.message.includes("Internal database details"),
    false
  );
});

test("tidak membocorkan pesan internal dari service", async () => {
  const response = await handleMidtransWebhookRequest(
    createRequest(async () => ({})),
    {
      processNotification: async () => {
        throw createServiceError({
          code: "INVALID_NOTIFICATION_SIGNATURE",
          status: 400,
        });
      },
    }
  );

  const body = await response.json();

  assert.equal(
    body.error.message.includes("Internal test error"),
    false
  );
});
