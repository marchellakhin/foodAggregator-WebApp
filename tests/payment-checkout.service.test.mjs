import test from "node:test";
import assert from "node:assert/strict";

import {
  createPromotionCheckout,
  createPromotionPaymentAttempt,
  PaymentCheckoutServiceError,
} from "../lib/server/payment/checkout.service.js";

import {
  MidtransClientError,
} from "../lib/server/payment/midtrans-client.js";

const SUBMISSION_ID = "11111111-1111-4111-8111-111111111111";
const RESTAURANT_ID = "22222222-2222-4222-8222-222222222222";
const INVOICE_ID = "33333333-3333-4333-8333-333333333333";

const EXTERNAL_REFERENCE = `BNB-PROMO-${SUBMISSION_ID}`;
const PAYMENT_URL =
  "https://app.sandbox.midtrans.com/snap/v2/vtweb/snap-token-test";

const NOW = new Date("2026-12-15T10:00:00.000Z");

function createDatabaseClient({
  tables = {},
  rpcHandler = null,
  tableErrors = {},
} = {}) {
  const calls = [];

  function from(table) {
    const state = {
      filters: [],
      orders: [],
      limit: null,
    };

    function execute() {
      if (tableErrors[table]) {
        return {
          data: null,
          error: tableErrors[table],
          count: null,
        };
      }

      let rows = [...(tables[table] ?? [])];

      for (const filter of state.filters) {
        rows = rows.filter(
          (row) => row[filter.column] === filter.value
        );
      }

      for (const order of state.orders) {
        rows.sort((left, right) => {
          const a = left[order.column];
          const b = right[order.column];

          const comparison =
            String(a ?? "").localeCompare(String(b ?? ""));

          return order.ascending
            ? comparison
            : -comparison;
        });
      }

      const count = rows.length;

      if (state.limit !== null) {
        rows = rows.slice(0, state.limit);
      }

      return {
        data: rows,
        error: null,
        count,
      };
    }

    const query = {
      select(columns, options) {
        calls.push({
          table,
          method: "select",
          columns,
          options,
        });

        return query;
      },

      eq(column, value) {
        state.filters.push({ column, value });

        calls.push({
          table,
          method: "eq",
          column,
          value,
        });

        return query;
      },

      order(column, options = {}) {
        state.orders.push({
          column,
          ascending: options.ascending !== false,
        });

        calls.push({
          table,
          method: "order",
          column,
          options,
        });

        return query;
      },

      limit(value) {
        state.limit = value;

        calls.push({
          table,
          method: "limit",
          value,
        });

        return query;
      },

      async maybeSingle() {
        const result = execute();

        return {
          ...result,
          data: result.data?.[0] ?? null,
        };
      },

      then(resolve, reject) {
        return Promise.resolve(execute()).then(
          resolve,
          reject
        );
      },
    };

    return query;
  }

  return {
    calls,
    records: tables,

    from,

    async rpc(name, args) {
      calls.push({
        method: "rpc",
        name,
        args,
      });

      if (!rpcHandler) {
        return {
          data: null,
          error: {
            code: "42883",
            message: "RPC not configured",
          },
        };
      }

      return rpcHandler(name, args);
    },
  };
}

function createSubmission({
  status = "approved",
  submissionType = "promotion",
} = {}) {
  return {
    id: SUBMISSION_ID,
    restaurant_id: RESTAURANT_ID,
    submission_type: submissionType,
    status,
    submitted_at: "2026-12-10T10:00:00.000Z",
    created_at: "2026-12-10T10:00:00.000Z",
    updated_at: "2026-12-10T10:00:00.000Z",
    restaurant: {
      id: RESTAURANT_ID,
      name: "DEMO Bakery",
      address: "Semarang",
      image_url: null,
    },
  };
}

