import { timingSafeEqual } from "node:crypto";
import {
  dispatchDuePromotionStatusNotifications,
  PromotionLifecycleNotificationServiceError,
} from "./promotion-lifecycle-notification.service.js";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function isAuthorized(request, expectedSecret) {
  const authorization = request.headers.get("authorization") ?? "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;

  const provided = Buffer.from(match[1].trim(), "utf8");
  const expected = Buffer.from(expectedSecret, "utf8");
  if (provided.length === 0 || provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

async function defaultCreateServiceClient() {
  const { createServiceClient } = await import("../../supabase/service.js");
  return createServiceClient();
}

export async function handlePromotionLifecycleDispatch(request, {
  env = process.env,
  createServiceClientImpl = defaultCreateServiceClient,
  dispatchImpl = dispatchDuePromotionStatusNotifications,
  now = new Date(),
} = {}) {
  const secret = String(env.INTERNAL_NOTIFICATION_DISPATCH_SECRET ?? "").trim();
  if (!secret) {
    return jsonResponse({
      error: {
        code: "PROMOTION_NOTIFICATION_NOT_CONFIGURED",
        message: "Internal promotion notification belum dikonfigurasi",
      },
    }, 503);
  }

  if (!isAuthorized(request, secret)) {
    return jsonResponse({
      error: {
        code: "UNAUTHORIZED",
        message: "Akses internal promotion notification ditolak",
      },
    }, 401);
  }

  if (!String(env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim() || !String(env.SUPABASE_SECRET_KEY ?? "").trim()) {
    return jsonResponse({
      error: {
        code: "PROMOTION_NOTIFICATION_CONFIG_INCOMPLETE",
        message: "Konfigurasi database worker belum lengkap",
      },
    }, 503);
  }

  let serviceClient;
  try {
    serviceClient = await createServiceClientImpl();
  } catch {
    return jsonResponse({
      error: {
        code: "DATABASE_CLIENT_UNAVAILABLE",
        message: "Service-role Supabase client tidak dapat dibuat",
      },
    }, 503);
  }

  try {
    const result = await dispatchImpl(serviceClient, { batchSize: 100 });
    return jsonResponse({
      status: "completed",
      processedAt: now.toISOString(),
      ...result,
    });
  } catch (error) {
    if (error instanceof PromotionLifecycleNotificationServiceError) {
      return jsonResponse({
        error: {
          code: error.code,
          message: "Promotion lifecycle notification worker gagal dijalankan",
        },
      }, error.status);
    }

    return jsonResponse({
      error: {
        code: "PROMOTION_NOTIFICATION_DISPATCH_FAILED",
        message: "Terjadi kesalahan saat menjalankan promotion lifecycle notification worker",
      },
    }, 500);
  }
}
