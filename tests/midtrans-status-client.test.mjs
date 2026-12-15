
import test from "node:test";
import assert from "node:assert/strict";

import {
  getMidtransTransactionStatus,
  MidtransStatusClientError,
} from "../lib/server/payment/midtrans-status-client.js";

const ENV = {
  MIDTRANS_ENVIRONMENT: "sandbox",
  MIDTRANS_SERVER_KEY: "server-key-test",
};

const TRANSACTION_ID =
  "57d5293c-e65f-4a29-95e4-5959c3fa335b";

function createResponse(
  body,
  {
    status = 200,
    ok = status >= 200 && status < 300,
  } = {}
) {
  return {
    status,
    ok,

    async text() {
      return JSON.stringify(body);
    },
  };
}

function createFetchMock(response) {
  const calls = [];

  const implementation = async (url, options) => {
    calls.push({ url, options });
    return response;
  };

  return {
    calls,
    implementation,
  };
}

test("mengambil status transaksi dari endpoint Sandbox", async () => {
  const providerResponse = {
    status_code: "200",
    order_id: "BNB-PROMO-11111111",
    transaction_id: TRANSACTION_ID,
    transaction_status: "settlement",
    gross_amount: "125000.00",
    currency: "IDR",
    merchant_id: "G123456789",
    fraud_status: "accept",
  };

  const fetchMock = createFetchMock(
    createResponse(providerResponse)
  );

  const result = await getMidtransTransactionStatus(
    TRANSACTION_ID,
    {
      env: ENV,
      fetchImpl: fetchMock.implementation,
    }
  );

  assert.deepEqual(result, providerResponse);
  assert.equal(fetchMock.calls.length, 1);

  assert.equal(
    fetchMock.calls[0].url,
    `https://api.sandbox.midtrans.com/v2/${TRANSACTION_ID}/status`
  );
});

test("menggunakan endpoint Production saat environment production", async () => {
  const fetchMock = createFetchMock(
    createResponse({
      status_code: "200",
      transaction_id: TRANSACTION_ID,
    })
  );

  await getMidtransTransactionStatus(
    TRANSACTION_ID,
    {
      env: {
        MIDTRANS_ENVIRONMENT: "production",
        MIDTRANS_SERVER_KEY: "production-server-key",
      },
      fetchImpl: fetchMock.implementation,
    }
  );

  assert.equal(
    fetchMock.calls[0].url,
    `https://api.midtrans.com/v2/${TRANSACTION_ID}/status`
  );
});

test("menggunakan Basic Authentication dengan Server Key", async () => {
  const fetchMock = createFetchMock(
    createResponse({
      status_code: "200",
      transaction_id: TRANSACTION_ID,
    })
  );

  await getMidtransTransactionStatus(
    TRANSACTION_ID,
    {
      env: ENV,
      fetchImpl: fetchMock.implementation,
    }
  );

  const expectedCredentials = Buffer.from(
    "server-key-test:"
  ).toString("base64");

  assert.equal(
    fetchMock.calls[0].options.headers.Authorization,
    `Basic ${expectedCredentials}`
  );
});

test("tidak mengirim Server Key melalui URL atau request body", async () => {
  const fetchMock = createFetchMock(
    createResponse({
      status_code: "200",
      transaction_id: TRANSACTION_ID,
    })
  );

  await getMidtransTransactionStatus(
    TRANSACTION_ID,
    {
      env: ENV,
      fetchImpl: fetchMock.implementation,
    }
  );

  const call = fetchMock.calls[0];

  assert.equal(
    call.url.includes("server-key-test"),
    false
  );

  assert.equal(
    Object.hasOwn(call.options, "body"),
    false
  );
});

test("menggunakan HTTP GET dan cache no-store", async () => {
  const fetchMock = createFetchMock(
    createResponse({
      status_code: "200",
      transaction_id: TRANSACTION_ID,
    })
  );

  await getMidtransTransactionStatus(
    TRANSACTION_ID,
    {
      env: ENV,
      fetchImpl: fetchMock.implementation,
    }
  );

  assert.equal(
    fetchMock.calls[0].options.method,
    "GET"
  );

  assert.equal(
    fetchMock.calls[0].options.cache,
    "no-store"
  );

  assert.equal(
    fetchMock.calls[0].options.headers.Accept,
    "application/json"
  );
});