function createPromotionDetails({
  priceAmount = 125000,
  currency = "IDR",
} = {}) {
  return {
    submission_id: SUBMISSION_ID,
    package_id: "44444444-4444-4444-8444-444444444444",
    package_name_snapshot: "Paket Basic",
    package_price_snapshot: priceAmount,
    package_currency_snapshot: currency,
    package_duration_days_snapshot: 7,
    package_terms_snapshot: "Paket promosi tujuh hari",
    promotion_title: "Promo Bakery",
    promotion_description: "Diskon produk bakery",
    starts_at: "2027-01-10T00:00:00.000Z",
  };
}

function createInvoice({
  paymentStatus = "pending",
  paymentUrl = PAYMENT_URL,
  providerInvoiceId = "snap-token-existing",
  amount = 125000,
  currency = "IDR",
  provider = "midtrans",
} = {}) {
  return {
    id: INVOICE_ID,
    submission_id: SUBMISSION_ID,
    provider,
    provider_invoice_id: providerInvoiceId,
    external_reference: EXTERNAL_REFERENCE,
    amount,
    currency,
    payment_url: paymentUrl,
    payment_status: paymentStatus,
    issued_at: "2026-12-15T10:00:00.000Z",
    due_at: "2026-12-22T10:00:00.000Z",
    paid_at:
      paymentStatus === "paid"
        ? "2026-12-15T11:00:00.000Z"
        : null,
    expired_at: null,
    refund_status: "not_requested",
    refunded_at: null,
    provider_payload: {},
    created_at: "2026-12-15T10:00:00.000Z",
    updated_at: "2026-12-15T10:00:00.000Z",
  };
}

function createRpcInvoice(args) {
  return {
    invoiceId: INVOICE_ID,
    submissionId: args.p_submission_id,
    provider: args.p_provider,
    amount: 125000,
    currency: "IDR",
    paymentUrl: args.p_payment_url,
    paymentStatus: "pending",
    issuedAt: "2026-12-15T10:00:00.000Z",
    dueAt: "2026-12-22T10:00:00.000Z",
  };
}

function createClients({
  submission = createSubmission(),
  promotionDetails = createPromotionDetails(),
  invoices = [],
  rpcHandler = null,
  serviceErrors = {},
} = {}) {
  const sessionClient = createDatabaseClient({
    tables: {
      umkm_submissions: [submission],
      promotion_submission_details: [promotionDetails],
      submission_reviews: [],
    },
    rpcHandler,
  });

  const serviceClient = createDatabaseClient({
    tables: {
      payment_invoices: invoices,
    },
    tableErrors: serviceErrors,
  });

  return {
    sessionClient,
    serviceClient,
  };
}

function createSnapMock() {
  const calls = [];

  const implementation = async (input) => {
    calls.push(input);

    return {
      orderId: input.orderId,
      token: "snap-token-generated",
      redirectUrl: PAYMENT_URL,
      environment: "sandbox",
    };
  };

  return {
    calls,
    implementation,
  };
}

function assertCheckoutError(error, code, status) {
  assert.ok(error instanceof PaymentCheckoutServiceError);
  assert.equal(error.code, code);

  if (status !== undefined) {
    assert.equal(error.status, status);
  }

  return true;
}

test("membuat checkout dan menerbitkan invoice untuk submission approved", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    rpcHandler: async (name, args) => {
      assert.equal(
        name,
        "issue_umkm_promotion_invoice"
      );

      return {
        data: createRpcInvoice(args),
        error: null,
      };
    },
  });

  const result = await createPromotionCheckout({
    supabaseClient: sessionClient,
    serviceClient,
    submissionId: SUBMISSION_ID,
    createSnapTransactionImpl: snap.implementation,
    now: NOW,
  });

  assert.equal(snap.calls.length, 1);

  assert.equal(
    result.invoiceId,
    INVOICE_ID
  );

  assert.equal(
    result.submissionId,
    SUBMISSION_ID
  );

  assert.equal(result.provider, "midtrans");
  assert.equal(result.amount, 125000);
  assert.equal(result.currency, "IDR");
  assert.equal(result.paymentUrl, PAYMENT_URL);
  assert.equal(result.paymentStatus, "pending");

  assert.equal(
    sessionClient.calls.filter(
      (call) => call.method === "rpc"
    ).length,
    1
  );
});

