import {
  buildNotificationEvent,
  NOTIFICATION_DELIVERY,
} from "./events.js";

const NOTIFICATION_COLUMNS = [
  "id",
  "recipient_id",
  "event",
  "submission_id",
  "promotion_id",
  "title",
  "body",
  "data",
  "is_read",
  "read_at",
  "created_at",
].join(",");

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class NotificationServiceError extends Error {
  constructor(message, {
    code = "NOTIFICATION_ERROR",
    status = 500,
    cause,
  } = {}) {
    super(message);
    this.name = "NotificationServiceError";
    this.code = code;
    this.status = status;

    if (cause) {
      this.cause = cause;
    }
  }
}

function assertClient(client, name) {
  if (!client || typeof client.from !== "function") {
    throw new TypeError(`${name} Supabase client tidak valid`);
  }
}

function assertText(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new NotificationServiceError(
      `${field} wajib diisi`,
      { code: "INVALID_NOTIFICATION_INPUT", status: 400 }
    );
  }

  return value.trim();
}

function assertMetadata(metadata) {
  if (
    metadata === null ||
    typeof metadata !== "object" ||
    Array.isArray(metadata)
  ) {
    throw new NotificationServiceError(
      "Metadata notifikasi harus berupa object",
      { code: "INVALID_NOTIFICATION_METADATA", status: 400 }
    );
  }

  return metadata;
}

