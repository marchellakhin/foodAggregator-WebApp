import test from "node:test";
import assert from "node:assert/strict";

import {
  dispatchDuePromotionStatusNotifications,
  PromotionLifecycleNotificationServiceError,
} from "../lib/server/notification/promotion-lifecycle-notification.service.js";

function createClient(result) {
  return {
    calls: [],
    async rpc(name, args) {
      this.calls.push({ name, args });
      return result;
    },
  };
}

test("memanggil RPC lifecycle dengan batch size default", async () => {
  const client = createClient({ data: 4, error: null });
  const result = await dispatchDuePromotionStatusNotifications(client);
  assert.deepEqual(client.calls, [{
    name: "dispatch_due_promotion_status_notifications",
    args: { p_batch_size: 100 },
  }]);
  assert.deepEqual(result, { notificationsCreated: 4, batchSize: 100 });
});

test("memakai batch size yang diberikan", async () => {
  const client = createClient({ data: 0, error: null });
  const result = await dispatchDuePromotionStatusNotifications(client, { batchSize: 25 });
  assert.equal(client.calls[0].args.p_batch_size, 25);
  assert.equal(result.notificationsCreated, 0);
});

test("menolak batch size invalid sebelum RPC", async () => {
  const client = createClient({ data: 1, error: null });
  await assert.rejects(
    dispatchDuePromotionStatusNotifications(client, { batchSize: 501 }),
    (error) => error instanceof PromotionLifecycleNotificationServiceError && error.code === "INVALID_BATCH_SIZE"
  );
  assert.equal(client.calls.length, 0);
});

test("memetakan kegagalan database menjadi service error", async () => {
  const client = createClient({ data: null, error: new Error("private database detail") });
  await assert.rejects(
    dispatchDuePromotionStatusNotifications(client),
    (error) => error.code === "PROMOTION_NOTIFICATION_DISPATCH_FAILED"
  );
});

test("menolak hasil RPC yang bukan jumlah integer nonnegatif", async () => {
  const client = createClient({ data: "3", error: null });
  await assert.rejects(
    dispatchDuePromotionStatusNotifications(client),
    (error) => error.code === "INVALID_PROMOTION_NOTIFICATION_RESULT"
  );
});
