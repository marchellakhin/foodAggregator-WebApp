import { timingSafeEqual } from "node:crypto";

import { createServiceClient } from "../../supabase/service.js";
import {
  processLatePromotionPaymentRecoveries,
  LatePromotionPaymentRecoveryWorkerError,
} from "./late-promotion-payment-recovery-worker.js";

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

function getMissingConfiguration(env) {
  const required = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SECRET_KEY",
    "MIDTRANS_SERVER_KEY",
    "MIDTRANS_MERCHANT_ID",
  ];
  return required.filter((key) => !String(env[key] ?? "").trim());
}

export async function handleLatePromotionPaymentRecoveryRequest(
  request,
  {
    env = process.env,
    createServiceClientImpl = createServiceClient,
    processRecoveriesImpl = processLatePromotionPaymentRecoveries,
  } = {}
) {
  const secret = String(
    env.INTERNAL_PAYMENT_RECONCILIATION_SECRET ?? ""
  ).trim();

  if (!secret) {
    return jsonResponse({
      error: {
        code: "PAYMENT_RECONCILIATION_NOT_CONFIGURED",
        message: "Internal payment reconciliation belum dikonfigurasi",
      },
    }, 503);
  }

  if (!isAuthorized(request, secret)) {
    return jsonResponse({
      error: {
        code: "UNAUTHORIZED",
        message: "Akses internal payment reconciliation ditolak",
      },
    }, 401);
  }

  const missing = getMissingConfiguration(env);
  if (missing.length > 0) {
    return jsonResponse({
      error: {
        code: "PAYMENT_RECONCILIATION_CONFIG_INCOMPLETE",
        message: "Konfigurasi payment reconciliation belum lengkap",
        missing,
      },
    }, 503);
  }

  let serviceClient;
  try {
    serviceClient = createServiceClientImpl();
  } catch {
    return jsonResponse({
      error: {
        code: "DATABASE_CLIENT_UNAVAILABLE",
        message: "Service-role Supabase client tidak dapat dibuat",
      },
    }, 503);
  }

  try {
    const result = await processRecoveriesImpl({
      env,
      serviceClient,
      batchSize: 2,
      concurrency: 2,
    });

    return jsonResponse({
      status: result.failed > 0 ? "completed_with_errors" : "completed",
      processedAt: new Date().toISOString(),
      ...result,
    });
  } catch (error) {
    if (error instanceof LatePromotionPaymentRecoveryWorkerError) {
      return jsonResponse({
        error: {
          code: error.code,
          message: "Late promotion payment recovery worker gagal dijalankan",
        },
      }, error.status);
    }

    return jsonResponse({
      error: {
        code: "PAYMENT_RECONCILIATION_FAILED",
        message: "Terjadi kesalahan saat menjalankan payment recovery worker",
      },
    }, 500);
  }
}
