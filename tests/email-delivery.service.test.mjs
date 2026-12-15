
import test from "node:test";
import assert from "node:assert/strict";

import {
  processPendingEmailDeliveries,
  EmailDeliveryServiceError,
} from "../lib/server/notification/email-delivery.service.js";

const delivery = {
  delivery_id: "11111111-1111-4111-8111-111111111111",
  notification_id: "22222222-2222-4222-8222-222222222222",
  recipient_id: "33333333-3333-4333-8333-333333333333",
  recipient_email: "admin@example.com",
  title: "Pengajuan UMKM baru",
  body: "Ada pengajuan baru yang menunggu peninjauan.",
  event: "submission.created",
  lease_token: "44444444-4444-4444-8444-444444444444",
};

function createMockServiceClient(overrides = {}) {
  const calls = [];

  const handlers = {
    claim_notification_email_deliveries: async () => ({
      data: [delivery],
      error: null,
    }),

    complete_notification_email_delivery: async () => ({
      data: true,
      error: null,
    }),

    fail_notification_email_delivery: async () => ({
      data: "pending",
      error: null,
    }),

    ...overrides,
  };

  return {
    calls,

    async rpc(name, args) {
      calls.push({ name, args });

      const handler = handlers[name];

      if (typeof handler !== "function") {
        throw new Error(`Unexpected RPC: ${name}`);
      }

      return handler(args);
    },
  };
}

function createMockEmailAdapter(sendImplementation) {
  const calls = [];

  return {
    calls,

    async sendEmail(payload) {
      calls.push(payload);

      if (sendImplementation) {
        return sendImplementation(payload);
      }

      return {
        provider: "resend",
        messageId: "resend-message-123",
      };
    },
  };
}

// ============================================================
// INPUT VALIDATION
// ============================================================

test("processPendingEmailDeliveries rejects a missing service client", async () => {
  const adapter = createMockEmailAdapter();

  await assert.rejects(
    processPendingEmailDeliveries({
      emailAdapter: adapter,
    }),
    TypeError
  );
});

test("processPendingEmailDeliveries rejects an invalid RPC client", async () => {
  const adapter = createMockEmailAdapter();

  await assert.rejects(
    processPendingEmailDeliveries({
      serviceClient: {},
      emailAdapter: adapter,
    }),
    TypeError
  );
});

test("processPendingEmailDeliveries rejects a missing email adapter", async () => {
  const serviceClient = createMockServiceClient();

  await assert.rejects(
    processPendingEmailDeliveries({
      serviceClient,
    }),
    TypeError
  );
});

test("processPendingEmailDeliveries rejects an invalid batch size", async () => {
  const serviceClient = createMockServiceClient();
  const adapter = createMockEmailAdapter();

  await assert.rejects(
    processPendingEmailDeliveries({
      serviceClient,
      emailAdapter: adapter,
      batchSize: 0,
    }),
    (error) =>
      error instanceof EmailDeliveryServiceError &&
      error.code === "INVALID_EMAIL_DELIVERY_CONFIG" &&
      error.status === 400
  );

  assert.equal(serviceClient.calls.length, 0);
});

test("processPendingEmailDeliveries rejects an invalid lease duration", async () => {
  const serviceClient = createMockServiceClient();
  const adapter = createMockEmailAdapter();

  await assert.rejects(
    processPendingEmailDeliveries({
      serviceClient,
      emailAdapter: adapter,
      leaseSeconds: 10,
    }),
    (error) =>
      error instanceof EmailDeliveryServiceError &&
      error.code === "INVALID_EMAIL_DELIVERY_CONFIG"
  );
});

test("processPendingEmailDeliveries rejects an invalid maximum attempt count", async () => {
  const serviceClient = createMockServiceClient();
  const adapter = createMockEmailAdapter();

  await assert.rejects(
    processPendingEmailDeliveries({
      serviceClient,
      emailAdapter: adapter,
      maxAttempts: 0,
    }),
    (error) =>
      error instanceof EmailDeliveryServiceError &&
      error.code === "INVALID_EMAIL_DELIVERY_CONFIG"
  );
});

