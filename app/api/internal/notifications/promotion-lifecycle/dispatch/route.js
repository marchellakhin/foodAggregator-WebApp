import { connection } from "next/server";
import { handlePromotionLifecycleDispatch } from "@/lib/server/notification/promotion-lifecycle-dispatch.route-handler.js";

export const maxDuration = 60;

export async function POST(request) {
  await connection();
  return handlePromotionLifecycleDispatch(request);
}
