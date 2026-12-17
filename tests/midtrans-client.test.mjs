
import test from "node:test";
import assert from "node:assert/strict";

import {
  createSnapTransaction,
  MidtransClientError,
} from "../lib/server/payment/midtrans-client.js";

const SANDBOX_ENV = {
  MIDTRANS_ENVIRONMENT: "sandbox",
  MIDTRANS_SERVER_KEY: "SB-Mid-server-test",
};

const PRODUCTION_ENV = {
  MIDTRANS_ENVIRONMENT: "production",
  MIDTRANS_SERVER_KEY: "Mid-server-test",
};

const VALID_INPUT = {
  orderId: "PROMO-TEST-001",
  idempotencyKey: "BNB-INV-TEST-001",
  grossAmount: 50000,
  itemDetails: [
    {
      id: "package-basic",
      price: 50000,
      quantity: 1,
      name: "Paket Basic",
    },
  ],
  customerDetails: {
    first_name: "Alyssa",
    last_name: "Kurniawan",
    email: "user@example.com",
    phone: "081234567890",
  },
};

function createMockResponse({
  ok = true,
  status = 201,
  body = {
    token: "snap-token-test",
    redirect_url:
      "https://app.sandbox.midtrans.com/snap/v2/vtweb/snap-token-test",
  },
} = {}) {
  return {
    ok,
    status,
    json: async () => body,
  };
}

function createMockFetch(response = createMockResponse()) {
  const calls = [];

  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return response;
  };

  return { fetchImpl, calls };
}

function assertMidtransError(error, code, status = 400) {
  assert.ok(error instanceof MidtransClientError);
  assert.equal(error.code, code);
  assert.equal(error.status, status);

  return true;
}

test("membuat transaksi Snap menggunakan endpoint Sandbox", async () => {
  const { fetchImpl, calls } = createMockFetch();

  const result = await createSnapTransaction(VALID_INPUT, {
    env: SANDBOX_ENV,
    fetchImpl,
  });

  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    "https://app.sandbox.midtrans.com/snap/v1/transactions"
  );
  assert.equal(calls[0].options.method, "POST");
  assert.equal(result.orderId, VALID_INPUT.orderId);
  assert.equal(result.token, "snap-token-test");
  assert.equal(
    result.redirectUrl,
    "https://app.sandbox.midtrans.com/snap/v2/vtweb/snap-token-test"
  );
  assert.equal(result.environment, "sandbox");
});

test("menggunakan Basic Authentication dengan Server Key", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await createSnapTransaction(VALID_INPUT, {
    env: SANDBOX_ENV,
    fetchImpl,
  });

  const authorization = calls[0].options.headers.Authorization;

  const expectedAuthorization =
    `Basic ${Buffer.from(
      `${SANDBOX_ENV.MIDTRANS_SERVER_KEY}:`
    ).toString("base64")}`;

  assert.equal(authorization, expectedAuthorization);
});

test("tidak mengirim Server Key di request body", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await createSnapTransaction(VALID_INPUT, {
    env: SANDBOX_ENV,
    fetchImpl,
  });

  const body = JSON.parse(calls[0].options.body);

  assert.equal(
    JSON.stringify(body).includes(
      SANDBOX_ENV.MIDTRANS_SERVER_KEY
    ),
    false
  );
});

test("mengirim Idempotency-Key pada request Midtrans", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await createSnapTransaction(VALID_INPUT, {
    env: SANDBOX_ENV,
    fetchImpl,
  });

  assert.equal(
    calls[0].options.headers["Idempotency-Key"],
    "BNB-INV-TEST-001"
  );
});

test("mengirim transaksi dengan nominal dan order ID yang benar", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await createSnapTransaction(VALID_INPUT, {
    env: SANDBOX_ENV,
    fetchImpl,
  });

  const body = JSON.parse(calls[0].options.body);

  assert.deepEqual(body.transaction_details, {
    order_id: "PROMO-TEST-001",
    gross_amount: 50000,
  });
});

test("mengirim item details yang telah divalidasi", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await createSnapTransaction(VALID_INPUT, {
    env: SANDBOX_ENV,
    fetchImpl,
  });

  const body = JSON.parse(calls[0].options.body);

  assert.deepEqual(body.item_details, [
    {
      id: "package-basic",
      price: 50000,
      quantity: 1,
      name: "Paket Basic",
    },
  ]);
});