// ============================================================
// CLAIM EMAIL DELIVERIES
// ============================================================

test("processPendingEmailDeliveries claims and processes pending emails", async () => {
  const serviceClient = createMockServiceClient();
  const adapter = createMockEmailAdapter();

  const result = await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.deepEqual(result, {
    claimed: 1,
    delivered: 1,
    retryScheduled: 0,
    permanentlyFailed: 0,
    leaseLost: 0,
    errors: [],
  });

  assert.equal(serviceClient.calls.length, 2);

  assert.equal(
    serviceClient.calls[0].name,
    "claim_notification_email_deliveries"
  );

  assert.deepEqual(serviceClient.calls[0].args, {
    p_batch_size: 10,
    p_lease_seconds: 120,
    p_max_attempts: 5,
  });

  assert.equal(
    serviceClient.calls[1].name,
    "complete_notification_email_delivery"
  );

  assert.deepEqual(serviceClient.calls[1].args, {
    p_delivery_id: delivery.delivery_id,
    p_lease_token: delivery.lease_token,
    p_provider_message_id: "resend-message-123",
  });
});

test("processPendingEmailDeliveries returns zero metrics when no emails are pending", async () => {
  const serviceClient = createMockServiceClient({
    claim_notification_email_deliveries: async () => ({
      data: [],
      error: null,
    }),
  });

  const adapter = createMockEmailAdapter();

  const result = await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.equal(result.claimed, 0);
  assert.equal(result.delivered, 0);
  assert.equal(result.retryScheduled, 0);
  assert.equal(result.errors.length, 0);

  assert.equal(serviceClient.calls.length, 1);
  assert.equal(adapter.calls.length, 0);
});

test("processPendingEmailDeliveries maps a claim RPC failure", async () => {
  const databaseError = {
    message: "Database unavailable",
  };

  const serviceClient = createMockServiceClient({
    claim_notification_email_deliveries: async () => ({
      data: null,
      error: databaseError,
    }),
  });

  const adapter = createMockEmailAdapter();

  await assert.rejects(
    processPendingEmailDeliveries({
      serviceClient,
      emailAdapter: adapter,
    }),
    (error) =>
      error instanceof EmailDeliveryServiceError &&
      error.code === "EMAIL_DELIVERY_CLAIM_FAILED" &&
      error.cause === databaseError
  );

  assert.equal(adapter.calls.length, 0);
});

test("processPendingEmailDeliveries rejects a malformed claim response", async () => {
  const serviceClient = createMockServiceClient({
    claim_notification_email_deliveries: async () => ({
      data: {},
      error: null,
    }),
  });

  const adapter = createMockEmailAdapter();

  await assert.rejects(
    processPendingEmailDeliveries({
      serviceClient,
      emailAdapter: adapter,
    }),
    (error) =>
      error instanceof EmailDeliveryServiceError &&
      error.code === "INVALID_CLAIM_RESPONSE"
  );

  assert.equal(adapter.calls.length, 0);
});

// ============================================================
// SUCCESSFUL EMAIL DELIVERY
// ============================================================

test("processPendingEmailDeliveries sends the expected recipient and idempotency key", async () => {
  const serviceClient = createMockServiceClient();
  const adapter = createMockEmailAdapter();

  await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.equal(adapter.calls.length, 1);

  const sentEmail = adapter.calls[0];

  assert.equal(sentEmail.to, delivery.recipient_email);
  assert.equal(sentEmail.subject, delivery.title);
  assert.equal(sentEmail.text, delivery.body);

  assert.equal(
    sentEmail.idempotencyKey,
    `notification-delivery-${delivery.delivery_id}`
  );

  assert.deepEqual(sentEmail.tags, [
    {
      name: "event",
      value: "submission-created",
    },
  ]);
});

