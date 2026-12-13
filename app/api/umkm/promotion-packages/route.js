import { connection } from "next/server";
import { handleGetPromotionPackages } from "@/lib/server/promotion/package-route-handler";

export async function GET() {
  await connection();

  return handleGetPromotionPackages();
}