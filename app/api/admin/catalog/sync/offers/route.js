import { connection } from "next/server";
import { handleAdminListCatalogSyncOffers } from "@/lib/server/catalog/sync/admin-sync-route-handler";

export async function GET(request) {
  await connection();
  return handleAdminListCatalogSyncOffers(request);
}
