import test from "node:test";
import assert from "node:assert/strict";

import {
  cancelMidtransTransaction,
  requestMidtransRefund,
  MidtransTransactionActionError,
} from "../lib/server/payment/midtrans-transaction-action-client.js";

const env = {
  MIDTRANS_ENVIRONMENT: "sandbox",
  MIDTRANS_SERVER_KEY: "sandbox-server-key",
};

function createResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

function createFetch(payload, status = 200) {
  const calls = [];

  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return createResponse(payload, status);
  };

  return { fetchImpl, calls };
}

function assertActionError(promise, code, properties = {}) {
  return assert.rejects(promise, (error) => {
    assert.ok(error instanceof MidtransTransactionActionError);
    assert.equal(error.code, code);

    for (const [key, value] of Object.entries(properties)) {
      assert.equal(error[key], value);
    }

    return true;
  });
}

test("mengirim full refund ke endpoint Midtrans Sandbox", async () => {
  const providerResponse = {
    status_code: "200",
    status_message: "Success, refund request is approved",
    transaction_id: "txn-123",
    transaction_status: "refund",
    refund_key: "BNB-REFUND-123",
  };

  const { fetchImpl, calls } = createFetch(providerResponse);

  const result = await requestMidtransRefund(
    "txn-123",
    {
      refundKey: "BNB-REFUND-123",
      reason: "Late promotion payment",
    },
    { env, fetchImpl }
  );

  assert.deepEqual(result, providerResponse);
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    "https://api.sandbox.midtrans.com/v2/txn-123/refund"
  );
});

test("menggunakan refund key yang stabil dan tidak mengirim nominal parsial", async () => {
  const { fetchImpl, calls } = createFetch({
    status_code: "200",
  });

  await requestMidtransRefund(
    "txn-123",
    {
      refundKey: "BNB-REFUND-123",
      reason: "Late promotion payment",
    },
    { env, fetchImpl }
  );

  const requestBody = JSON.parse(calls[0].options.body);

  assert.deepEqual(requestBody, {
    refund_key: "BNB-REFUND-123",
    reason: "Late promotion payment",
  });

  assert.equal(
    Object.hasOwn(requestBody, "amount"),
    false
  );
});

test("menggunakan Basic Authentication dengan Server Key", async () => {
  const { fetchImpl, calls } = createFetch({
    status_code: "200",
  });

  await requestMidtransRefund(
    "txn-123",
    {
      refundKey: "BNB-REFUND-123",
      reason: "Late payment",
    },
    { env, fetchImpl }
  );

  const expected = Buffer.from(
    "sandbox-server-key:",
    "utf8"
  ).toString("base64");

  assert.equal(
    calls[0].options.headers.Authorization,
    `Basic ${expected}`
  );
});

test("tidak mengirim Server Key melalui URL atau body", async () => {
  const { fetchImpl, calls } = createFetch({
    status_code: "200",
  });

  await requestMidtransRefund(
    "txn-123",
    {
      refundKey: "BNB-REFUND-123",
      reason: "Late payment",
    },
    { env, fetchImpl }
  );

  assert.equal(
    calls[0].url.includes("sandbox-server-key"),
    false
  );

  assert.equal(
    calls[0].options.body.includes("sandbox-server-key"),
    false
  );
});

test("menggunakan endpoint Production ketika environment production", async () => {
  const { fetchImpl, calls } = createFetch({
    status_code: "200",
  });

  await cancelMidtransTransaction(
    "txn-123",
    {
      env: {
        MIDTRANS_ENVIRONMENT: "production",
        MIDTRANS_SERVER_KEY: "production-server-key",
      },
      fetchImpl,
    }
  );

  assert.equal(
    calls[0].url,
    "https://api.midtrans.com/v2/txn-123/cancel"
  );
});

test("menolak environment Midtrans yang tidak dikenal", async () => {
  const { fetchImpl } = createFetch({
    status_code: "200",
  });

  await assertActionError(
    cancelMidtransTransaction("txn-123", {
      env: {
        MIDTRANS_ENVIRONMENT: "unknown",
        MIDTRANS_SERVER_KEY: "server-key",
      },
      fetchImpl,
    }),
    "INVALID_MIDTRANS_ENVIRONMENT"
  );
});

test("menolak Server Key yang belum dikonfigurasi", async () => {
  const { fetchImpl } = createFetch({
    status_code: "200",
  });

  await assertActionError(
    cancelMidtransTransaction("txn-123", {
      env: {
        MIDTRANS_ENVIRONMENT: "sandbox",
      },
      fetchImpl,
    }),
    "MIDTRANS_SERVER_KEY_MISSING"
  );
});

test("mengirim Cancel API tanpa request body", async () => {
  const { fetchImpl, calls } = createFetch({
    status_code: "200",
    transaction_status: "cancel",
  });

  const result = await cancelMidtransTransaction(
    "txn-123",
    { env, fetchImpl }
  );

  assert.equal(result.transaction_status, "cancel");
  assert.equal(
    calls[0].url,
    "https://api.sandbox.midtrans.com/v2/txn-123/cancel"
  );
  assert.equal(calls[0].options.method, "POST");
  assert.equal(
    Object.hasOwn(calls[0].options, "body"),
    false
  );
});