test("processPendingEmailDeliveries escapes HTML content before sending", async () => {
  const specialDelivery = {
    ...delivery,
    title: "<script>alert('x')</script>",
    body: "<img src=x>\nLine & next",
  };

  const serviceClient = createMockServiceClient({
    claim_notification_email_deliveries: async () => ({
      data: [specialDelivery],
      error: null,
    }),
  });

  const adapter = createMockEmailAdapter();

  await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  const html = adapter.calls[0].html;

  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.match(html, /&amp;/);
  assert.doesNotMatch(html, /<script>/);
});

// ============================================================
// RETRY AND PERMANENT FAILURE
// ============================================================

test("processPendingEmailDeliveries schedules retry for a retryable provider error", async () => {
  const providerError = Object.assign(
    new Error("Temporary provider failure\nplease retry"),
    {
      code: "EMAIL_PROVIDER_FAILED",
      retryable: true,
    }
  );

  const serviceClient = createMockServiceClient({
    fail_notification_email_delivery: async () => ({
      data: "pending",
      error: null,
    }),
  });

  const adapter = createMockEmailAdapter(async () => {
    throw providerError;
  });

  const result = await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.equal(result.claimed, 1);
  assert.equal(result.delivered, 0);
  assert.equal(result.retryScheduled, 1);
  assert.equal(result.permanentlyFailed, 0);

  const failureCall = serviceClient.calls.find(
    (call) =>
      call.name === "fail_notification_email_delivery"
  );

  assert.ok(failureCall);
  assert.equal(failureCall.args.p_delivery_id, delivery.delivery_id);
  assert.equal(failureCall.args.p_lease_token, delivery.lease_token);
  assert.equal(failureCall.args.p_retryable, true);
  assert.equal(failureCall.args.p_max_attempts, 5);

  assert.equal(
    failureCall.args.p_error.includes("\n"),
    false
  );
});

test("processPendingEmailDeliveries marks non-retryable provider errors as permanently failed", async () => {
  const providerError = Object.assign(
    new Error("Invalid recipient"),
    {
      code: "EMAIL_PROVIDER_FAILED",
      retryable: false,
    }
  );

  const serviceClient = createMockServiceClient({
    fail_notification_email_delivery: async () => ({
      data: "failed",
      error: null,
    }),
  });

  const adapter = createMockEmailAdapter(async () => {
    throw providerError;
  });

  const result = await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.equal(result.retryScheduled, 0);
  assert.equal(result.permanentlyFailed, 1);
  assert.equal(result.leaseLost, 0);
});

test("processPendingEmailDeliveries records a failure when the failure RPC returns an error", async () => {
  const providerError = new Error("Provider unavailable");
  const databaseError = {
    message: "Failure update denied",
  };

  const serviceClient = createMockServiceClient({
    fail_notification_email_delivery: async () => ({
      data: null,
      error: databaseError,
    }),
  });

  const adapter = createMockEmailAdapter(async () => {
    throw providerError;
  });

  const result = await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.equal(result.claimed, 1);
  assert.equal(result.retryScheduled, 0);
  assert.equal(result.errors.length, 2);

  assert.equal(
    result.errors[1].code,
    "EMAIL_DELIVERY_FAILURE_UPDATE_FAILED"
  );
});

test("processPendingEmailDeliveries records an unknown failure RPC response", async () => {
  const serviceClient = createMockServiceClient({
    fail_notification_email_delivery: async () => ({
      data: "unknown",
      error: null,
    }),
  });

  const adapter = createMockEmailAdapter(async () => {
    throw new Error("Provider unavailable");
  });

  const result = await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.equal(result.errors.length, 2);
  assert.equal(
    result.errors[1].code,
    "INVALID_FAILURE_RESPONSE"
  );
});

// ============================================================
// COMPLETION AND LEASE HANDLING
// ============================================================

