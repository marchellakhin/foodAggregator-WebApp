import { connection } from "next/server";
import { handleInternalCatalogSync } from "@/lib/server/catalog/sync/admin-sync-route-handler";

export async function GET(request) {
  await connection();
  return handleInternalCatalogSync(request);
}

export async function POST(request) {
  return handleInternalCatalogSync(request);
}
