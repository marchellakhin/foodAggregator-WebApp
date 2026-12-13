import { handleAdminImportPreview } from "@/lib/server/catalog/admin-route-handler";

export async function POST(request) {
  return handleAdminImportPreview(request);
}
