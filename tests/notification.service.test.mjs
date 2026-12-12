import test from "node:test";
import assert from "node:assert/strict";
import {
  getNotifications,
  markNotificationAsRead,
  NotificationServiceError,
} from "../lib/server/notification/notification.service.js";

const userId = "11111111-1111-4111-8111-111111111111";
const notificationId = "22222222-2222-4222-8222-222222222222";

const notificationRow = {
  id: notificationId,
  recipient_id: userId,
  event: "submission.status_changed",
  submission_id: "33333333-3333-4333-8333-333333333333",
  promotion_id: null,
  title: "Status pengajuan diperbarui",
  body: "Pengajuan kamu sedang ditinjau.",
  data: { status: "pending_approval" },
  is_read: true,
  read_at: "2026-12-12T07:00:00.000Z",
  created_at: "2026-12-12T06:00:00.000Z",
};

function createMockSupabase(results) {
  const calls = [];
  let resultIndex = 0;

  return {
    calls,
    from(table) {
      const result = results[resultIndex] ?? { data: null, error: null, count: 0 };
      resultIndex += 1;

      const query = {
        select(...args) {
          calls.push({ table, method: "select", args });
          return query;
        },
        update(values) {
          calls.push({ table, method: "update", values });
          return query;
        },
        eq(column, value) {
          calls.push({ table, method: "eq", column, value });
          return query;
        },
        order(column, options) {
          calls.push({ table, method: "order", column, options });
          return query;
        },
        range(from, to) {
          calls.push({ table, method: "range", from, to });
          return Promise.resolve(result);
        },
        maybeSingle() {
          calls.push({ table, method: "maybeSingle" });
          return Promise.resolve(result);
        },
        then(resolve, reject) {
          return Promise.resolve(result).then(resolve, reject);
        },
      };

      return query;
    },
  };
}

test("getNotifications returns owned items, pagination, and unread count", async () => {
  const supabase = createMockSupabase([
    { data: [notificationRow], error: null, count: 7 },
    { data: null, error: null, count: 3 },
  ]);

  const result = await getNotifications({
    supabaseClient: supabase,
    userId,
    page: 2,
    pageSize: 5,
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].recipientId, userId);
  assert.deepEqual(result.pagination, { page: 2, pageSize: 5, total: 7 });
  assert.equal(result.unreadCount, 3);
  assert.ok(supabase.calls.some((call) =>
    call.method === "eq" && call.column === "recipient_id" && call.value === userId
  ));
  assert.ok(supabase.calls.some((call) =>
    call.method === "range" && call.from === 5 && call.to === 9
  ));
  assert.ok(supabase.calls.some((call) =>
    call.method === "eq" && call.column === "is_read" && call.value === false
  ));
});

test("getNotifications rejects invalid pagination before querying Supabase", async () => {
  const supabase = createMockSupabase([]);

  await assert.rejects(
    getNotifications({ supabaseClient: supabase, userId, page: 0, pageSize: 20 }),
    (error) => error instanceof NotificationServiceError
      && error.code === "INVALID_PAGINATION"
      && error.status === 400
  );

  assert.equal(supabase.calls.length, 0);
});

test("markNotificationAsRead changes only is_read and scopes the update to its owner", async () => {
  const updatedRow = { ...notificationRow, is_read: true };
  const supabase = createMockSupabase([
    { data: updatedRow, error: null },
  ]);

  const result = await markNotificationAsRead({
    supabaseClient: supabase,
    userId,
    notificationId,
  });

  assert.equal(result.isRead, true);
  assert.deepEqual(
    supabase.calls.find((call) => call.method === "update").values,
    { is_read: true }
  );
  assert.ok(supabase.calls.some((call) =>
    call.method === "eq" && call.column === "id" && call.value === notificationId
  ));
  assert.ok(supabase.calls.some((call) =>
    call.method === "eq" && call.column === "recipient_id" && call.value === userId
  ));
});

test("markNotificationAsRead rejects a malformed UUID", async () => {
  const supabase = createMockSupabase([]);

  await assert.rejects(
    markNotificationAsRead({
      supabaseClient: supabase,
      userId,
      notificationId: "not-a-uuid",
    }),
    (error) => error instanceof NotificationServiceError
      && error.code === "INVALID_NOTIFICATION_ID"
      && error.status === 400
  );

  assert.equal(supabase.calls.length, 0);
});

test("markNotificationAsRead returns 404 when the notification is absent or not owned", async () => {
  const supabase = createMockSupabase([
    { data: null, error: null },
  ]);

  await assert.rejects(
    markNotificationAsRead({ supabaseClient: supabase, userId, notificationId }),
    (error) => error instanceof NotificationServiceError
      && error.code === "NOTIFICATION_NOT_FOUND"
      && error.status === 404
  );
});
