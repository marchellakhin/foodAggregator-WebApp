import test from "node:test";
import assert from "node:assert/strict";

import {
  handleCreateAdminPromotionInvoice,
  handleCreateUserPromotionPaymentAttempt,
  handleGetUserPromotionInvoice,
} from "../lib/server/payment/payment-route-handler.js";

import {
  PaymentCheckoutServiceError,
} from "../lib/server/payment/checkout.service.js";

import {
  SubmissionReadServiceError,
} from "../lib/server/submission/read.service.js";

const USER_ID =
  "11111111-1111-4111-8111-111111111111";

const SUBMISSION_ID =
  "22222222-2222-4222-8222-222222222222";

const INVOICE_ID =
  "33333333-3333-4333-8333-333333333333";

const NOW = new Date("2026-12-15T10:00:00.000Z");

const PAYMENT_URL =
  "https://app.sandbox.midtrans.com/snap/v2/vtweb/test-token";

function createInvoice(overrides = {}) {
  return {
    id: INVOICE_ID,
    submission_id: SUBMISSION_ID,
    provider: "midtrans",
    amount: 125000,
    currency: "IDR",
    payment_url: PAYMENT_URL,
    payment_status: "pending",
    issued_at: "2026-12-15T09:00:00.000Z",
    due_at: "2026-12-22T09:00:00.000Z",
    paid_at: null,
    expired_at: null,
    refund_status: "not_requested",
    refunded_at: null,
    created_at: "2026-12-15T09:00:00.000Z",
    updated_at: "2026-12-15T09:00:00.000Z",
    ...overrides,
  };
}

function createInvoiceClient({
  data = createInvoice(),
  error = null,
} = {}) {
  const calls = [];

  const client = {
    calls,

    from(table) {
      calls.push({
        method: "from",
        table,
      });

      const query = {
        select(columns) {
          calls.push({
            method: "select",
            columns,
          });

          return query;
        },

        eq(column, value) {
          calls.push({
            method: "eq",
            column,
            value,
          });

          return query;
        },

        order(column, options) {
          calls.push({
            method: "order",
            column,
            options,
          });

          return query;
        },

        limit(value) {
          calls.push({
            method: "limit",
            value,
          });

          return query;
        },

        async maybeSingle() {
          calls.push({
            method: "maybeSingle",
          });

          return {
            data,
            error,
          };
        },
      };

      return query;
    },
  };

  return client;
}

async function readResponse(response) {
  return {
    status: response.status,
    body: await response.json(),
  };
}

function createAuthError(code = "FORBIDDEN", status = 403) {
  const error = new Error(
    status === 401
      ? "Autentikasi diperlukan"
      : "Akses khusus Admin"
  );

  error.name = "AuthError";
  error.code = code;
  error.status = status;

  return error;
}

test("Admin dapat membuat invoice promosi", async () => {
  const supabaseClient = {};

  let contextCalled = false;
  let checkoutCalled = false;

  const result = {
    invoiceId: INVOICE_ID,
    submissionId: SUBMISSION_ID,
    provider: "midtrans",
    amount: 125000,
    currency: "IDR",
    paymentUrl: PAYMENT_URL,
    paymentStatus: "pending",
  };

  const response = await handleCreateAdminPromotionInvoice(
    SUBMISSION_ID,
    {
      getAdminContextImpl: async () => {
        contextCalled = true;

        return {
          supabaseClient,
          user: { id: USER_ID },
          role: "admin",
        };
      },

      createPromotionCheckoutImpl: async (input) => {
        checkoutCalled = true;

        assert.equal(input.supabaseClient, supabaseClient);
        assert.equal(input.submissionId, SUBMISSION_ID);

        return result;
      },
    }
  );

  const output = await readResponse(response);

  assert.equal(contextCalled, true);
  assert.equal(checkoutCalled, true);
  assert.equal(output.status, 200);
  assert.deepEqual(output.body.data, result);
});

test("meneruskan appBaseUrl dari request untuk callback Midtrans", async () => {
  let receivedAppBaseUrl = null;

  const response = await handleCreateAdminPromotionInvoice(
    SUBMISSION_ID,
    {
      request: {
        nextUrl: { origin: "https://BiteNByte.example.test" },
      },
      env: { NODE_ENV: "production" },
      getAdminContextImpl: async () => ({
        supabaseClient: {},
        user: { id: USER_ID },
        role: "admin",
      }),
      createPromotionCheckoutImpl: async (input) => {
        receivedAppBaseUrl = input.appBaseUrl;
        return {};
      },
    }
  );

  assert.equal(response.status, 200);
  assert.equal(receivedAppBaseUrl, "https://BiteNByte.example.test");
});