test("mengirim customer details yang telah dinormalisasi", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await createSnapTransaction(VALID_INPUT, {
    env: SANDBOX_ENV,
    fetchImpl,
  });

  const body = JSON.parse(calls[0].options.body);

  assert.deepEqual(body.customer_details, {
    first_name: "Alyssa",
    last_name: "Kurniawan",
    email: "user@example.com",
    phone: "081234567890",
  });
});

test("mempertahankan halaman Snap tujuh hari tanpa menimpa expiry channel pembayaran", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await createSnapTransaction(VALID_INPUT, {
    env: SANDBOX_ENV,
    fetchImpl,
  });

  const body = JSON.parse(calls[0].options.body);

  assert.equal(Object.hasOwn(body, "expiry"), false);
  assert.deepEqual(body.page_expiry, {
    duration: 7 * 24 * 60,
    unit: "minute",
  });
});

test("menggunakan sisa deadline invoice sebagai masa berlaku halaman Snap", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await createSnapTransaction(
    { ...VALID_INPUT, pageExpiryMinutes: 240 },
    { env: SANDBOX_ENV, fetchImpl }
  );

  const body = JSON.parse(calls[0].options.body);
  assert.deepEqual(body.page_expiry, {
    duration: 240,
    unit: "minute",
  });
  assert.equal(Object.hasOwn(body, "expiry"), false);
});

test("mengirim callbacks finish dan error ke Snap", async () => {
  const { fetchImpl, calls } = createMockFetch();
  const returnUrl =
    "https://app.example.test/umkm/invoices/11111111-1111-4111-8111-111111111111";

  await createSnapTransaction(
    {
      ...VALID_INPUT,
      callbacks: {
        finish: returnUrl,
        error: returnUrl,
      },
    },
    {
      env: SANDBOX_ENV,
      fetchImpl,
    }
  );

  const body = JSON.parse(calls[0].options.body);

  assert.deepEqual(body.callbacks, {
    finish: returnUrl,
    error: returnUrl,
  });
});

test("menolak callback transaksi yang bukan URL valid", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      {
        ...VALID_INPUT,
        callbacks: { finish: "bukan-url" },
      },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_CALLBACKS")
  );

  assert.equal(calls.length, 0);
});

test("menolak callback transaksi dengan key tidak didukung", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      {
        ...VALID_INPUT,
        callbacks: {
          unfinish: "https://app.example.test/umkm/submissions",
        },
      },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_CALLBACKS")
  );

  assert.equal(calls.length, 0);
});

test("menolak callback transaksi yang melebihi batas panjang", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      {
        ...VALID_INPUT,
        callbacks: {
          finish: `https://app.example.test/${"a".repeat(250)}`,
        },
      },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_CALLBACKS")
  );

  assert.equal(calls.length, 0);
});

test("menggunakan endpoint Production ketika environment production", async () => {
  const response = createMockResponse({
    body: {
      token: "production-token",
      redirect_url:
        "https://app.midtrans.com/snap/v2/vtweb/production-token",
    },
  });

  const { fetchImpl, calls } = createMockFetch(response);

  const result = await createSnapTransaction(VALID_INPUT, {
    env: PRODUCTION_ENV,
    fetchImpl,
  });

  assert.equal(
    calls[0].url,
    "https://app.midtrans.com/snap/v1/transactions"
  );

  assert.equal(result.environment, "production");

  assert.equal(
    result.redirectUrl,
    "https://app.midtrans.com/snap/v2/vtweb/production-token"
  );
});

test("menolak environment Midtrans yang tidak dikenal", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(VALID_INPUT, {
      env: {
        MIDTRANS_ENVIRONMENT: "development",
        MIDTRANS_SERVER_KEY: "test",
      },
      fetchImpl,
    }),
    (error) =>
      assertMidtransError(error, "MIDTRANS_CONFIG_ERROR", 500)
  );

  assert.equal(calls.length, 0);
});

test("menolak Server Key yang belum dikonfigurasi", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(VALID_INPUT, {
      env: {
        MIDTRANS_ENVIRONMENT: "sandbox",
      },
      fetchImpl,
    }),
    (error) =>
      assertMidtransError(error, "MIDTRANS_CONFIG_ERROR", 500)
  );

  assert.equal(calls.length, 0);
});

