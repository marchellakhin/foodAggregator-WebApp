import { timingSafeEqual } from "node:crypto";

import { createServiceClient } from "../../supabase/service.js";
import {
  processOverduePromotionPayments,
  PaymentReconciliationWorkerError,
} from "./payment-reconciliation-worker.js";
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
  return [
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SECRET_KEY",
    "MIDTRANS_SERVER_KEY",
    "MIDTRANS_MERCHANT_ID",
  ].filter((key) => !String(env[key] ?? "").trim());
}

function workerErrorResponse(error) {
  if (
    error instanceof PaymentReconciliationWorkerError ||
    error instanceof LatePromotionPaymentRecoveryWorkerError
  ) {
    return jsonResponse({
      error: {
        code: error.code,
        message: "Payment reconciliation worker gagal dijalankan",
      },
    }, error.status);
  }

  return jsonResponse({
    error: {
      code: "PAYMENT_RECONCILIATION_FAILED",
      message: "Terjadi kesalahan saat menjalankan payment reconciliation worker",
    },
  }, 500);
}

export async function handlePaymentReconciliationRequest(
  request,
  {
    env = process.env,
    createServiceClientImpl = createServiceClient,
    processOverduePaymentsImpl = processOverduePromotionPayments,
    processLateRecoveriesImpl = processLatePromotionPaymentRecoveries,
    now = new Date(),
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
    const overduePayments = await processOverduePaymentsImpl({
      env,
      serviceClient,
      batchSize: 4,
      concurrency: 2,
      now,
    });

    const latePaymentRecovery = await processLateRecoveriesImpl({
      env,
      serviceClient,
      batchSize: 2,
      concurrency: 2,
      now,
    });

    const hasErrors =
      overduePayments.failed > 0 ||
      overduePayments.unresolvedWithoutTransactionId > 0 ||
      latePaymentRecovery.failed > 0;

    return jsonResponse({
      status: hasErrors ? "completed_with_errors" : "completed",
      processedAt: now.toISOString(),
      overduePayments,
      latePaymentRecovery,
    });
  } catch (error) {
    return workerErrorResponse(error);
  }
}
