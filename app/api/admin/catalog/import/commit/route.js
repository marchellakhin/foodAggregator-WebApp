import { handleAdminImportCommit } from "@/lib/server/catalog/admin-route-handler";

export async function POST(request) {
  return handleAdminImportCommit(request);
}