test("menolak pembuatan invoice ketika pengguna bukan Admin", async () => {
  let checkoutCalled = false;

  const response = await handleCreateAdminPromotionInvoice(
    SUBMISSION_ID,
    {
      getAdminContextImpl: async () => {
        throw createAuthError("FORBIDDEN", 403);
      },

      createPromotionCheckoutImpl: async () => {
        checkoutCalled = true;
      },
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 403);
  assert.equal(output.body.error.code, "FORBIDDEN");
  assert.equal(checkoutCalled, false);
});

test("menolak pembuatan invoice ketika belum login", async () => {
  const response = await handleCreateAdminPromotionInvoice(
    SUBMISSION_ID,
    {
      getAdminContextImpl: async () => {
        throw createAuthError("UNAUTHENTICATED", 401);
      },

      createPromotionCheckoutImpl: async () => {
        assert.fail("Checkout tidak boleh dipanggil");
      },
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 401);
  assert.equal(
    output.body.error.code,
    "UNAUTHENTICATED"
  );
});

test("memetakan checkout error menjadi HTTP error response", async () => {
  const response = await handleCreateAdminPromotionInvoice(
    SUBMISSION_ID,
    {
      getAdminContextImpl: async () => ({
        supabaseClient: {},
        user: { id: USER_ID },
        role: "admin",
      }),

      createPromotionCheckoutImpl: async () => {
        throw new PaymentCheckoutServiceError(
          "Pengajuan belum disetujui",
          {
            code: "SUBMISSION_NOT_READY_FOR_PAYMENT",
            status: 409,
          }
        );
      },
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 409);

  assert.equal(
    output.body.error.code,
    "SUBMISSION_NOT_READY_FOR_PAYMENT"
  );
});

test("User dapat membaca invoice miliknya sendiri", async () => {
  const supabaseClient = createInvoiceClient();

  let detailOptions;

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient,
        user: { id: USER_ID },
      }),

      getSubmissionDetailImpl: async (
        client,
        submissionId,
        options
      ) => {
        assert.equal(client, supabaseClient);
        assert.equal(submissionId, SUBMISSION_ID);

        detailOptions = options;

        return {
          id: SUBMISSION_ID,
          type: "promotion",
          status: "pending_payment",
        };
      },

      syncPendingInvoiceStatusImpl: async () => ({
        paymentStatus: "pending",
      }),
      now: NOW,
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 200);
  assert.equal(output.body.data.invoiceId, INVOICE_ID);
  assert.equal(output.body.data.amount, 125000);
  assert.equal(output.body.data.currency, "IDR");
  assert.equal(output.body.data.paymentUrl, PAYMENT_URL);

  assert.deepEqual(detailOptions, {
    applicantId: USER_ID,
    isAdmin: false,
  });

  const selectCall = supabaseClient.calls.find(
    (call) => call.method === "select"
  );

  assert.ok(selectCall.columns.includes("payment_status"));
  assert.ok(selectCall.columns.includes("payment_url"));

  assert.equal(
    selectCall.columns.includes("provider_payload"),
    false
  );

  assert.equal(
    selectCall.columns.includes("provider_invoice_id"),
    false
  );

  assert.equal(
    selectCall.columns.includes("external_reference"),
    false
  );
});

test("User lain tidak dapat membaca invoice milik pengguna lain", async () => {
  const supabaseClient = createInvoiceClient();

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient,
        user: { id: USER_ID },
      }),

      getSubmissionDetailImpl: async () => {
        throw new SubmissionReadServiceError(
          "Pengajuan tidak ditemukan",
          {
            code: "SUBMISSION_NOT_FOUND",
            status: 404,
          }
        );
      },

      now: NOW,
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 404);

  assert.equal(
    output.body.error.code,
    "SUBMISSION_NOT_FOUND"
  );

  assert.equal(
    supabaseClient.calls.length,
    0
  );
});

test("menolak pembacaan invoice ketika belum login", async () => {
  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => {
        throw createAuthError("UNAUTHENTICATED", 401);
      },
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 401);

  assert.equal(
    output.body.error.code,
    "UNAUTHENTICATED"
  );
});

test("menolak submission yang bukan pengajuan promosi", async () => {
  const supabaseClient = createInvoiceClient();

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient,
        user: { id: USER_ID },
      }),

      getSubmissionDetailImpl: async () => ({
        id: SUBMISSION_ID,
        type: "claim",
        status: "approved",
      }),

      now: NOW,
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 400);

  assert.equal(
    output.body.error.code,
    "INVALID_SUBMISSION_TYPE"
  );
});