test("menggunakan harga snapshot dan bukan harga dari input pengguna", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    promotionDetails: createPromotionDetails({
      priceAmount: 175000,
    }),

    rpcHandler: async (name, args) => ({
      data: {
        ...createRpcInvoice(args),
        amount: 175000,
      },
      error: null,
    }),
  });

  await createPromotionCheckout({
    supabaseClient: sessionClient,
    serviceClient,
    submissionId: SUBMISSION_ID,
    createSnapTransactionImpl: snap.implementation,
    now: NOW,
  });

  assert.equal(
    snap.calls[0].grossAmount,
    175000
  );
});

test("menggunakan external reference yang konsisten untuk order dan idempotency key", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    rpcHandler: async (name, args) => ({
      data: createRpcInvoice(args),
      error: null,
    }),
  });

  await createPromotionCheckout({
    supabaseClient: sessionClient,
    serviceClient,
    submissionId: SUBMISSION_ID,
    createSnapTransactionImpl: snap.implementation,
    now: NOW,
  });

  assert.equal(
    snap.calls[0].orderId,
    EXTERNAL_REFERENCE
  );

  assert.equal(
    snap.calls[0].idempotencyKey,
    EXTERNAL_REFERENCE
  );

  const rpcCall = sessionClient.calls.find(
    (call) => call.method === "rpc"
  );

  assert.equal(
    rpcCall.args.p_external_reference,
    EXTERNAL_REFERENCE
  );

  assert.equal(
    rpcCall.args.p_provider_invoice_id,
    "snap-token-generated"
  );

  assert.equal(
    rpcCall.args.p_payment_url,
    PAYMENT_URL
  );

  assert.equal(
    Object.hasOwn(rpcCall.args, "p_amount"),
    false
  );
});

test("mengirim callback kembali ke halaman invoice Bite N Byte", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    rpcHandler: async (name, args) => ({
      data: createRpcInvoice(args),
      error: null,
    }),
  });

  await createPromotionCheckout({
    supabaseClient: sessionClient,
    serviceClient,
    submissionId: SUBMISSION_ID,
    createSnapTransactionImpl: snap.implementation,
    appBaseUrl: "https://BiteNByte.example.test",
    now: NOW,
  });

  const expectedReturnUrl =
    `https://BiteNByte.example.test/umkm/invoices/${SUBMISSION_ID}`;

  assert.deepEqual(snap.calls[0].callbacks, {
    finish: expectedReturnUrl,
    error: expectedReturnUrl,
  });
});

test("menolak checkout jika URL kembali ke aplikasi tidak tersedia", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    rpcHandler: async (name, args) => ({
      data: createRpcInvoice(args),
      error: null,
    }),
  });

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      appBaseUrl: "http://insecure.example.test",
      env: { NODE_ENV: "production" },
      now: NOW,
    }),
    (error) =>
      assertCheckoutError(
        error,
        "PAYMENT_REDIRECT_URL_UNAVAILABLE",
        500
      )
  );

  assert.equal(snap.calls.length, 0);
});

test("menolak submission ID yang tidak valid sebelum mengakses database", async () => {
  const { sessionClient, serviceClient } = createClients();

  const snap = createSnapMock();

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: "not-a-uuid",
      createSnapTransactionImpl: snap.implementation,
      now: NOW,
    }),
    (error) =>
      assertCheckoutError(
        error,
        "INVALID_SUBMISSION_ID",
        400
      )
  );

  assert.equal(sessionClient.calls.length, 0);
  assert.equal(serviceClient.calls.length, 0);
  assert.equal(snap.calls.length, 0);
});