test("menolak identifier kosong sebelum request", async () => {
  const fetchMock = createFetchMock(
    createResponse({})
  );

  await assert.rejects(
    getMidtransTransactionStatus(
      "",
      {
        env: ENV,
        fetchImpl: fetchMock.implementation,
      }
    ),
    (error) => {
      assert.ok(error instanceof MidtransStatusClientError);
      assert.equal(
        error.code,
        "INVALID_TRANSACTION_IDENTIFIER"
      );
      assert.equal(error.status, 400);
      return true;
    }
  );

  assert.equal(fetchMock.calls.length, 0);
});

test("menolak identifier dengan spasi atau karakter tidak didukung", async () => {
  const fetchMock = createFetchMock(
    createResponse({})
  );

  for (const identifier of [
    " transaction-123",
    "transaction 123",
    "transaction#123",
    "transaction/123",
    "transaction?123",
  ]) {
    await assert.rejects(
      getMidtransTransactionStatus(
        identifier,
        {
          env: ENV,
          fetchImpl: fetchMock.implementation,
        }
      ),
      (error) =>
        error.code === "INVALID_TRANSACTION_IDENTIFIER"
    );
  }

  assert.equal(fetchMock.calls.length, 0);
});

test("menolak identifier yang terlalu panjang", async () => {
  const fetchMock = createFetchMock(
    createResponse({})
  );

  await assert.rejects(
    getMidtransTransactionStatus(
      "a".repeat(129),
      {
        env: ENV,
        fetchImpl: fetchMock.implementation,
      }
    ),
    (error) =>
      error.code === "INVALID_TRANSACTION_IDENTIFIER"
  );

  assert.equal(fetchMock.calls.length, 0);
});

test("menolak environment Midtrans yang tidak dikenal", async () => {
  const fetchMock = createFetchMock(
    createResponse({})
  );

  await assert.rejects(
    getMidtransTransactionStatus(
      TRANSACTION_ID,
      {
        env: {
          MIDTRANS_ENVIRONMENT: "staging",
          MIDTRANS_SERVER_KEY: "server-key-test",
        },
        fetchImpl: fetchMock.implementation,
      }
    ),
    (error) => {
      assert.equal(error.code, "MIDTRANS_CONFIG_ERROR");
      assert.equal(error.status, 500);
      return true;
    }
  );

  assert.equal(fetchMock.calls.length, 0);
});

test("menolak Server Key yang belum dikonfigurasi", async () => {
  const fetchMock = createFetchMock(
    createResponse({})
  );

  await assert.rejects(
    getMidtransTransactionStatus(
      TRANSACTION_ID,
      {
        env: {
          MIDTRANS_ENVIRONMENT: "sandbox",
          MIDTRANS_SERVER_KEY: "",
        },
        fetchImpl: fetchMock.implementation,
      }
    ),
    (error) => {
      assert.equal(error.code, "MIDTRANS_CONFIG_ERROR");
      assert.equal(error.status, 500);
      return true;
    }
  );

  assert.equal(fetchMock.calls.length, 0);
});

test("menolak timeout di luar batas yang diperbolehkan", async () => {
  const fetchMock = createFetchMock(
    createResponse({})
  );

  for (const timeoutMs of [0, 999, 60_001, 1.5]) {
    await assert.rejects(
      getMidtransTransactionStatus(
        TRANSACTION_ID,
        {
          env: ENV,
          fetchImpl: fetchMock.implementation,
          timeoutMs,
        }
      ),
      (error) =>
        error.code === "INVALID_TIMEOUT"
    );
  }

  assert.equal(fetchMock.calls.length, 0);
});

test("menolak Fetch API yang tidak tersedia", async () => {
  await assert.rejects(
    getMidtransTransactionStatus(
      TRANSACTION_ID,
      {
        env: ENV,
        fetchImpl: null,
      }
    ),
    (error) => {
      assert.equal(
        error.code,
        "HTTP_CLIENT_UNAVAILABLE"
      );
      assert.equal(error.status, 500);
      return true;
    }
  );
});

test("menangani network error sebagai hasil status yang belum diketahui", async () => {
  const fetchImpl = async () => {
    throw new Error("Connection timeout");
  };

  await assert.rejects(
    getMidtransTransactionStatus(
      TRANSACTION_ID,
      {
        env: ENV,
        fetchImpl,
      }
    ),
    (error) => {
      assert.ok(error instanceof MidtransStatusClientError);
      assert.equal(
        error.code,
        "MIDTRANS_STATUS_NETWORK_ERROR"
      );
      assert.equal(error.status, 503);
      assert.equal(error.retryable, true);
      assert.equal(error.outcomeUnknown, true);
      return true;
    }
  );
});