test("mengembalikan 404 jika invoice belum diterbitkan", async () => {
  const supabaseClient = createInvoiceClient({
    data: null,
  });

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient,
        user: { id: USER_ID },
      }),

      getSubmissionDetailImpl: async () => ({
        id: SUBMISSION_ID,
        type: "promotion",
      }),

      now: NOW,
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 404);

  assert.equal(
    output.body.error.code,
    "INVOICE_NOT_FOUND"
  );
});

test("tidak menampilkan payment URL jika deadline telah lewat", async () => {
  const supabaseClient = createInvoiceClient({
    data: createInvoice({
      due_at: "2026-12-15T09:00:00.000Z",
    }),
  });

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient,
        user: { id: USER_ID },
      }),

      getSubmissionDetailImpl: async () => ({
        id: SUBMISSION_ID,
        type: "promotion",
      }),

      syncPendingInvoiceStatusImpl: async () => ({
        paymentStatus: "pending",
      }),
      now: NOW,
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 200);
  assert.equal(output.body.data.paymentUrl, null);
  assert.equal(output.body.data.paymentStatus, "pending");
});

test("tidak menampilkan payment URL untuk invoice paid", async () => {
  const supabaseClient = createInvoiceClient({
    data: createInvoice({
      payment_status: "paid",
      paid_at: "2026-12-15T09:30:00.000Z",
    }),
  });

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient,
        user: { id: USER_ID },
      }),

      getSubmissionDetailImpl: async () => ({
        id: SUBMISSION_ID,
        type: "promotion",
      }),

      now: NOW,
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 200);
  assert.equal(output.body.data.paymentStatus, "paid");
  assert.equal(output.body.data.paymentUrl, null);
});

test("memetakan error database ketika membaca invoice", async () => {
  const supabaseClient = createInvoiceClient({
    data: null,
    error: {
      code: "XX000",
      message: "Database unavailable",
    },
  });

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient,
        user: { id: USER_ID },
      }),

      getSubmissionDetailImpl: async () => ({
        id: SUBMISSION_ID,
        type: "promotion",
      }),

      now: NOW,
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 500);

  assert.equal(
    output.body.error.code,
    "INVOICE_LOOKUP_FAILED"
  );
});

test("tidak membocorkan metadata internal provider ke response User", async () => {
  const supabaseClient = createInvoiceClient();

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient,
        user: { id: USER_ID },
      }),

      getSubmissionDetailImpl: async () => ({
        id: SUBMISSION_ID,
        type: "promotion",
      }),

      syncPendingInvoiceStatusImpl: async () => ({
        paymentStatus: "pending",
      }),
      now: NOW,
    }
  );

  const output = await readResponse(response);

  const serialized = JSON.stringify(output.body.data);

  assert.equal(
    serialized.includes("provider_payload"),
    false
  );

  assert.equal(
    serialized.includes("external_reference"),
    false
  );

  assert.equal(
    serialized.includes("provider_invoice_id"),
    false
  );

  assert.equal(
    serialized.includes("refund_reference"),
    false
  );
});

function createSyncServiceClient({
  internalInvoice,
  refreshedInvoice,
  lookupError = null,
  refreshError = null,
}) {
  const calls = [];
  const responses = [
    { data: lookupError ? null : internalInvoice, error: lookupError },
    { data: refreshedInvoice, error: refreshError },
  ];
  let responseIndex = 0;

  return {
    calls,

    from(table) {
      const response = responses[responseIndex];
      responseIndex += 1;
      const query = {
        select(columns) {
          calls.push({ method: "from", table, columns });
          return query;
        },
        eq(column, value) {
          calls.push({ method: "eq", column, value });
          return query;
        },
        order(column, options) {
          calls.push({ method: "order", column, options });
          return query;
        },
        limit(value) {
          calls.push({ method: "limit", value });
          return query;
        },
        async maybeSingle() {
          return response;
        },
      };
      return query;
    },
  };
}

