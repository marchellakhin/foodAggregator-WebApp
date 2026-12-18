import { connection } from "next/server";
import { handleUpdatePromotionPackage } from "@/lib/server/promotion/admin-package-route-handler";

export async function PATCH(request, context) {
  await connection();
  const { id } = await context.params;
  return handleUpdatePromotionPackage(request, id);
}