test("menolak submission yang belum disetujui Admin", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    submission: createSubmission({
      status: "pending_approval",
    }),
  });

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      now: NOW,
    }),
    (error) =>
      assertCheckoutError(
        error,
        "SUBMISSION_NOT_READY_FOR_PAYMENT",
        409
      )
  );

  assert.equal(snap.calls.length, 0);

  assert.equal(
    sessionClient.calls.filter(
      (call) => call.method === "rpc"
    ).length,
    0
  );
});

test("mengembalikan invoice pending yang sudah tersedia tanpa membuat transaksi baru", async () => {
  const snap = createSnapMock();

  const existingInvoice = createInvoice();

  const { sessionClient, serviceClient } = createClients({
    submission: createSubmission({
      status: "pending_payment",
    }),
    invoices: [existingInvoice],
  });

  const result = await createPromotionCheckout({
    supabaseClient: sessionClient,
    serviceClient,
    submissionId: SUBMISSION_ID,
    createSnapTransactionImpl: snap.implementation,
    now: NOW,
  });

  assert.equal(result.invoiceId, INVOICE_ID);
  assert.equal(result.paymentStatus, "pending");
  assert.equal(result.paymentUrl, PAYMENT_URL);

  assert.equal(snap.calls.length, 0);

  assert.equal(
    sessionClient.calls.filter(
      (call) => call.method === "rpc"
    ).length,
    0
  );
});

test("invoice paid tidak membuat checkout baru", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    submission: createSubmission({
      status: "pending_payment",
    }),
    invoices: [
      createInvoice({
        paymentStatus: "paid",
      }),
    ],
  });

  const result = await createPromotionCheckout({
    supabaseClient: sessionClient,
    serviceClient,
    submissionId: SUBMISSION_ID,
    createSnapTransactionImpl: snap.implementation,
    now: NOW,
  });

  assert.equal(result.paymentStatus, "paid");
  assert.equal(result.paymentUrl, null);
  assert.equal(snap.calls.length, 0);
});

test("menolak invoice pending yang sudah melewati deadline", async () => {
  const snap = createSnapMock();

  const expiredDeadlineInvoice = {
    ...createInvoice(),
    due_at: "2026-12-15T09:00:00.000Z",
  };

  const { sessionClient, serviceClient } = createClients({
    submission: createSubmission({
      status: "pending_payment",
    }),
    invoices: [expiredDeadlineInvoice],
  });

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      now: NOW,
    }),
    (error) =>
      assertCheckoutError(
        error,
        "INVOICE_DEADLINE_PASSED",
        409
      )
  );

  assert.equal(snap.calls.length, 0);
});

test("memerlukan rekonsiliasi untuk invoice pending tanpa checkout lengkap", async () => {
  const snap = createSnapMock();

  const incompleteInvoice = createInvoice({
    paymentUrl: null,
    providerInvoiceId: null,
  });

  const { sessionClient, serviceClient } = createClients({
    submission: createSubmission({
      status: "pending_payment",
    }),
    invoices: [incompleteInvoice],
  });

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      now: NOW,
    }),
    (error) => {
      assert.equal(
        error.code,
        "CHECKOUT_REQUIRES_RECONCILIATION"
      );

      assert.equal(
        error.requiresReconciliation,
        true
      );

      return true;
    }
  );

  assert.equal(snap.calls.length, 0);
});

test("menolak invoice yang provider-nya bukan Midtrans", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    submission: createSubmission({
      status: "pending_payment",
    }),
    invoices: [
      createInvoice({
        provider: "other-provider",
      }),
    ],
  });

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      now: NOW,
    }),
    (error) =>
      assertCheckoutError(
        error,
        "PAYMENT_PROVIDER_MISMATCH",
        409
      )
  );

  assert.equal(snap.calls.length, 0);
});

