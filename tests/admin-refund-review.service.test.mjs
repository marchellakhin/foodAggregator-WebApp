import test from "node:test";
import assert from "node:assert/strict";

import {
  listAdminRefundReviews,
  retryAdminRefundReview,
  AdminRefundReviewServiceError,
} from "../lib/server/payment/admin-refund-review.service.js";
import {
  LatePromotionPaymentServiceError,
} from "../lib/server/payment/late-promotion-payment.service.js";

const sampleRow = {
  invoiceId: "11111111-1111-4111-8111-111111111111",
  submissionId: "22222222-2222-4222-8222-222222222222",
  restaurantId: "33333333-3333-4333-8333-333333333333",
  restaurantName: "Warung Soto Bening",
  submissionStatus: "cancelled",
  promotionTitle: "Promo Akhir Tahun",
  provider: "midtrans",
  externalReference: "BNB-PROMO-ORDER-001",
  amount: 150000,
  currency: "IDR",
  paymentStatus: "paid",
  paymentType: "bank_transfer",
  paidAt: "2026-12-15T09:00:00.000Z",
  refundStatus: "failed",
  action: "refund",
  actionStatus: "failed",
  failureReason: "PROVIDER_ACTION_FAILED",
  requestedAt: "2026-12-15T09:01:00.000Z",
  completedAt: null,
  attemptCount: 1,
  createdAt: "2026-12-15T08:00:00.000Z",
};

function createClient(data, error = null) {
  const calls = [];
  return {
    calls,
    async rpc(name, args) {
      calls.push({ name, args });
      return { data, error };
    },
  };
}

test("mengambil daftar refund review dan memetakan data aman ke camelCase", async () => {
  const client = createClient({
    items: [sampleRow],
    count: 1,
    limit: 20,
    offset: 0,
  });

  const result = await listAdminRefundReviews(client);
  assert.deepEqual(client.calls, [{
    name: "get_p3_refund_review_queue",
    args: { p_limit: 20, p_offset: 0 },
  }]);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].invoiceId, sampleRow.invoiceId);
  assert.equal(result.items[0].actionStatus, "failed");
  assert.equal(result.items[0].amount, 150000);
  assert.equal(result.items[0].canRetry, true);
  assert.deepEqual(result.pagination, {
    page: 1,
    pageSize: 20,
    total: 1,
    totalPages: 1,
  });
});

test("canRetry hanya true untuk refund Midtrans yang sudah dibayar dan failed", async () => {
  for (const overrides of [
    { provider: "other" },
    { paymentStatus: "pending" },
    { action: "manual_refund" },
    { refundStatus: "pending" },
  ]) {
    const client = createClient({
      items: [{ ...sampleRow, ...overrides }],
      count: 1,
      limit: 20,
      offset: 0,
    });
    const result = await listAdminRefundReviews(client);
    assert.equal(result.items[0].canRetry, false, JSON.stringify(overrides));
  }
});

test("mendukung pagination dan page terakhir yang kosong", async () => {
  const client = createClient({ items: [], count: 21, limit: 5, offset: 20 });
  const result = await listAdminRefundReviews(client, { page: 5, pageSize: 5 });

  assert.deepEqual(client.calls[0].args, { p_limit: 5, p_offset: 20 });
  assert.deepEqual(result.pagination, {
    page: 5,
    pageSize: 5,
    total: 21,
    totalPages: 5,
  });
});

test("menolak pagination invalid sebelum memanggil database", async () => {
  const client = createClient({ items: [], count: 0, limit: 1, offset: 0 });
  await assert.rejects(
    listAdminRefundReviews(client, { page: 0 }),
    (error) => error instanceof AdminRefundReviewServiceError
      && error.code === "INVALID_PAGINATION"
      && error.status === 400
  );
  assert.equal(client.calls.length, 0);
});

test("menolak pageSize di atas batas", async () => {
  const client = createClient({ items: [], count: 0, limit: 100, offset: 0 });
  await assert.rejects(
    listAdminRefundReviews(client, { pageSize: 100 }),
    (error) => error instanceof AdminRefundReviewServiceError
      && error.code === "INVALID_PAGINATION"
  );
  assert.equal(client.calls.length, 0);
});

test("memetakan error database tanpa membocorkan detail internal", async () => {
  const client = createClient(null, { message: "private provider reference" });
  await assert.rejects(
    listAdminRefundReviews(client),
    (error) => error instanceof AdminRefundReviewServiceError
      && error.code === "REFUND_REVIEW_QUERY_FAILED"
      && !error.message.includes("private provider reference")
  );
});

test("menolak row yang mencoba mengembalikan status action di luar review queue", async () => {
  const client = createClient({
    items: [{ ...sampleRow, actionStatus: "succeeded" }],
    count: 1,
    limit: 20,
    offset: 0,
  });

  await assert.rejects(
    listAdminRefundReviews(client),
    (error) => error instanceof AdminRefundReviewServiceError
      && error.code === "INVALID_REFUND_REVIEW_RESPONSE"
  );
});

test("menolak payload yang menyertakan metadata pagination tidak konsisten", async () => {
  const client = createClient({ items: [], count: 0, limit: 10, offset: 0 });
  await assert.rejects(
    listAdminRefundReviews(client),
    (error) => error instanceof AdminRefundReviewServiceError
      && error.code === "INVALID_REFUND_REVIEW_RESPONSE"
  );
});


test("meneruskan permintaan retry Admin ke payment service dengan actor yang terverifikasi", async () => {
  const client = createClient(null);
  let received;
  const result = await retryAdminRefundReview(
    client,
    {
      invoiceId: "11111111-1111-4111-8111-111111111111",
      adminUserId: "22222222-2222-4222-8222-222222222222",
    },
    {
      retryLatePromotionRefundForAdminImpl: async (identity, options) => {
        received = { identity, options };
        return { action: "refund", actionStatus: "submitted" };
      },
    }
  );

  assert.deepEqual(received.identity, {
    invoiceId: "11111111-1111-4111-8111-111111111111",
    adminUserId: "22222222-2222-4222-8222-222222222222",
  });
  assert.equal(received.options.serviceClient, client);
  assert.deepEqual(result, { action: "refund", actionStatus: "submitted" });
});

test("memetakan service payment retry error menjadi error refund review", async () => {
  const client = createClient(null);
  await assert.rejects(
    retryAdminRefundReview(
      client,
      {
        invoiceId: "11111111-1111-4111-8111-111111111111",
        adminUserId: "22222222-2222-4222-8222-222222222222",
      },
      {
        retryLatePromotionRefundForAdminImpl: async () => {
          throw new LatePromotionPaymentServiceError("retry not eligible", {
            code: "REFUND_RETRY_NOT_ELIGIBLE",
            status: 409,
          });
        },
      }
    ),
    (error) => error instanceof AdminRefundReviewServiceError
      && error.code === "REFUND_RETRY_NOT_ELIGIBLE"
      && error.status === 409
  );
});
