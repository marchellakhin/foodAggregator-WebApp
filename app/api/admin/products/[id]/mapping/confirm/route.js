import { handleAdminConfirmMapping } from "@/lib/server/catalog/admin-route-handler";

export async function POST(request, context) {
  const { id } = await context.params;
  return handleAdminConfirmMapping(request, id);
}
