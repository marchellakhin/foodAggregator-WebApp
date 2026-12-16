import { connection } from "next/server";
import { handleAdminCatalogSyncStatus } from "@/lib/server/catalog/sync/admin-sync-route-handler";

export async function GET() {
  await connection();
  return handleAdminCatalogSyncStatus();
}
