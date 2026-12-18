import { connection } from "next/server";
import { handleAdminImportTemplate } from "@/lib/server/catalog/admin-route-handler";

export async function GET(request) {
  await connection();
  return handleAdminImportTemplate(request);
}
