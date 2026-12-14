
import test from "node:test";
import assert from "node:assert/strict";

import {
  createResendEmailAdapter,
  EmailAdapterError,
} from "../lib/server/notification/email.adapter.js";

const sender = "Bite N Byte <noreply@example.com>";

const validEmail = {
  to: "admin@example.com",
  subject: "Pengajuan UMKM baru",
  text: "Ada pengajuan UMKM baru.",
  html: "<p>Ada pengajuan UMKM baru.</p>",
};

function createMockResend(sendImplementation) {
  const calls = [];

  const client = {
    emails: {
      async send(...args) {
        calls.push(args);

        if (sendImplementation) {
          return sendImplementation(...args);
        }

        return {
          data: { id: "resend-message-123" },
          error: null,
        };
      },
    },
  };

  return { client, calls };
}

function createAdapter(mock, overrides = {}) {
  return createResendEmailAdapter({
    from: sender,
    resendClient: mock.client,
    ...overrides,
  });
}

// ============================================================
// ADAPTER INITIALIZATION
// ============================================================

test("createResendEmailAdapter creates an adapter with an injected client", () => {
  const mock = createMockResend();
  const adapter = createAdapter(mock);

  assert.equal(typeof adapter.sendEmail, "function");
});

test("createResendEmailAdapter accepts a sender with a display name", () => {
  const mock = createMockResend();

  assert.doesNotThrow(() => {
    createResendEmailAdapter({
      from: "Bite N Byte <notifications@example.com>",
      resendClient: mock.client,
    });
  });
});

test("createResendEmailAdapter rejects an invalid sender address", () => {
  const mock = createMockResend();

  assert.throws(
    () =>
      createResendEmailAdapter({
        from: "invalid-sender",
        resendClient: mock.client,
      }),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "INVALID_EMAIL_SENDER" &&
      error.status === 400 &&
      error.retryable === false
  );
});

test("createResendEmailAdapter rejects missing provider credentials", () => {
  assert.throws(
    () =>
      createResendEmailAdapter({
        from: sender,
        apiKey: "",
      }),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "EMAIL_PROVIDER_NOT_CONFIGURED" &&
      error.status === 503 &&
      error.retryable === false
  );
});

// ============================================================
// SUCCESSFUL EMAIL DELIVERY
// ============================================================

test("sendEmail sends a valid email and returns the provider message ID", async () => {
  const mock = createMockResend();
  const adapter = createAdapter(mock);

  const result = await adapter.sendEmail(validEmail);

  assert.deepEqual(result, {
    provider: "resend",
    messageId: "resend-message-123",
  });

  assert.equal(mock.calls.length, 1);

  const [payload, options] = mock.calls[0];

  assert.equal(payload.from, sender);
  assert.deepEqual(payload.to, ["admin@example.com"]);
  assert.equal(payload.subject, validEmail.subject);
  assert.equal(payload.text, validEmail.text);
  assert.equal(payload.html, validEmail.html);
  assert.equal(options, undefined);
});

test("sendEmail normalizes multiple recipients", async () => {
  const mock = createMockResend();
  const adapter = createAdapter(mock);

  await adapter.sendEmail({
    ...validEmail,
    to: [
      "admin@example.com",
      "second-admin@example.com",
    ],
  });

  const [payload] = mock.calls[0];

  assert.deepEqual(payload.to, [
    "admin@example.com",
    "second-admin@example.com",
  ]);
});

test("sendEmail forwards idempotency key and tags to Resend", async () => {
  const mock = createMockResend();
  const adapter = createAdapter(mock);

  await adapter.sendEmail({
    ...validEmail,
    idempotencyKey: "notification-delivery-123",
    tags: [
      {
        name: "event",
        value: "submission-created",
      },
    ],
  });

  const [payload, options] = mock.calls[0];

  assert.deepEqual(options, {
    idempotencyKey: "notification-delivery-123",
  });

  assert.deepEqual(payload.tags, [
    {
      name: "event",
      value: "submission-created",
    },
  ]);
});

test("sendEmail forwards reply-to address", async () => {
  const mock = createMockResend();
  const adapter = createAdapter(mock);

  await adapter.sendEmail({
    ...validEmail,
    replyTo: "support@example.com",
  });

  const [payload] = mock.calls[0];

  assert.equal(payload.replyTo, "support@example.com");
});

// ============================================================
// INPUT VALIDATION
// ============================================================