test("menangani transaksi yang belum ditemukan sebagai retryable", async () => {
  const fetchMock = createFetchMock(
    createResponse(
      {
        status_code: "404",
        status_message: "The requested resource is not found",
      },
      {
        status: 404,
      }
    )
  );

  await assert.rejects(
    getMidtransTransactionStatus(
      TRANSACTION_ID,
      {
        env: ENV,
        fetchImpl: fetchMock.implementation,
      }
    ),
    (error) => {
      assert.equal(
        error.code,
        "MIDTRANS_TRANSACTION_NOT_FOUND"
      );
      assert.equal(error.status, 503);
      assert.equal(error.providerStatus, 404);
      assert.equal(error.retryable, true);
      return true;
    }
  );
});

test("menangani kegagalan autentikasi Status API", async () => {
  const fetchMock = createFetchMock(
    createResponse(
      {
        status_code: "401",
        status_message: "Access denied",
      },
      {
        status: 401,
      }
    )
  );

  await assert.rejects(
    getMidtransTransactionStatus(
      TRANSACTION_ID,
      {
        env: ENV,
        fetchImpl: fetchMock.implementation,
      }
    ),
    (error) => {
      assert.equal(
        error.code,
        "MIDTRANS_STATUS_AUTH_FAILED"
      );
      assert.equal(error.providerStatus, 401);
      assert.equal(error.retryable, true);
      return true;
    }
  );
});

test("menandai provider server error sebagai retryable", async () => {
  const fetchMock = createFetchMock(
    createResponse(
      {
        status_message: "Internal Server Error",
      },
      {
        status: 500,
      }
    )
  );

  await assert.rejects(
    getMidtransTransactionStatus(
      TRANSACTION_ID,
      {
        env: ENV,
        fetchImpl: fetchMock.implementation,
      }
    ),
    (error) => {
      assert.equal(
        error.code,
        "MIDTRANS_STATUS_REQUEST_FAILED"
      );
      assert.equal(error.status, 503);
      assert.equal(error.providerStatus, 500);
      assert.equal(error.retryable, true);
      return true;
    }
  );
});

test("menandai provider client error sebagai non-retryable", async () => {
  const fetchMock = createFetchMock(
    createResponse(
      {
        status_message: "Bad Request",
      },
      {
        status: 400,
      }
    )
  );

  await assert.rejects(
    getMidtransTransactionStatus(
      TRANSACTION_ID,
      {
        env: ENV,
        fetchImpl: fetchMock.implementation,
      }
    ),
    (error) => {
      assert.equal(
        error.code,
        "MIDTRANS_STATUS_REQUEST_FAILED"
      );
      assert.equal(error.status, 502);
      assert.equal(error.providerStatus, 400);
      assert.equal(error.retryable, false);
      return true;
    }
  );
});

test("menolak respons sukses yang bukan JSON valid", async () => {
  const fetchImpl = async () => ({
    status: 200,
    ok: true,
    async text() {
      return "<html>Not JSON</html>";
    },
  });

  await assert.rejects(
    getMidtransTransactionStatus(
      TRANSACTION_ID,
      {
        env: ENV,
        fetchImpl,
      }
    ),
    (error) => {
      assert.equal(
        error.code,
        "MIDTRANS_INVALID_STATUS_RESPONSE"
      );
      assert.equal(error.retryable, true);
      return true;
    }
  );
});

test("menolak respons sukses dengan JSON array", async () => {
  const fetchMock = createFetchMock(
    createResponse([
      {
        status_code: "200",
      },
    ])
  );

  await assert.rejects(
    getMidtransTransactionStatus(
      TRANSACTION_ID,
      {
        env: ENV,
        fetchImpl: fetchMock.implementation,
      }
    ),
    (error) => {
      assert.equal(
        error.code,
        "MIDTRANS_INVALID_STATUS_RESPONSE"
      );
      return true;
    }
  );
});

test("mengembalikan status pending tanpa menganggap pembayaran berhasil", async () => {
  const providerResponse = {
    status_code: "200",
    order_id: "BNB-PROMO-11111111",
    transaction_id: TRANSACTION_ID,
    transaction_status: "pending",
    gross_amount: "125000.00",
    currency: "IDR",
    merchant_id: "G123456789",
  };

  const fetchMock = createFetchMock(
    createResponse(providerResponse)
  );

  const result = await getMidtransTransactionStatus(
    TRANSACTION_ID,
    {
      env: ENV,
      fetchImpl: fetchMock.implementation,
    }
  );

  assert.equal(result.transaction_status, "pending");
  assert.equal(result.order_id, providerResponse.order_id);
  assert.equal(result.merchant_id, "G123456789");
});
