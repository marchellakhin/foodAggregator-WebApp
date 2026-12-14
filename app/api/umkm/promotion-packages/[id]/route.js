import { connection } from "next/server";
import { handleGetPromotionPackage } from "@/lib/server/promotion/package-route-handler";

export async function GET(_request, { params }) {
  await connection();

  const { id } = await params;
  return handleGetPromotionPackage(id);
}