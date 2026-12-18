import { connection } from "next/server";
import { handleGetAdminCatalogPriceAlerts } from "@/lib/server/notification/catalog-price-alert.route-handler.js";

export async function GET(request) {
  await connection();
  return handleGetAdminCatalogPriceAlerts(request);
}