test("menerima respons Cancel API dengan status code 202", async () => {
  const { fetchImpl } = createFetch(
    {
      status_code: "202",
      transaction_status: "cancel",
    },
    202
  );

  const result = await cancelMidtransTransaction(
    "txn-123",
    { env, fetchImpl }
  );

  assert.equal(result.status_code, "202");
  assert.equal(result.transaction_status, "cancel");
});

test("menolak transaction identifier kosong", async () => {
  const { fetchImpl } = createFetch({
    status_code: "200",
  });

  await assertActionError(
    cancelMidtransTransaction("", {
      env,
      fetchImpl,
    }),
    "INVALID_TRANSACTION_IDENTIFIER"
  );
});

test("menolak transaction identifier dengan karakter tidak didukung", async () => {
  const { fetchImpl } = createFetch({
    status_code: "200",
  });

  await assertActionError(
    cancelMidtransTransaction("txn/123", {
      env,
      fetchImpl,
    }),
    "INVALID_TRANSACTION_IDENTIFIER"
  );
});

test("menolak transaction identifier yang terlalu panjang", async () => {
  const { fetchImpl } = createFetch({
    status_code: "200",
  });

  await assertActionError(
    cancelMidtransTransaction("a".repeat(129), {
      env,
      fetchImpl,
    }),
    "INVALID_TRANSACTION_IDENTIFIER"
  );
});

test("menolak refund key yang tidak valid", async () => {
  const { fetchImpl } = createFetch({
    status_code: "200",
  });

  await assertActionError(
    requestMidtransRefund(
      "txn-123",
      {
        refundKey: "invalid refund key",
        reason: "Late payment",
      },
      { env, fetchImpl }
    ),
    "INVALID_REFUND_KEY"
  );
});

test("menolak alasan refund kosong", async () => {
  const { fetchImpl } = createFetch({
    status_code: "200",
  });

  await assertActionError(
    requestMidtransRefund(
      "txn-123",
      {
        refundKey: "BNB-REFUND-123",
        reason: "   ",
      },
      { env, fetchImpl }
    ),
    "INVALID_REFUND_REASON"
  );
});

test("menolak timeout di luar batas", async () => {
  const { fetchImpl } = createFetch({
    status_code: "200",
  });

  await assertActionError(
    cancelMidtransTransaction("txn-123", {
      env,
      fetchImpl,
      timeoutMs: 100,
    }),
    "INVALID_TIMEOUT"
  );
});

test("menandai network error sebagai hasil transaksi yang belum diketahui", async () => {
  await assertActionError(
    cancelMidtransTransaction("txn-123", {
      env,
      fetchImpl: async () => {
        throw new Error("Network failure");
      },
    }),
    "MIDTRANS_ACTION_OUTCOME_UNKNOWN",
    {
      status: 503,
      retryable: true,
      outcomeUnknown: true,
    }
  );
});

test("menangani respons Midtrans bukan JSON sebagai hasil yang belum diketahui", async () => {
  const fetchImpl = async () =>
    new Response("invalid response", {
      status: 200,
    });

  await assertActionError(
    requestMidtransRefund(
      "txn-123",
      {
        refundKey: "BNB-REFUND-123",
        reason: "Late payment",
      },
      { env, fetchImpl }
    ),
    "MIDTRANS_INVALID_RESPONSE",
    {
      status: 503,
      retryable: true,
      outcomeUnknown: true,
    }
  );
});

test("menangani duplicate refund key untuk rekonsiliasi", async () => {
  const { fetchImpl } = createFetch(
    {
      status_code: "406",
      status_message: "Duplicate refund ID",
    },
    406
  );

  await assertActionError(
    requestMidtransRefund(
      "txn-123",
      {
        refundKey: "BNB-REFUND-123",
        reason: "Late payment",
      },
      { env, fetchImpl }
    ),
    "MIDTRANS_DUPLICATE_REFUND_KEY",
    {
      status: 503,
      retryable: true,
      outcomeUnknown: true,
    }
  );
});

test("menandai error provider 5xx sebagai retryable", async () => {
  const { fetchImpl } = createFetch(
    {
      status_code: "500",
      status_message: "Internal server error",
    },
    500
  );

  await assertActionError(
    cancelMidtransTransaction("txn-123", {
      env,
      fetchImpl,
    }),
    "MIDTRANS_CANCEL_REJECTED",
    {
      status: 503,
      retryable: true,
      outcomeUnknown: true,
    }
  );
});

test("memetakan penolakan Cancel API sebagai non-retryable", async () => {
  const { fetchImpl } = createFetch(
    {
      status_code: "412",
      status_message: "Merchant cannot modify the status",
    },
    412
  );

  await assertActionError(
    cancelMidtransTransaction("txn-123", {
      env,
      fetchImpl,
    }),
    "MIDTRANS_CANCEL_REJECTED",
    {
      status: 400,
      retryable: false,
    }
  );
});

test("tidak menerima respons provider tanpa status code sukses", async () => {
  const { fetchImpl } = createFetch({
    transaction_id: "txn-123",
  });

  await assertActionError(
    cancelMidtransTransaction("txn-123", {
      env,
      fetchImpl,
    }),
    "MIDTRANS_CANCEL_REJECTED",
    {
      status: 400,
      retryable: false,
    }
  );
});
