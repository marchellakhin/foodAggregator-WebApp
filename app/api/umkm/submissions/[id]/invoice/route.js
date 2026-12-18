import { connection } from "next/server";

import {
  handleCreateUserPromotionPaymentAttempt,
  handleGetUserPromotionInvoice,
} from "@/lib/server/payment/payment-route-handler";

export async function GET(_request, context) {
  await connection();

  const { id } = await context.params;

  return handleGetUserPromotionInvoice(id);
}

export async function POST(request, context) {
  await connection();

  const { id } = await context.params;

  return handleCreateUserPromotionPaymentAttempt(id, { request });
}