test("menolak Idempotency-Key yang tidak tersedia", async () => {
  const { fetchImpl, calls } = createMockFetch();

  const input = { ...VALID_INPUT };
  delete input.idempotencyKey;

  await assert.rejects(
    createSnapTransaction(input, {
      env: SANDBOX_ENV,
      fetchImpl,
    }),
    (error) =>
      assertMidtransError(error, "INVALID_IDEMPOTENCY_KEY")
  );

  assert.equal(calls.length, 0);
});

test("menolak order ID yang kosong", async () => {
  const { fetchImpl } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      { ...VALID_INPUT, orderId: "" },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_ORDER_ID")
  );
});

test("menolak order ID yang lebih dari 50 karakter", async () => {
  const { fetchImpl } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      { ...VALID_INPUT, orderId: "A".repeat(51) },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_ORDER_ID")
  );
});

test("menolak order ID dengan karakter tidak didukung", async () => {
  const { fetchImpl } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      { ...VALID_INPUT, orderId: "PROMO/TEST/001" },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_ORDER_ID")
  );
});

test("menolak gross amount nol", async () => {
  const { fetchImpl } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      { ...VALID_INPUT, grossAmount: 0 },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_GROSS_AMOUNT")
  );
});

test("menolak gross amount berbentuk desimal", async () => {
  const { fetchImpl } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      { ...VALID_INPUT, grossAmount: 50000.5 },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_GROSS_AMOUNT")
  );
});

test("menolak gross amount yang bukan safe integer", async () => {
  const { fetchImpl } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      {
        ...VALID_INPUT,
        grossAmount: Number.MAX_SAFE_INTEGER + 1,
      },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_GROSS_AMOUNT")
  );
});

test("menolak item details jika total berbeda dari gross amount", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      {
        ...VALID_INPUT,
        itemDetails: [
          {
            id: "package-basic",
            price: 40000,
            quantity: 1,
            name: "Paket Basic",
          },
        ],
      },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "ITEM_TOTAL_MISMATCH")
  );

  assert.equal(calls.length, 0);
});

test("menolak item details dengan quantity tidak valid", async () => {
  const { fetchImpl } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      {
        ...VALID_INPUT,
        itemDetails: [
          {
            id: "package-basic",
            price: 50000,
            quantity: 0,
            name: "Paket Basic",
          },
        ],
      },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_ITEM_DETAILS")
  );
});

test("menolak customer details dengan tipe yang salah", async () => {
  const { fetchImpl } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      { ...VALID_INPUT, customerDetails: "invalid" },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) =>
      assertMidtransError(error, "INVALID_CUSTOMER_DETAILS")
  );
});

test("menolak masa berlaku halaman Snap di bawah lima menit", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      { ...VALID_INPUT, pageExpiryMinutes: 4 },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_PAGE_EXPIRY", 400)
  );

  assert.equal(calls.length, 0);
});

test("menolak masa berlaku halaman Snap yang melewati tujuh hari", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(
      { ...VALID_INPUT, pageExpiryMinutes: 7 * 24 * 60 + 1 },
      { env: SANDBOX_ENV, fetchImpl }
    ),
    (error) => assertMidtransError(error, "INVALID_PAGE_EXPIRY", 400)
  );

  assert.equal(calls.length, 0);
});

test("menolak timeout di luar batas yang diperbolehkan", async () => {
  const { fetchImpl, calls } = createMockFetch();

  await assert.rejects(
    createSnapTransaction(VALID_INPUT, {
      env: SANDBOX_ENV,
      fetchImpl,
      timeoutMs: 100,
    }),
    (error) => assertMidtransError(error, "INVALID_TIMEOUT", 500)
  );

  assert.equal(calls.length, 0);
});

test("menangani kegagalan network dengan outcome tidak diketahui", async () => {
  const fetchImpl = async () => {
    throw new Error("Connection timeout");
  };

  await assert.rejects(
    createSnapTransaction(VALID_INPUT, {
      env: SANDBOX_ENV,
      fetchImpl,
    }),
    (error) => {
      assert.ok(error instanceof MidtransClientError);
      assert.equal(error.code, "MIDTRANS_NETWORK_ERROR");
      assert.equal(error.status, 502);
      assert.equal(error.outcomeUnknown, true);
      return true;
    }
  );
});

