
import test from "node:test";
import assert from "node:assert/strict";

import {
  createNotification,
  createAdminNotifications,
  getNotifications,
  markNotificationAsRead,
  NotificationServiceError,
} from "../lib/server/notification/notification.service.js";

import {
  NOTIFICATION_EVENT,
} from "../lib/server/notification/events.js";

const userId = "11111111-1111-4111-8111-111111111111";
const notificationId = "22222222-2222-4222-8222-222222222222";
const adminId = "44444444-4444-4444-8444-444444444444";
const secondAdminId = "55555555-5555-4555-8555-555555555555";

const notificationRow = {
  id: notificationId,
  recipient_id: userId,
  event: NOTIFICATION_EVENT.SUBMISSION_STATUS_CHANGED,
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
      const result = results[resultIndex] ?? {
        data: null,
        error: null,
        count: 0,
      };

      resultIndex += 1;

      const query = {
        select(...args) {
          calls.push({ table, method: "select", args });
          return query;
        },

        insert(values) {
          calls.push({ table, method: "insert", values });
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

        single() {
          calls.push({ table, method: "single" });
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

// ============================================================
// CREATE NOTIFICATION
// ============================================================

test("createNotification creates an applicant notification successfully", async () => {
  const createdRow = {
    ...notificationRow,
    event: NOTIFICATION_EVENT.SUBMISSION_STATUS_CHANGED,
    title: "Pengajuan diperbarui",
    body: "Pengajuan kamu telah disetujui.",
    data: {
      source: "claim",
      status: "approved",
      occurredAt: "2026-12-12T08:00:00.000Z",
    },
    is_read: false,
    read_at: null,
  };

  const supabase = createMockSupabase([
    { data: createdRow, error: null },
  ]);

  const result = await createNotification({
    serviceClient: supabase,
    recipientId: userId,
    event: NOTIFICATION_EVENT.SUBMISSION_STATUS_CHANGED,
    title: "  Pengajuan diperbarui  ",
    body: "  Pengajuan kamu telah disetujui.  ",
    submissionId: notificationRow.submission_id,
    status: "approved",
    metadata: { source: "claim" },
  });

  const inserted = supabase.calls.find(
    (call) => call.method === "insert"
  );

  assert.equal(result.recipientId, userId);
  assert.equal(
    result.event,
    NOTIFICATION_EVENT.SUBMISSION_STATUS_CHANGED
  );

  assert.equal(inserted.values.recipient_id, userId);
  assert.equal(inserted.values.title, "Pengajuan diperbarui");
  assert.equal(
    inserted.values.body,
    "Pengajuan kamu telah disetujui."
  );

  assert.equal(inserted.values.data.status, "approved");
  assert.equal(inserted.values.data.source, "claim");
  assert.ok(Date.parse(inserted.values.data.occurredAt));
});

test("createNotification rejects an event intended for Admin", async () => {
  const supabase = createMockSupabase([]);

  await assert.rejects(
    createNotification({
      serviceClient: supabase,
      recipientId: userId,
      event: NOTIFICATION_EVENT.SUBMISSION_CREATED,
      title: "Pengajuan baru",
      body: "Ada pengajuan baru.",
    }),
    (error) =>
      error instanceof NotificationServiceError &&
      error.code === "INVALID_NOTIFICATION_RECIPIENT" &&
      error.status === 400
  );

  assert.equal(supabase.calls.length, 0);
});

test("createNotification maps database insert failure", async () => {
  const databaseError = { message: "Insert denied" };

  const supabase = createMockSupabase([
    { data: null, error: databaseError },
  ]);

  await assert.rejects(
    createNotification({
      serviceClient: supabase,
      recipientId: userId,
      event: NOTIFICATION_EVENT.SUBMISSION_STATUS_CHANGED,
      title: "Status diperbarui",
      body: "Pengajuan sedang ditinjau.",
    }),
    (error) =>
      error instanceof NotificationServiceError &&
      error.code === "NOTIFICATION_CREATE_FAILED" &&
      error.status === 500 &&
      error.cause === databaseError
  );
});

// ============================================================
// CREATE ADMIN NOTIFICATIONS
// ============================================================

test("createAdminNotifications creates one notification per unique Admin", async () => {
  const firstRow = {
    ...notificationRow,
    id: "66666666-6666-4666-8666-666666666666",
    recipient_id: adminId,
    event: NOTIFICATION_EVENT.SUBMISSION_CREATED,
    title: "Pengajuan baru",
    body: "Ada pengajuan UMKM baru.",
  };

  const secondRow = {
    ...firstRow,
    id: "77777777-7777-4777-8777-777777777777",
    recipient_id: secondAdminId,
  };

  const supabase = createMockSupabase([
    {
      data: [
        { user_id: adminId },
        { user_id: adminId },
        { user_id: secondAdminId },
      ],
      error: null,
    },
    {
      data: [firstRow, secondRow],
      error: null,
    },
  ]);

  const result = await createAdminNotifications({
    serviceClient: supabase,
    event: NOTIFICATION_EVENT.SUBMISSION_CREATED,
    title: "Pengajuan baru",
    body: "Ada pengajuan UMKM baru.",
    submissionId: notificationRow.submission_id,
  });

  const insertCall = supabase.calls.find(
    (call) =>
      call.table === "notifications" &&
      call.method === "insert"
  );

  assert.equal(result.length, 2);

  assert.deepEqual(
    result.map((item) => item.recipientId),
    [adminId, secondAdminId]
  );

  assert.equal(insertCall.values.length, 2);

  assert.ok(
    supabase.calls.some(
      (call) =>
        call.table === "user_roles" &&
        call.method === "eq" &&
        call.column === "role" &&
        call.value === "admin"
    )
  );
});

test("createAdminNotifications returns empty array when no Admin exists", async () => {
  const supabase = createMockSupabase([
    { data: [], error: null },
  ]);

  const result = await createAdminNotifications({
    serviceClient: supabase,
    event: NOTIFICATION_EVENT.SUBMISSION_CREATED,
    title: "Pengajuan baru",
    body: "Ada pengajuan UMKM baru.",
  });

  assert.deepEqual(result, []);

  assert.equal(
    supabase.calls.some(
      (call) => call.method === "insert"
    ),
    false
  );
});

test("createAdminNotifications maps Admin lookup failure", async () => {
  const databaseError = {
    message: "Role lookup failed",
  };

  const supabase = createMockSupabase([
    { data: null, error: databaseError },
  ]);

  await assert.rejects(
    createAdminNotifications({
      serviceClient: supabase,
      event: NOTIFICATION_EVENT.SUBMISSION_CREATED,
      title: "Pengajuan baru",
      body: "Ada pengajuan UMKM baru.",
    }),
    (error) =>
      error instanceof NotificationServiceError &&
      error.code === "ADMIN_LOOKUP_FAILED" &&
      error.cause === databaseError
  );

  assert.equal(
    supabase.calls.some(
      (call) => call.method === "insert"
    ),
    false
  );
});

test("createAdminNotifications maps notification insert failure", async () => {
  const databaseError = {
    message: "Notification insert failed",
  };

  const supabase = createMockSupabase([
    {
      data: [{ user_id: adminId }],
      error: null,
    },
    {
      data: null,
      error: databaseError,
    },
  ]);

  await assert.rejects(
    createAdminNotifications({
      serviceClient: supabase,
      event: NOTIFICATION_EVENT.SUBMISSION_CREATED,
      title: "Pengajuan baru",
      body: "Ada pengajuan UMKM baru.",
    }),
    (error) =>
      error instanceof NotificationServiceError &&
      error.code === "ADMIN_NOTIFICATION_CREATE_FAILED" &&
      error.cause === databaseError
  );
});

test("createAdminNotifications rejects an event intended for applicants", async () => {
  const supabase = createMockSupabase([]);

  await assert.rejects(
    createAdminNotifications({
      serviceClient: supabase,
      event: NOTIFICATION_EVENT.SUBMISSION_STATUS_CHANGED,
      title: "Status diperbarui",
      body: "Status pengajuan berubah.",
    }),
    (error) =>
      error instanceof NotificationServiceError &&
      error.code === "INVALID_NOTIFICATION_RECIPIENT" &&
      error.status === 400
  );

  assert.equal(supabase.calls.length, 0);
});

// ============================================================
// GET NOTIFICATIONS
// ============================================================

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

  assert.deepEqual(
    result.pagination,
    { page: 2, pageSize: 5, total: 7 }
  );

  assert.equal(result.unreadCount, 3);

  assert.ok(
    supabase.calls.some(
      (call) =>
        call.method === "eq" &&
        call.column === "recipient_id" &&
        call.value === userId
    )
  );

  assert.ok(
    supabase.calls.some(
      (call) =>
        call.method === "range" &&
        call.from === 5 &&
        call.to === 9
    )
  );

  assert.ok(
    supabase.calls.some(
      (call) =>
        call.method === "eq" &&
        call.column === "is_read" &&
        call.value === false
    )
  );
});

test("getNotifications rejects invalid pagination before querying Supabase", async () => {
  const supabase = createMockSupabase([]);

  await assert.rejects(
    getNotifications({
      supabaseClient: supabase,
      userId,
      page: 0,
      pageSize: 20,
    }),
    (error) =>
      error instanceof NotificationServiceError &&
      error.code === "INVALID_PAGINATION" &&
      error.status === 400
  );

  assert.equal(supabase.calls.length, 0);
});

// ============================================================
// MARK NOTIFICATION AS READ
// ============================================================

test("markNotificationAsRead changes only is_read and scopes the update to its owner", async () => {
  const updatedRow = {
    ...notificationRow,
    is_read: true,
  };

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
    supabase.calls.find(
      (call) => call.method === "update"
    ).values,
    { is_read: true }
  );

  assert.ok(
    supabase.calls.some(
      (call) =>
        call.method === "eq" &&
        call.column === "id" &&
        call.value === notificationId
    )
  );

  assert.ok(
    supabase.calls.some(
      (call) =>
        call.method === "eq" &&
        call.column === "recipient_id" &&
        call.value === userId
    )
  );
});

test("markNotificationAsRead rejects a malformed UUID", async () => {
  const supabase = createMockSupabase([]);

  await assert.rejects(
    markNotificationAsRead({
      supabaseClient: supabase,
      userId,
      notificationId: "not-a-uuid",
    }),
    (error) =>
      error instanceof NotificationServiceError &&
      error.code === "INVALID_NOTIFICATION_ID" &&
      error.status === 400
  );

  assert.equal(supabase.calls.length, 0);
});

test("markNotificationAsRead returns 404 when the notification is absent or not owned", async () => {
  const supabase = createMockSupabase([
    { data: null, error: null },
  ]);

  await assert.rejects(
    markNotificationAsRead({
      supabaseClient: supabase,
      userId,
      notificationId,
    }),
    (error) =>
      error instanceof NotificationServiceError &&
      error.code === "NOTIFICATION_NOT_FOUND" &&
      error.status === 404
  );
});
