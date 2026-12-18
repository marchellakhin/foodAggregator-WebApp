import { connection } from "next/server";

import {
  handleCreateAdminPromotionInvoice,
} from "@/lib/server/payment/payment-route-handler";

export async function POST(request, context) {
  await connection();

  const { id } = await context.params;

  return handleCreateAdminPromotionInvoice(id, { request });
}