test("menolak invoice dengan nominal yang berbeda dari snapshot", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    submission: createSubmission({
      status: "pending_payment",
    }),
    invoices: [
      createInvoice({
        amount: 100000,
      }),
    ],
  });

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      now: NOW,
    }),
    (error) =>
      assertCheckoutError(
        error,
        "INVOICE_SNAPSHOT_MISMATCH",
        500
      )
  );

  assert.equal(snap.calls.length, 0);
});

test("menolak currency yang tidak didukung", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    promotionDetails: createPromotionDetails({
      currency: "USD",
    }),
  });

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      now: NOW,
    }),
    (error) =>
      assertCheckoutError(
        error,
        "UNSUPPORTED_CURRENCY",
        400
      )
  );

  assert.equal(snap.calls.length, 0);
});

test("menolak nominal snapshot yang tidak valid", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    promotionDetails: createPromotionDetails({
      priceAmount: 0,
    }),
  });

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      now: NOW,
    }),
    (error) =>
      assertCheckoutError(
        error,
        "INVALID_PROMOTION_AMOUNT",
        400
      )
  );

  assert.equal(snap.calls.length, 0);
});

test("menolak akses ketika session tidak dapat membaca submission", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    submission: null,
  });

  sessionClient.records.umkm_submissions = [];

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      now: NOW,
    }),
    (error) => {
      assert.equal(error.code, "SUBMISSION_NOT_FOUND");
      assert.equal(error.status, 404);
      return true;
    }
  );

  // Service-role client tidak boleh dipakai sebelum session
  // berhasil membaca submission melalui RLS.
  assert.equal(serviceClient.calls.length, 0);
  assert.equal(snap.calls.length, 0);
});

test("menghentikan checkout jika pembuatan Snap mengalami network error", async () => {
  const { sessionClient, serviceClient } = createClients();

  const snapImplementation = async () => {
    throw new MidtransClientError(
      "Network timeout",
      {
        code: "MIDTRANS_NETWORK_ERROR",
        status: 502,
        outcomeUnknown: true,
      }
    );
  };

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snapImplementation,
      now: NOW,
    }),
    (error) => {
      assert.equal(error.code, "PAYMENT_OUTCOME_UNKNOWN");
      assert.equal(error.outcomeUnknown, true);
      assert.equal(error.requiresReconciliation, true);
      assert.equal(
        error.externalReference,
        EXTERNAL_REFERENCE
      );
      return true;
    }
  );

  assert.equal(
    sessionClient.calls.filter(
      (call) => call.method === "rpc"
    ).length,
    0
  );
});

test("meneruskan kegagalan provider yang hasilnya diketahui", async () => {
  const { sessionClient, serviceClient } = createClients();

  const snapImplementation = async () => {
    throw new MidtransClientError(
      "Authentication failed",
      {
        code: "MIDTRANS_AUTH_FAILED",
        status: 502,
        outcomeUnknown: false,
      }
    );
  };

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snapImplementation,
      now: NOW,
    }),
    (error) => {
      assert.equal(error.code, "MIDTRANS_AUTH_FAILED");
      assert.equal(error.requiresReconciliation, false);
      return true;
    }
  );
});

test("mengembalikan invoice yang sudah tersimpan meskipun RPC kehilangan respons", async () => {
  const snap = createSnapMock();

  const persistedInvoice = createInvoice({
    providerInvoiceId: "snap-token-generated",
    paymentUrl: PAYMENT_URL,
  });

  const sharedInvoices = [];

  const sessionClient = createDatabaseClient({
    tables: {
      umkm_submissions: [createSubmission()],
      promotion_submission_details: [createPromotionDetails()],
      submission_reviews: [],
    },

    rpcHandler: async () => {
      sharedInvoices.push(persistedInvoice);

      return {
        data: null,
        error: {
          code: "XX000",
          message: "Connection interrupted after commit",
        },
      };
    },
  });

  const serviceClient = createDatabaseClient({
    tables: {
      payment_invoices: sharedInvoices,
    },
  });

  const result = await createPromotionCheckout({
    supabaseClient: sessionClient,
    serviceClient,
    submissionId: SUBMISSION_ID,
    createSnapTransactionImpl: snap.implementation,
    now: NOW,
  });

  assert.equal(result.invoiceId, INVOICE_ID);
  assert.equal(result.paymentStatus, "pending");
  assert.equal(result.paymentUrl, PAYMENT_URL);

  assert.equal(snap.calls.length, 1);
});

