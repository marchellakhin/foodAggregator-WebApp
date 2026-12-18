import { connection } from "next/server";
import { handleListAdminRefundReviews } from "@/lib/server/operational/admin-operational-route-handler";

export async function GET(request) {
  await connection();
  return handleListAdminRefundReviews(request);
}
