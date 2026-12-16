import { connection } from "next/server";

import {
  handleLatePromotionPaymentRecoveryRequest,
} from "@/lib/server/payment/late-promotion-payment-recovery-route-handler";

export const maxDuration = 60;

/**
 * GET /api/internal/payments/reconcile
 * Internal batch worker for late promotion payment recovery.
 * Authorization: Bearer INTERNAL_PAYMENT_RECONCILIATION_SECRET
 */
export async function GET(request) {
  await connection();
  return handleLatePromotionPaymentRecoveryRequest(request);
}
