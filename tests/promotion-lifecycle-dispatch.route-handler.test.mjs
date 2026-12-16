import test from "node:test";
import assert from "node:assert/strict";

import { handlePromotionLifecycleDispatch } from "../lib/server/notification/promotion-lifecycle-dispatch.route-handler.js";

const ENV = {
  INTERNAL_NOTIFICATION_DISPATCH_SECRET: "dispatch-secret",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SECRET_KEY: "service-secret",
};

function request(token = "dispatch-secret") {
  return new Request("https://local.test/api/internal/notifications/promotion-lifecycle/dispatch", {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: "{}",
  });
}

test("menolak worker ketika secret belum dikonfigurasi", async () => {
  const response = await handlePromotionLifecycleDispatch(request(), { env: {} });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "PROMOTION_NOTIFICATION_NOT_CONFIGURED");
});

test("menolak bearer secret yang tidak cocok", async () => {
  const response = await handlePromotionLifecycleDispatch(request("wrong"), { env: ENV });
  assert.equal(response.status, 401);
});

test("menolak konfigurasi Supabase yang belum lengkap", async () => {
  const response = await handlePromotionLifecycleDispatch(request(), {
    env: { ...ENV, SUPABASE_SECRET_KEY: "" },
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "PROMOTION_NOTIFICATION_CONFIG_INCOMPLETE");
});

test("menjalankan dispatch setelah secret dan konfigurasi valid", async () => {
  let called = false;
  const response = await handlePromotionLifecycleDispatch(request(), {
    env: ENV,
    createServiceClientImpl: async () => ({ rpc() {} }),
    dispatchImpl: async (_client, args) => {
      called = true;
      assert.deepEqual(args, { batchSize: 100 });
      return { notificationsCreated: 2, batchSize: 100 };
    },
    now: new Date("2026-12-16T08:00:00.000Z"),
  });
  assert.equal(response.status, 200);
  assert.equal(called, true);
  assert.deepEqual(await response.json(), {
    status: "completed",
    processedAt: "2026-12-16T08:00:00.000Z",
    notificationsCreated: 2,
    batchSize: 100,
  });
});

test("mengembalikan service unavailable ketika service client gagal dibuat", async () => {
  const response = await handlePromotionLifecycleDispatch(request(), {
    env: ENV,
    createServiceClientImpl: async () => { throw new Error("secret details"); },
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "DATABASE_CLIENT_UNAVAILABLE");
});