test("memerlukan rekonsiliasi jika RPC gagal dan invoice belum ditemukan", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    rpcHandler: async () => ({
      data: null,
      error: {
        code: "XX000",
        message: "Database error",
      },
    }),
  });

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      now: NOW,
    }),
    (error) => {
      assert.equal(
        error.code,
        "PROVIDER_TRANSACTION_REQUIRES_RECONCILIATION"
      );

      assert.equal(error.requiresReconciliation, true);

      assert.equal(
        error.externalReference,
        EXTERNAL_REFERENCE
      );

      return true;
    }
  );

  assert.equal(snap.calls.length, 1);
});

test("memetakan kegagalan pembacaan invoice database", async () => {
  const snap = createSnapMock();

  const { sessionClient, serviceClient } = createClients({
    serviceErrors: {
      payment_invoices: {
        code: "XX000",
        message: "Database unavailable",
      },
    },
  });

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      now: NOW,
    }),
    (error) => {
      assert.equal(error.code, "INVOICE_LOOKUP_FAILED");
      assert.equal(error.retryable, true);
      return true;
    }
  );

  assert.equal(snap.calls.length, 0);
});

test("menolak tanggal penerbitan invoice yang tidak valid", async () => {
  const { sessionClient, serviceClient } = createClients();

  const snap = createSnapMock();

  await assert.rejects(
    createPromotionCheckout({
      supabaseClient: sessionClient,
      serviceClient,
      submissionId: SUBMISSION_ID,
      createSnapTransactionImpl: snap.implementation,
      now: new Date("invalid"),
    }),
    (error) =>
      assertCheckoutError(
        error,
        "INVALID_ISSUED_AT",
        400
      )
  );

  assert.equal(sessionClient.calls.length, 0);
  assert.equal(snap.calls.length, 0);
});

test("membuat percobaan baru dengan order ID unik dan deadline invoice yang sama", async () => {
  const calls = [];
  const serviceClient = {
    from() {
      return {};
    },
    async rpc(name, args) {
      calls.push({ name, args });
      if (name === "begin_umkm_promotion_payment_attempt") {
        return {
          data: {
            attemptId: "55555555-5555-4555-8555-555555555555",
            attemptNumber: 2,
            externalReference: args.p_external_reference,
          },
          error: null,
        };
      }
      if (name === "complete_umkm_promotion_payment_attempt") {
        return {
          data: {
            invoiceId: INVOICE_ID,
            submissionId: SUBMISSION_ID,
            attemptNumber: 2,
            paymentUrl: PAYMENT_URL,
            paymentStatus: "pending",
            attemptStatus: "pending",
          },
          error: null,
        };
      }
      return { data: null, error: null };
    },
  };
  const snapCalls = [];
  const snap = async (input) => {
    snapCalls.push(input);
    return {
      orderId: input.orderId,
      token: "snap-token-attempt-2",
      redirectUrl: PAYMENT_URL,
    };
  };
  const invoice = {
    id: INVOICE_ID,
    submission_id: SUBMISSION_ID,
    provider: "midtrans",
    payment_status: "pending",
    current_attempt_status: "expired",
    amount: 125000,
    currency: "IDR",
    due_at: "2026-12-22T10:00:00.000Z",
  };
  const now = new Date("2026-12-16T10:00:00.000Z");

  const result = await createPromotionPaymentAttempt({
    serviceClient,
    invoice,
    createSnapTransactionImpl: snap,
    appBaseUrl: "https://BiteNByte.example.test",
    now,
    createAttemptReferenceImpl: () => "12345678-90ab-cdef-1234-567890abcdef",
  });

  assert.equal(result.paymentUrl, PAYMENT_URL);
  assert.equal(result.paymentStatus, "pending");
  assert.equal(result.attemptNumber, 2);
  assert.equal(result.dueAt, invoice.due_at);
  assert.equal(snapCalls.length, 1);
  assert.equal(snapCalls[0].orderId, "BNB-P-11111111-1234567890ab");
  assert.equal(snapCalls[0].idempotencyKey, snapCalls[0].orderId);
  assert.equal(snapCalls[0].pageExpiryMinutes, 6 * 24 * 60);
  assert.deepEqual(calls.map((call) => call.name), [
    "begin_umkm_promotion_payment_attempt",
    "complete_umkm_promotion_payment_attempt",
  ]);
  assert.equal(
    calls[0].args.p_external_reference,
    snapCalls[0].orderId
  );
});

