import { connection } from "next/server";
import { handleGetPromotionFeed } from "@/lib/server/promotion/promotion-feed-route-handler";

export async function GET(request) {
  await connection();
  return handleGetPromotionFeed(request);
}