test("sendEmail rejects an invalid recipient address", async () => {
  const mock = createMockResend();
  const adapter = createAdapter(mock);

  await assert.rejects(
    adapter.sendEmail({
      ...validEmail,
      to: "invalid-email",
    }),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "INVALID_EMAIL_RECIPIENT" &&
      error.status === 400 &&
      error.retryable === false
  );

  assert.equal(mock.calls.length, 0);
});

test("sendEmail rejects an empty recipient list", async () => {
  const mock = createMockResend();
  const adapter = createAdapter(mock);

  await assert.rejects(
    adapter.sendEmail({
      ...validEmail,
      to: [],
    }),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "INVALID_EMAIL_RECIPIENT"
  );

  assert.equal(mock.calls.length, 0);
});

test("sendEmail rejects a missing subject", async () => {
  const mock = createMockResend();
  const adapter = createAdapter(mock);

  await assert.rejects(
    adapter.sendEmail({
      ...validEmail,
      subject: "",
    }),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "INVALID_EMAIL_INPUT" &&
      error.retryable === false
  );

  assert.equal(mock.calls.length, 0);
});

test("sendEmail rejects email content without HTML or plain text", async () => {
  const mock = createMockResend();
  const adapter = createAdapter(mock);

  await assert.rejects(
    adapter.sendEmail({
      to: validEmail.to,
      subject: validEmail.subject,
    }),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "INVALID_EMAIL_CONTENT" &&
      error.retryable === false
  );

  assert.equal(mock.calls.length, 0);
});

test("sendEmail rejects tags that are not an array", async () => {
  const mock = createMockResend();
  const adapter = createAdapter(mock);

  await assert.rejects(
    adapter.sendEmail({
      ...validEmail,
      tags: "submission-created",
    }),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "INVALID_EMAIL_TAGS"
  );

  assert.equal(mock.calls.length, 0);
});

test("sendEmail rejects an idempotency key longer than 256 characters", async () => {
  const mock = createMockResend();
  const adapter = createAdapter(mock);

  await assert.rejects(
    adapter.sendEmail({
      ...validEmail,
      idempotencyKey: "a".repeat(257),
    }),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "INVALID_IDEMPOTENCY_KEY" &&
      error.retryable === false
  );

  assert.equal(mock.calls.length, 0);
});

// ============================================================
// PROVIDER ERROR HANDLING
// ============================================================

test("sendEmail maps a thrown provider rate-limit error as retryable", async () => {
  const providerError = Object.assign(
    new Error("Too many requests"),
    {
      statusCode: 429,
    }
  );

  const mock = createMockResend(async () => {
    throw providerError;
  });

  const adapter = createAdapter(mock);

  await assert.rejects(
    adapter.sendEmail(validEmail),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "EMAIL_PROVIDER_FAILED" &&
      error.status === 429 &&
      error.retryable === true &&
      error.cause === providerError
  );
});

test("sendEmail maps a returned provider validation error as non-retryable", async () => {
  const providerError = {
    message: "Invalid recipient",
    statusCode: 400,
  };

  const mock = createMockResend(async () => ({
    data: null,
    error: providerError,
  }));

  const adapter = createAdapter(mock);

  await assert.rejects(
    adapter.sendEmail(validEmail),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "EMAIL_PROVIDER_FAILED" &&
      error.status === 400 &&
      error.retryable === false &&
      error.cause === providerError
  );
});

test("sendEmail treats an invalid idempotency request as non-retryable", async () => {
  const providerError = {
    message: "invalid_idempotency_key",
    statusCode: 400,
  };

  const mock = createMockResend(async () => ({
    data: null,
    error: providerError,
  }));

  const adapter = createAdapter(mock);

  await assert.rejects(
    adapter.sendEmail({
      ...validEmail,
      idempotencyKey: "notification-delivery-123",
    }),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "EMAIL_PROVIDER_FAILED" &&
      error.retryable === false
  );
});

test("sendEmail rejects a provider response without a message ID", async () => {
  const mock = createMockResend(async () => ({
    data: {},
    error: null,
  }));

  const adapter = createAdapter(mock);

  await assert.rejects(
    adapter.sendEmail(validEmail),
    (error) =>
      error instanceof EmailAdapterError &&
      error.code === "EMAIL_PROVIDER_INVALID_RESPONSE" &&
      error.retryable === true
  );
});
