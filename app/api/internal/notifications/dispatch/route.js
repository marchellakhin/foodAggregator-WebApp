import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";

import { jsonError, jsonOk } from "@/lib/api/response";
import { createServiceClient } from "@/lib/supabase/service";

import {
  createResendEmailAdapter,
  EmailAdapterError,
} from "@/lib/server/notification/email.adapter";

import {
  processPendingEmailDeliveries,
  EmailDeliveryServiceError,
} from "@/lib/server/notification/email-delivery.service";

export const maxDuration = 60;

function isAuthorized(request, expectedSecret) {
  const authorization = request.headers.get("authorization") ?? "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return false;
  }

  const providedBuffer = Buffer.from(match[1].trim(), "utf8");
  const expectedBuffer = Buffer.from(expectedSecret, "utf8");

  if (
    providedBuffer.length === 0 ||
    providedBuffer.length !== expectedBuffer.length
  ) {
    return false;
  }

  return timingSafeEqual(providedBuffer, expectedBuffer);
}

/**
 * POST /api/internal/notifications/dispatch
 *
 * Endpoint internal untuk menjalankan email delivery worker.
 *
 * Autentikasi menggunakan INTERNAL_NOTIFICATION_DISPATCH_SECRET.
 * Tidak menerima service-role key atau recipient dari request body.
 */
export async function POST(request) {
  await connection();

  const dispatchSecret = process.env.INTERNAL_NOTIFICATION_DISPATCH_SECRET;

  if (!dispatchSecret?.trim()) {
    return jsonError(
      "DISPATCH_NOT_CONFIGURED",
      "Internal notification dispatch belum dikonfigurasi",
      503
    );
  }

  if (!isAuthorized(request, dispatchSecret)) {
    return jsonError(
      "UNAUTHORIZED",
      "Akses internal notification dispatch ditolak",
      401
    );
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SECRET_KEY ||
    !process.env.RESEND_API_KEY ||
    !process.env.RESEND_FROM_EMAIL
  ) {
    return jsonError(
      "EMAIL_WORKER_NOT_CONFIGURED",
      "Konfigurasi email worker belum lengkap",
      503
    );
  }

  try {
    const serviceClient = createServiceClient();
    const emailAdapter = createResendEmailAdapter();

    const result = await processPendingEmailDeliveries({
      serviceClient,
      emailAdapter,
      batchSize: 10,
      leaseSeconds: 120,
      maxAttempts: 5,
    });

    return jsonOk({
      status: "completed",
      processedAt: new Date().toISOString(),
      ...result,
    });
  } catch (error) {
    if (
      error instanceof EmailAdapterError ||
      error instanceof EmailDeliveryServiceError
    ) {
      console.error("Internal email dispatch failed:", {
        code: error.code,
        message: error.message,
      });

      return jsonError(
        error.code,
        "Email delivery worker gagal dijalankan",
        error.status
      );
    }

    console.error("Unexpected internal email dispatch error:", error);

    return jsonError(
      "EMAIL_DISPATCH_FAILED",
      "Terjadi kesalahan saat menjalankan email delivery worker",
      500
    );
  }
}
