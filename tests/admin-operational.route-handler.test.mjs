import test from "node:test";
import assert from "node:assert/strict";

import {
  handleGetP3OperationalStats,
  handleListAdminRefundReviews,
  handleRetryAdminRefundReview,
} from "../lib/server/operational/admin-operational-route-handler.js";
import {
  OperationalStatsServiceError,
} from "../lib/server/operational/operational-stats.service.js";
import {
  AdminRefundReviewServiceError,
} from "../lib/server/payment/admin-refund-review.service.js";

const ADMIN_USER = { id: "11111111-1111-4111-8111-111111111111" };
const SERVICE_CLIENT = { rpc() {} };
const STATS = {
  activePromotions: 2,
  totalSubmissions: 4,
  submissionsByStatus: [
    { status: "pending_approval", count: 1 },
    { status: "revision_requested", count: 0 },
    { status: "approved", count: 1 },
    { status: "rejected", count: 0 },
    { status: "pending_payment", count: 1 },
    { status: "expired", count: 1 },
    { status: "cancelled", count: 0 },
  ],
  generatedAt: "2026-12-16T07:00:00.000Z",
};

function adminDependencies(overrides = {}) {
  return {
    createSessionClientImpl: async () => ({ auth: "session" }),
    getCurrentUserImpl: async () => ADMIN_USER,
    getUserRoleImpl: async () => "admin",
    createServiceClientImpl: () => SERVICE_CLIENT,
    ...overrides,
  };
}

function request(query = "") {
  return new Request(`https://example.test/api/admin/payments/refund-reviews${query}`);
}

test("mengembalikan statistik P3 hanya setelah verifikasi role Admin", async () => {
  const calls = [];
  const response = await handleGetP3OperationalStats(adminDependencies({
    getCurrentUserImpl: async () => {
      calls.push("user");
      return ADMIN_USER;
    },
    getUserRoleImpl: async () => {
      calls.push("role");
      return "admin";
    },
    createServiceClientImpl: () => {
      calls.push("service");
      return SERVICE_CLIENT;
    },
    getP3OperationalStatsImpl: async (client) => {
      calls.push("stats");
      assert.equal(client, SERVICE_CLIENT);
      return STATS;
    },
  }));

  assert.equal(response.status, 200);
  assert.deepEqual(calls, ["user", "role", "service", "stats"]);
  assert.deepEqual(await response.json(), { data: STATS });
});

test("menolak statistik tanpa session", async () => {
  let serviceCreated = false;
  const response = await handleGetP3OperationalStats(adminDependencies({
    getCurrentUserImpl: async () => null,
    createServiceClientImpl: () => {
      serviceCreated = true;
      return SERVICE_CLIENT;
    },
  }));

  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "UNAUTHENTICATED");
  assert.equal(serviceCreated, false);
});

test("menolak statistik untuk User biasa sebelum membuat service client", async () => {
  let serviceCreated = false;
  const response = await handleGetP3OperationalStats(adminDependencies({
    getUserRoleImpl: async () => "user",
    createServiceClientImpl: () => {
      serviceCreated = true;
      return SERVICE_CLIENT;
    },
  }));

  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, "FORBIDDEN");
  assert.equal(serviceCreated, false);
});

test("memetakan kegagalan statistik menjadi response aman", async () => {
  const response = await handleGetP3OperationalStats(adminDependencies({
    getP3OperationalStatsImpl: async () => {
      throw new OperationalStatsServiceError("Database unavailable", {
        code: "OPERATIONAL_STATS_QUERY_FAILED",
        status: 503,
        cause: new Error("private database detail"),
      });
    },
  }));

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, "OPERATIONAL_STATS_QUERY_FAILED");
  assert.equal(JSON.stringify(body).includes("private database detail"), false);
});

