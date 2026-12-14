import { connection } from "next/server";
import { handleDeactivatePromotionPackage } from "@/lib/server/promotion/admin-package-route-handler";

export async function PATCH(_request, context) {
  await connection();
  const { id } = await context.params;
  return handleDeactivatePromotionPackage(id);
}