test("menolak percobaan baru ketika QRIS sebelumnya belum terverifikasi terminal", async () => {
  let rpcCalled = false;
  const serviceClient = {
    from() {
      return {};
    },
    async rpc() {
      rpcCalled = true;
      return { data: null, error: null };
    },
  };

  await assert.rejects(
    createPromotionPaymentAttempt({
      serviceClient,
      invoice: {
        id: INVOICE_ID,
        submission_id: SUBMISSION_ID,
        provider: "midtrans",
        payment_status: "pending",
        current_attempt_status: "pending",
        amount: 125000,
        currency: "IDR",
        due_at: "2026-12-22T10:00:00.000Z",
      },
      appBaseUrl: "https://BiteNByte.example.test",
      now: NOW,
    }),
    (error) => {
      assert.equal(error.code, "PREVIOUS_ATTEMPT_NOT_TERMINAL");
      assert.equal(error.requiresReconciliation, true);
      return true;
    }
  );

  assert.equal(rpcCalled, false);
});

test("menolak percobaan baru jika sisa invoice kurang dari lima menit", async () => {
  let rpcCalled = false;
  const serviceClient = {
    from() {
      return {};
    },
    async rpc() {
      rpcCalled = true;
      throw new Error("must not be called");
    },
  };

  await assert.rejects(
    createPromotionPaymentAttempt({
      serviceClient,
      invoice: {
        id: INVOICE_ID,
        submission_id: SUBMISSION_ID,
        provider: "midtrans",
        payment_status: "pending",
        current_attempt_status: "expired",
        amount: 125000,
        currency: "IDR",
        due_at: "2026-12-15T10:04:00.000Z",
      },
      appBaseUrl: "https://BiteNByte.example.test",
      now: NOW,
    }),
    (error) => {
      assert.equal(error.code, "INVOICE_TOO_CLOSE_TO_DEADLINE");
      return true;
    }
  );

  assert.equal(rpcCalled, false);
});

test("menolak percobaan baru setelah deadline invoice tujuh hari", async () => {
  const serviceClient = {
    from() {
      return {};
    },
    async rpc() {
      throw new Error("must not be called");
    },
  };

  await assert.rejects(
    createPromotionPaymentAttempt({
      serviceClient,
      invoice: {
        id: INVOICE_ID,
        submission_id: SUBMISSION_ID,
        provider: "midtrans",
        payment_status: "pending",
        current_attempt_status: "expired",
        amount: 125000,
        currency: "IDR",
        due_at: "2026-12-15T09:00:00.000Z",
      },
      appBaseUrl: "https://BiteNByte.example.test",
      now: NOW,
    }),
    (error) => {
      assert.equal(error.code, "INVOICE_DEADLINE_PASSED");
      return true;
    }
  );
});
