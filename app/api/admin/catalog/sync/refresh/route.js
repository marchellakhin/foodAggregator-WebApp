import { handleAdminRefreshCatalogSync } from "@/lib/server/catalog/sync/admin-sync-route-handler";

export async function POST(request) {
  return handleAdminRefreshCatalogSync(request);
}
