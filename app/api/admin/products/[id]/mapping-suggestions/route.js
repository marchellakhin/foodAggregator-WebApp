import { connection } from "next/server";
import { handleAdminListMappingSuggestions } from "@/lib/server/catalog/admin-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminListMappingSuggestions(request, id);
}
