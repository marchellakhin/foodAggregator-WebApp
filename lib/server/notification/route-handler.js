import {
  ADMIN_ROLE,
  AuthError,
  getCurrentUser,
  getUserRole,
  USER_ROLE,
} from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api/response";
import { createClient } from "@/lib/supabase/server";
import {
  getNotifications,
  markNotificationAsRead,
  NotificationServiceError,
} from "./notification.service.js";

async function getNotificationContext() {
  const supabaseClient = await createClient();
  const user = await getCurrentUser(supabaseClient);

  if (!user) {
    throw new AuthError("Autentikasi diperlukan", {
      status: 401,
      code: "UNAUTHENTICATED",
    });
  }

  const role = await getUserRole(user.id, supabaseClient);
  if (![USER_ROLE, ADMIN_ROLE].includes(role)) {
    throw new AuthError("Akses notifikasi hanya tersedia untuk User dan Admin", {
      status: 403,
      code: "FORBIDDEN",
    });
  }

  return { supabaseClient, user };
}

function toErrorResponse(error, operation, method) {
  if (error instanceof AuthError || error instanceof NotificationServiceError) {
    return jsonError(error.code, error.message, error.status);
  }

  console.error(`P3 notification ${operation} (${method}) failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat memproses notifikasi",
    500
  );
}

/**
 * GET /api/notifications?page=1&pageSize=20
 */
export async function handleGetNotifications(request) {
  try {
    const { supabaseClient, user } = await getNotificationContext();
    const searchParams = new URL(request.url).searchParams;

    const page = searchParams.has("page")
      ? Number(searchParams.get("page"))
      : undefined;
    const pageSize = searchParams.has("pageSize")
      ? Number(searchParams.get("pageSize"))
      : undefined;

    const result = await getNotifications({
      supabaseClient,
      userId: user.id,
      page,
      pageSize,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list", request.method);
  }
}

/**
 * PATCH /api/notifications/[id]/read
 */
export async function handleMarkNotificationAsRead(request, notificationId) {
  try {
    const { supabaseClient, user } = await getNotificationContext();

    const result = await markNotificationAsRead({
      supabaseClient,
      userId: user.id,
      notificationId,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "mark as read", request.method);
  }
}
