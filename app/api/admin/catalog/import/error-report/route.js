import { handleAdminImportErrorReport } from "@/lib/server/catalog/admin-route-handler";

export async function POST(request) {
  return handleAdminImportErrorReport(request);
}
