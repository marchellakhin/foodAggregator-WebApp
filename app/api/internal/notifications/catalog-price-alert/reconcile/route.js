import { connection } from "next/server";
import { handlePostCatalogPriceAlertReconciliation } from "@/lib/server/notification/catalog-price-alert.route-handler.js";

export const maxDuration = 30;

export async function POST(request) {
  await connection();
  return handlePostCatalogPriceAlertReconciliation(request);
}