test("mengembalikan antrean refund review dengan pagination", async () => {
  let received;
  const response = await handleListAdminRefundReviews(request("?page=2&pageSize=10"), adminDependencies({
    listAdminRefundReviewsImpl: async (client, options) => {
      assert.equal(client, SERVICE_CLIENT);
      received = options;
      return { items: [], pagination: { page: 2, pageSize: 10, total: 11, totalPages: 2 } };
    },
  }));

  assert.equal(response.status, 200);
  assert.deepEqual(received, { page: 2, pageSize: 10 });
  assert.deepEqual((await response.json()).data.pagination, {
    page: 2,
    pageSize: 10,
    total: 11,
    totalPages: 2,
  });
});

test("menolak pageSize invalid sebelum verifikasi session", async () => {
  let sessionCreated = false;
  const response = await handleListAdminRefundReviews(request("?pageSize=100"), adminDependencies({
    createSessionClientImpl: async () => {
      sessionCreated = true;
      return {};
    },
  }));

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "INVALID_PAGINATION");
  assert.equal(sessionCreated, false);
});

test("menolak User biasa pada antrean refund review", async () => {
  const response = await handleListAdminRefundReviews(request(), adminDependencies({
    getUserRoleImpl: async () => "user",
  }));

  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, "FORBIDDEN");
});

test("memetakan kegagalan refund review menjadi response aman", async () => {
  const response = await handleListAdminRefundReviews(request(), adminDependencies({
    listAdminRefundReviewsImpl: async () => {
      throw new AdminRefundReviewServiceError("Queue unavailable", {
        code: "REFUND_REVIEW_QUERY_FAILED",
        status: 503,
        cause: new Error("private refund reference"),
      });
    },
  }));

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, "REFUND_REVIEW_QUERY_FAILED");
  assert.equal(JSON.stringify(body).includes("private refund reference"), false);
});


test("retry refund hanya dijalankan setelah role Admin diverifikasi dan meneruskan Admin ID", async () => {
  const calls = [];
  const invoiceId = "33333333-3333-4333-8333-333333333333";
  const response = await handleRetryAdminRefundReview(invoiceId, adminDependencies({
    getCurrentUserImpl: async () => {
      calls.push("user");
      return ADMIN_USER;
    },
    getUserRoleImpl: async () => {
      calls.push("role");
      return "admin";
    },
    createServiceClientImpl: async () => {
      calls.push("service");
      return SERVICE_CLIENT;
    },
    retryAdminRefundReviewImpl: async (client, input) => {
      calls.push("retry");
      assert.equal(client, SERVICE_CLIENT);
      assert.deepEqual(input, { invoiceId, adminUserId: ADMIN_USER.id });
      return { action: "refund", actionStatus: "submitted" };
    },
  }));

  assert.equal(response.status, 200);
  assert.deepEqual(calls, ["user", "role", "service", "retry"]);
  assert.deepEqual(await response.json(), {
    data: { action: "refund", actionStatus: "submitted" },
  });
});

test("menolak retry refund untuk User biasa sebelum membuat service client", async () => {
  let retryCalled = false;
  const response = await handleRetryAdminRefundReview(
    "33333333-3333-4333-8333-333333333333",
    adminDependencies({
      getUserRoleImpl: async () => "user",
      retryAdminRefundReviewImpl: async () => { retryCalled = true; },
    })
  );

  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, "FORBIDDEN");
  assert.equal(retryCalled, false);
});

test("memetakan konflik eligibility retry ke HTTP 409", async () => {
  const response = await handleRetryAdminRefundReview(
    "33333333-3333-4333-8333-333333333333",
    adminDependencies({
      retryAdminRefundReviewImpl: async () => {
        throw new AdminRefundReviewServiceError("Refund tidak dapat dicoba ulang", {
          code: "REFUND_RETRY_NOT_ELIGIBLE",
          status: 409,
        });
      },
    })
  );

  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, "REFUND_RETRY_NOT_ELIGIBLE");
});