test("membaca invoice pending Midtrans memicu sinkronisasi status terbaru", async () => {
  const supabaseClient = createInvoiceClient();
  const serviceClient = createSyncServiceClient({
    internalInvoice: createInvoice({
      external_reference: "ORDER-123",
      transaction_id: "tx-123",
    }),
    refreshedInvoice: createInvoice({
      payment_status: "paid",
      paid_at: "2026-12-15T09:30:00.000Z",
      payment_url: null,
      external_reference: "ORDER-123",
      transaction_id: "tx-123",
    }),
  });
  let createServiceClientCalls = 0;
  let syncCalls = 0;

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient,
        user: { id: USER_ID },
      }),
      getSubmissionDetailImpl: async () => ({
        id: SUBMISSION_ID,
        type: "promotion",
      }),
      createServiceClientImpl: () => {
        createServiceClientCalls += 1;
        return serviceClient;
      },
      syncPendingInvoiceStatusImpl: async (invoice, options) => {
        syncCalls += 1;
        assert.equal(invoice.external_reference, "ORDER-123");
        assert.equal(invoice.transaction_id, "tx-123");
        assert.equal(options.serviceClient, serviceClient);
        return { paymentStatus: "paid" };
      },
      now: NOW,
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 200);
  assert.equal(output.body.data.paymentStatus, "paid");
  assert.equal(output.body.data.paymentUrl, null);
  assert.equal(output.body.data.paidAt, "2026-12-15T09:30:00.000Z");
  assert.equal(createServiceClientCalls, 1);
  assert.equal(syncCalls, 1);
  assert.equal(serviceClient.calls.length, 4);

  const serialized = JSON.stringify(output.body.data);
  assert.equal(serialized.includes("ORDER-123"), false);
  assert.equal(serialized.includes("tx-123"), false);
});

test("kegagalan sinkronisasi on-demand tidak menggagalkan pembacaan invoice", async () => {
  const supabaseClient = createInvoiceClient();
  const serviceClient = createSyncServiceClient({
    internalInvoice: createInvoice(),
    refreshedInvoice: createInvoice(),
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await handleGetUserPromotionInvoice(
      SUBMISSION_ID,
      {
        getUserContextImpl: async () => ({
          supabaseClient,
          user: { id: USER_ID },
        }),
        getSubmissionDetailImpl: async () => ({
          id: SUBMISSION_ID,
          type: "promotion",
        }),
        createServiceClientImpl: () => serviceClient,
        syncPendingInvoiceStatusImpl: async () => {
          const error = new Error("Midtrans unavailable");
          error.code = "MIDTRANS_STATUS_NETWORK_ERROR";
          throw error;
        },
        now: NOW,
      }
    );

    const output = await readResponse(response);

    assert.equal(output.status, 200);
    assert.equal(output.body.data.paymentStatus, "pending");
    assert.equal(output.body.data.paymentUrl, PAYMENT_URL);
  } finally {
    console.error = originalError;
  }
});

test("invoice yang sudah paid tidak memicu sinkronisasi on-demand", async () => {
  const supabaseClient = createInvoiceClient({
    data: createInvoice({
      payment_status: "paid",
      paid_at: "2026-12-15T09:30:00.000Z",
    }),
  });
  let createServiceClientCalls = 0;

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient,
        user: { id: USER_ID },
      }),
      getSubmissionDetailImpl: async () => ({
        id: SUBMISSION_ID,
        type: "promotion",
      }),
      createServiceClientImpl: () => {
        createServiceClientCalls += 1;
        throw new Error("Tidak boleh membuat service client");
      },
      now: NOW,
    }
  );

  const output = await readResponse(response);

  assert.equal(output.status, 200);
  assert.equal(output.body.data.paymentStatus, "paid");
  assert.equal(createServiceClientCalls, 0);
});

test("User dapat membuat attempt baru setelah status attempt lama terverifikasi expired", async () => {
  const supabaseClient = {};
  const internalInvoice = createInvoice({
    external_reference: "ORDER-OLD",
    transaction_id: "tx-old",
    current_attempt_number: 1,
    current_attempt_status: "pending",
  });
  const refreshedInvoice = createInvoice({
    external_reference: "ORDER-OLD",
    transaction_id: "tx-old",
    payment_url: null,
    current_attempt_number: 1,
    current_attempt_status: "expired",
  });
  const serviceClient = createSyncServiceClient({
    internalInvoice,
    refreshedInvoice,
  });
  let syncCalled = false;
  let createAttemptInput = null;

  const response = await handleCreateUserPromotionPaymentAttempt(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient,
        user: { id: USER_ID },
      }),
      getSubmissionDetailImpl: async (_client, id, options) => {
        assert.equal(id, SUBMISSION_ID);
        assert.equal(options.applicantId, USER_ID);
        return { id: SUBMISSION_ID, type: "promotion" };
      },
      createServiceClientImpl: () => serviceClient,
      syncPendingInvoiceStatusImpl: async (invoice, options) => {
        syncCalled = true;
        assert.equal(invoice.external_reference, "ORDER-OLD");
        assert.equal(options.serviceClient, serviceClient);
        return { paymentStatus: "pending", attemptStatus: "expired" };
      },
      createPromotionPaymentAttemptImpl: async (input) => {
        createAttemptInput = input;
        return {
          invoiceId: INVOICE_ID,
          submissionId: SUBMISSION_ID,
          paymentStatus: "pending",
          attemptStatus: "pending",
          attemptNumber: 2,
          paymentUrl: PAYMENT_URL,
          dueAt: refreshedInvoice.due_at,
        };
      },
      request: new Request("https://BiteNByte.example.test/api/umkm/submissions/test/invoice", {
        method: "POST",
      }),
      now: NOW,
    }
  );

  const output = await readResponse(response);
  assert.equal(output.status, 201);
  assert.equal(output.body.data.attemptNumber, 2);
  assert.equal(output.body.data.paymentUrl, PAYMENT_URL);
  assert.equal(syncCalled, true);
  assert.equal(createAttemptInput.invoice.id, INVOICE_ID);
  assert.equal(createAttemptInput.serviceClient, serviceClient);
});