test("processPendingEmailDeliveries detects a lost lease when completion returns false", async () => {
  const serviceClient = createMockServiceClient({
    complete_notification_email_delivery: async () => ({
      data: false,
      error: null,
    }),
  });

  const adapter = createMockEmailAdapter();

  const result = await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.equal(result.delivered, 0);
  assert.equal(result.leaseLost, 1);

  assert.equal(
    serviceClient.calls.some(
      (call) =>
        call.name === "fail_notification_email_delivery"
    ),
    false
  );
});

test("processPendingEmailDeliveries handles a completion RPC error", async () => {
  const databaseError = {
    message: "Completion update failed",
  };

  const serviceClient = createMockServiceClient({
    complete_notification_email_delivery: async () => ({
      data: null,
      error: databaseError,
    }),
  });

  const adapter = createMockEmailAdapter();

  const result = await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.equal(result.delivered, 0);
  assert.equal(result.leaseLost, 1);

  assert.equal(
    result.errors[0].code,
    "EMAIL_DELIVERY_COMPLETION_FAILED"
  );

  assert.equal(
    serviceClient.calls.some(
      (call) =>
        call.name === "fail_notification_email_delivery"
    ),
    false
  );
});

test("processPendingEmailDeliveries records malformed claimed delivery rows", async () => {
  const invalidDelivery = {
    ...delivery,
    recipient_email: "",
  };

  const serviceClient = createMockServiceClient({
    claim_notification_email_deliveries: async () => ({
      data: [invalidDelivery],
      error: null,
    }),
  });

  const adapter = createMockEmailAdapter();

  const result = await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.equal(result.claimed, 1);
  assert.equal(result.delivered, 0);
  assert.equal(result.errors.length, 1);
  assert.equal(
    result.errors[0].code,
    "INVALID_DELIVERY_ROW"
  );

  assert.equal(adapter.calls.length, 0);
});


test("processPendingEmailDeliveries reuses the same idempotency key after completion failure and lease renewal", async () => {
  const firstDelivery = {
    ...delivery,
    lease_token: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  };

  const secondDelivery = {
    ...delivery,
    lease_token: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  };

  let claimCount = 0;
  let completionCount = 0;

  const serviceClient = createMockServiceClient({
    claim_notification_email_deliveries: async () => {
      const claimed =
        claimCount === 0 ? firstDelivery : secondDelivery;

      claimCount += 1;

      return {
        data: [claimed],
        error: null,
      };
    },

    complete_notification_email_delivery: async () => {
      completionCount += 1;

      if (completionCount === 1) {
        return {
          data: null,
          error: { message: "Temporary database failure" },
        };
      }

      return {
        data: true,
        error: null,
      };
    },
  });

  const adapter = createMockEmailAdapter();

  // Simulasi pertama: provider menerima email, tetapi completion gagal.
  const firstResult = await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.equal(firstResult.delivered, 0);
  assert.equal(firstResult.leaseLost, 1);

  // Simulasi kedua: lease sudah kedaluwarsa dan delivery diambil ulang.
  const secondResult = await processPendingEmailDeliveries({
    serviceClient,
    emailAdapter: adapter,
  });

  assert.equal(secondResult.delivered, 1);
  assert.equal(secondResult.leaseLost, 0);

  assert.equal(adapter.calls.length, 2);

  const firstEmail = adapter.calls[0];
  const secondEmail = adapter.calls[1];

  // Delivery ID tetap sama, sehingga idempotency key tidak berubah.
  assert.equal(
    firstEmail.idempotencyKey,
    secondEmail.idempotencyKey
  );

  assert.equal(
    firstEmail.idempotencyKey,
    `notification-delivery-${delivery.delivery_id}`
  );

  // Lease token berubah setelah delivery diambil ulang.
  assert.notEqual(
    firstDelivery.lease_token,
    secondDelivery.lease_token
  );

  // Kedua pengiriman memakai payload yang sama.
  assert.equal(firstEmail.to, secondEmail.to);
  assert.equal(firstEmail.subject, secondEmail.subject);
  assert.equal(firstEmail.text, secondEmail.text);
  assert.equal(firstEmail.html, secondEmail.html);
});