function mapNotification(row) {
  return {
    id: row.id,
    recipientId: row.recipient_id,
    event: row.event,
    submissionId: row.submission_id,
    promotionId: row.promotion_id,
    title: row.title,
    body: row.body,
    data: row.data,
    isRead: row.is_read,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

function buildNotificationRow({
  event,
  recipientId,
  title,
  body,
  submissionId = null,
  promotionId = null,
  status = null,
  metadata = {},
}) {
  const normalizedTitle = assertText(title, "Title");
  const normalizedBody = assertText(body, "Body");
  const normalizedMetadata = assertMetadata(metadata);

  const eventData = buildNotificationEvent({
    event,
    recipientId,
    submissionId,
    promotionId,
    status,
    metadata: normalizedMetadata,
  });

  return {
    recipient_id: recipientId,
    event: eventData.event,
    submission_id: eventData.submissionId,
    promotion_id: eventData.promotionId,
    title: normalizedTitle,
    body: normalizedBody,
    data: {
      ...normalizedMetadata,
      ...(status ? { status } : {}),
      occurredAt: eventData.occurredAt,
    },
  };
}

/**
 * Membuat satu notifikasi untuk pemohon.
 *
 * WAJIB menggunakan trusted server-side Supabase client.
 * Jangan menggunakan client browser atau cookie client biasa.
 */
export async function createNotification({
  serviceClient,
  recipientId,
  event,
  title,
  body,
  submissionId = null,
  promotionId = null,
  status = null,
  metadata = {},
}) {
  assertClient(serviceClient, "Service");

  if (!recipientId) {
    throw new NotificationServiceError(
      "Recipient ID wajib diisi",
      { code: "INVALID_RECIPIENT", status: 400 }
    );
  }

  if (NOTIFICATION_DELIVERY[event]?.recipient !== "applicant") {
    throw new NotificationServiceError(
      "Event ini bukan notifikasi untuk pemohon",
      { code: "INVALID_NOTIFICATION_RECIPIENT", status: 400 }
    );
  }

  const payload = buildNotificationRow({
    event,
    recipientId,
    title,
    body,
    submissionId,
    promotionId,
    status,
    metadata,
  });

  const { data, error } = await serviceClient
    .from("notifications")
    .insert(payload)
    .select(NOTIFICATION_COLUMNS)
    .single();

  if (error) {
    throw new NotificationServiceError(
      "Gagal membuat notifikasi",
      { code: "NOTIFICATION_CREATE_FAILED", cause: error }
    );
  }

  return mapNotification(data);
}

/**
 * Membuat notifikasi in-app untuk seluruh Admin.
 *
 * Email delivery belum dilakukan di sini.
 * Email membutuhkan adapter/provider terpisah.
 */
export async function createAdminNotifications({
  serviceClient,
  event,
  title,
  body,
  submissionId = null,
  promotionId = null,
  status = null,
  metadata = {},
}) {
  assertClient(serviceClient, "Service");

  if (NOTIFICATION_DELIVERY[event]?.recipient !== "admins") {
    throw new NotificationServiceError(
      "Event ini bukan notifikasi untuk Admin",
      { code: "INVALID_NOTIFICATION_RECIPIENT", status: 400 }
    );
  }

  const { data: admins, error: adminError } = await serviceClient
    .from("user_roles")
    .select("user_id")
    .eq("role", "admin");

  if (adminError) {
    throw new NotificationServiceError(
      "Gagal mengambil daftar Admin",
      { code: "ADMIN_LOOKUP_FAILED", cause: adminError }
    );
  }

  const recipientIds = [
    ...new Set((admins ?? []).map((admin) => admin.user_id)),
  ];

  if (recipientIds.length === 0) {
    return [];
  }

  const rows = recipientIds.map((recipientId) =>
    buildNotificationRow({
      event,
      recipientId,
      title,
      body,
      submissionId,
      promotionId,
      status,
      metadata,
    })
  );

  const { data, error } = await serviceClient
    .from("notifications")
    .insert(rows)
    .select(NOTIFICATION_COLUMNS);

  if (error) {
    throw new NotificationServiceError(
      "Gagal membuat notifikasi Admin",
      { code: "ADMIN_NOTIFICATION_CREATE_FAILED", cause: error }
    );
  }

  return (data ?? []).map(mapNotification);
}

/**
 * Mengambil notifikasi milik user yang sedang login.
 * RLS database tetap menjadi lapisan perlindungan utama.
 */
export async function getNotifications({
  supabaseClient,
  userId,
  page = 1,
  pageSize = DEFAULT_PAGE_SIZE,
}) {
  assertClient(supabaseClient, "User session");

  if (!userId) {
    throw new NotificationServiceError(
      "User ID wajib tersedia",
      { code: "UNAUTHENTICATED", status: 401 }
    );
  }

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > MAX_PAGE_SIZE
  ) {
    throw new NotificationServiceError(
      "Pagination tidak valid",
      { code: "INVALID_PAGINATION", status: 400 }
    );
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) {
    throw new NotificationServiceError(
      "Pagination tidak valid",
      { code: "INVALID_PAGINATION", status: 400 }
    );
  }

  const notificationsQuery = supabaseClient
    .from("notifications")
    .select(NOTIFICATION_COLUMNS, { count: "exact" })
    .eq("recipient_id", userId)
    .order("created_at", { ascending: false })
    .range(from, to);

  const unreadCountQuery = supabaseClient
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("recipient_id", userId)
    .eq("is_read", false);

  const [notificationsResult, unreadCountResult] = await Promise.all([
    notificationsQuery,
    unreadCountQuery,
  ]);

  if (notificationsResult.error) {
    throw new NotificationServiceError(
      "Gagal mengambil notifikasi",
      { code: "NOTIFICATION_FETCH_FAILED", cause: notificationsResult.error }
    );
  }

  if (unreadCountResult.error) {
    throw new NotificationServiceError(
      "Gagal menghitung notifikasi yang belum dibaca",
      { code: "NOTIFICATION_UNREAD_COUNT_FAILED", cause: unreadCountResult.error }
    );
  }

  return {
    items: (notificationsResult.data ?? []).map(mapNotification),
    pagination: {
      page,
      pageSize,
      total: notificationsResult.count ?? 0,
    },
    unreadCount: unreadCountResult.count ?? 0,
  };
}

/**
 * Menandai notifikasi milik user sebagai sudah dibaca.
 * Hanya mengubah is_read karena read_at diisi trigger PostgreSQL.
 */
export async function markNotificationAsRead({
  supabaseClient,
  userId,
  notificationId,
}) {
  assertClient(supabaseClient, "User session");

  if (!userId) {
    throw new NotificationServiceError(
      "Autentikasi diperlukan",
      { code: "UNAUTHENTICATED", status: 401 }
    );
  }

  const normalizedNotificationId = assertText(notificationId, "Notification ID");
  if (!UUID_PATTERN.test(normalizedNotificationId)) {
    throw new NotificationServiceError(
      "Notification ID harus berupa UUID yang valid",
      { code: "INVALID_NOTIFICATION_ID", status: 400 }
    );
  }

  const { data, error } = await supabaseClient
    .from("notifications")
    .update({ is_read: true })
    .eq("id", normalizedNotificationId)
    .eq("recipient_id", userId)
    .select(NOTIFICATION_COLUMNS)
    .maybeSingle();

  if (error) {
    throw new NotificationServiceError(
      "Gagal memperbarui notifikasi",
      { code: "NOTIFICATION_UPDATE_FAILED", cause: error }
    );
  }

  if (!data) {
    throw new NotificationServiceError(
      "Notifikasi tidak ditemukan",
      { code: "NOTIFICATION_NOT_FOUND", status: 404 }
    );
  }

  return mapNotification(data);
}