test("User tidak dapat membuat attempt baru jika sinkronisasi status Midtrans gagal", async () => {
  const serviceClient = createSyncServiceClient({
    internalInvoice: createInvoice({
      external_reference: "ORDER-OLD",
      current_attempt_number: 1,
      current_attempt_status: "pending",
    }),
    refreshedInvoice: createInvoice({
      external_reference: "ORDER-OLD",
      current_attempt_number: 1,
      current_attempt_status: "pending",
    }),
  });
  let createAttemptCalled = false;
  const originalError = console.error;
  console.error = () => {};

  try {
    const response = await handleCreateUserPromotionPaymentAttempt(
      SUBMISSION_ID,
      {
        getUserContextImpl: async () => ({
          supabaseClient: {},
          user: { id: USER_ID },
        }),
        getSubmissionDetailImpl: async () => ({
          id: SUBMISSION_ID,
          type: "promotion",
        }),
        createServiceClientImpl: () => serviceClient,
        syncPendingInvoiceStatusImpl: async () => {
          throw new Error("Midtrans status API unavailable");
        },
        createPromotionPaymentAttemptImpl: async () => {
          createAttemptCalled = true;
        },
        now: NOW,
      }
    );

    const output = await readResponse(response);
    assert.equal(output.status, 503);
    assert.equal(output.body.error.code, "PAYMENT_STATUS_RECONCILIATION_REQUIRED");
    assert.equal(createAttemptCalled, false);
  } finally {
    console.error = originalError;
  }
});

test("invoice menampilkan opsi percobaan pembayaran baru setelah attempt expired", async () => {
  const expiredInvoice = createInvoice({
    payment_url: null,
    current_attempt_number: 2,
    current_attempt_status: "expired",
  });

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient: createInvoiceClient({ data: expiredInvoice }),
        user: { id: USER_ID },
      }),
      getSubmissionDetailImpl: async () => ({
        id: SUBMISSION_ID,
        type: "promotion",
      }),
      createServiceClientImpl: () => {
        const error = new Error("Service role is not configured in test");
        error.code = "SERVICE_ROLE_CONFIG_INVALID";
        throw error;
      },
      now: NOW,
    }
  );

  const output = await readResponse(response);
  assert.equal(output.status, 200);
  assert.equal(output.body.data.paymentStatus, "pending");
  assert.equal(output.body.data.attemptStatus, "expired");
  assert.equal(output.body.data.canRetryPayment, true);
  assert.equal(output.body.data.paymentUrl, null);
});


test("invoice tidak menampilkan opsi percobaan baru jika sisa deadline kurang dari lima menit", async () => {
  const nearlyExpiredInvoice = createInvoice({
    payment_url: null,
    current_attempt_number: 2,
    current_attempt_status: "expired",
    due_at: "2026-12-15T10:04:00.000Z",
  });

  const response = await handleGetUserPromotionInvoice(
    SUBMISSION_ID,
    {
      getUserContextImpl: async () => ({
        supabaseClient: createInvoiceClient({ data: nearlyExpiredInvoice }),
        user: { id: USER_ID },
      }),
      getSubmissionDetailImpl: async () => ({
        id: SUBMISSION_ID,
        type: "promotion",
      }),
      createServiceClientImpl: () => {
        const error = new Error("Service role is not configured in test");
        error.code = "SERVICE_ROLE_CONFIG_INVALID";
        throw error;
      },
      now: NOW,
    }
  );

  const output = await readResponse(response);
  assert.equal(output.status, 200);
  assert.equal(output.body.data.attemptStatus, "expired");
  assert.equal(output.body.data.canRetryPayment, false);
});