test("menangani autentikasi Midtrans yang gagal", async () => {
  const { fetchImpl } = createMockFetch(
    createMockResponse({
      ok: false,
      status: 401,
      body: {
        error_messages: ["Access denied"],
      },
    })
  );

  await assert.rejects(
    createSnapTransaction(VALID_INPUT, {
      env: SANDBOX_ENV,
      fetchImpl,
    }),
    (error) => {
      assert.ok(error instanceof MidtransClientError);
      assert.equal(error.code, "MIDTRANS_AUTH_FAILED");
      assert.equal(error.providerStatus, 401);
      assert.equal(error.outcomeUnknown, false);
      return true;
    }
  );
});

test("menandai error server provider sebagai outcome tidak diketahui", async () => {
  const { fetchImpl } = createMockFetch(
    createMockResponse({
      ok: false,
      status: 500,
      body: {
        error_messages: ["Internal Server Error"],
      },
    })
  );

  await assert.rejects(
    createSnapTransaction(VALID_INPUT, {
      env: SANDBOX_ENV,
      fetchImpl,
    }),
    (error) => {
      assert.ok(error instanceof MidtransClientError);
      assert.equal(error.code, "MIDTRANS_REQUEST_FAILED");
      assert.equal(error.providerStatus, 500);
      assert.equal(error.outcomeUnknown, true);
      return true;
    }
  );
});

test("menangani respons HTTP 202 sebagai transaksi yang masih diproses", async () => {
  const { fetchImpl } = createMockFetch(
    createMockResponse({
      ok: true,
      status: 202,
      body: {},
    })
  );

  await assert.rejects(
    createSnapTransaction(VALID_INPUT, {
      env: SANDBOX_ENV,
      fetchImpl,
    }),
    (error) => {
      assert.ok(error instanceof MidtransClientError);
      assert.equal(error.code, "MIDTRANS_REQUEST_IN_PROGRESS");
      assert.equal(error.providerStatus, 202);
      assert.equal(error.outcomeUnknown, true);
      return true;
    }
  );
});

test("menangani respons Midtrans yang bukan JSON valid", async () => {
  const { fetchImpl } = createMockFetch({
    ok: true,
    status: 201,
    json: async () => {
      throw new Error("Invalid JSON");
    },
  });

  await assert.rejects(
    createSnapTransaction(VALID_INPUT, {
      env: SANDBOX_ENV,
      fetchImpl,
    }),
    (error) => {
      assert.ok(error instanceof MidtransClientError);
      assert.equal(error.code, "INVALID_MIDTRANS_RESPONSE");
      assert.equal(error.outcomeUnknown, true);
      return true;
    }
  );
});

test("menolak respons Midtrans tanpa Snap token", async () => {
  const { fetchImpl } = createMockFetch(
    createMockResponse({
      body: {
        redirect_url:
          "https://app.sandbox.midtrans.com/snap/v2/vtweb/test",
      },
    })
  );

  await assert.rejects(
    createSnapTransaction(VALID_INPUT, {
      env: SANDBOX_ENV,
      fetchImpl,
    }),
    (error) => {
      assert.ok(error instanceof MidtransClientError);
      assert.equal(error.code, "INVALID_MIDTRANS_RESPONSE");
      assert.equal(error.outcomeUnknown, true);
      return true;
    }
  );
});

test("menolak redirect URL dari host yang tidak dikenal", async () => {
  const { fetchImpl } = createMockFetch(
    createMockResponse({
      body: {
        token: "snap-token-test",
        redirect_url: "https://example.com/fake-payment",
      },
    })
  );

  await assert.rejects(
    createSnapTransaction(VALID_INPUT, {
      env: SANDBOX_ENV,
      fetchImpl,
    }),
    (error) => {
      assert.ok(error instanceof MidtransClientError);
      assert.equal(error.code, "INVALID_MIDTRANS_RESPONSE");
      assert.equal(error.outcomeUnknown, true);
      return true;
    }
  );
});

test("mengizinkan transaksi tanpa item details dan customer details", async () => {
  const { fetchImpl, calls } = createMockFetch();

  const input = {
    ...VALID_INPUT,
    orderId: "PROMO-TEST-002",
    itemDetails: undefined,
    customerDetails: undefined,
  };

  await createSnapTransaction(input, {
    env: SANDBOX_ENV,
    fetchImpl,
  });

  const body = JSON.parse(calls[0].options.body);

  assert.equal(Object.hasOwn(body, "item_details"), false);
  assert.equal(Object.hasOwn(body, "customer_details"), false);
});
