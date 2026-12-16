import { connection } from "next/server";
import { handleRetryAdminRefundReview } from "@/lib/server/operational/admin-operational-route-handler";

export async function POST(_request, context) {
  await connection();
  const { invoiceId } = await context.params;
  return handleRetryAdminRefundReview(invoiceId);
}
