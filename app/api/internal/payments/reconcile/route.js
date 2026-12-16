import { connection } from "next/server";

import {
  handlePaymentReconciliationRequest,
} from "@/lib/server/payment/payment-reconciliation-route-handler";

export const maxDuration = 60;

/**
 * GET/POST /api/internal/payments/reconcile
 * Internal workers for overdue invoice reconciliation and late-payment recovery.
 * Authorization: Bearer INTERNAL_PAYMENT_RECONCILIATION_SECRET
 */
export async function GET(request) {
  await connection();
  return handlePaymentReconciliationRequest(request);
}

export async function POST(request) {
  await connection();
  return handlePaymentReconciliationRequest(request);
}
