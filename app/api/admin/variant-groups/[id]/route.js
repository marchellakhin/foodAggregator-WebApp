import {
  handleAdminDeleteVariantGroup,
  handleAdminUpdateVariantGroup,
} from "@/lib/server/catalog/admin-route-handler";

export async function PATCH(request, context) {
  const { id } = await context.params;
  return handleAdminUpdateVariantGroup(request, id);
}

export async function DELETE(request, context) {
  const { id } = await context.params;
  return handleAdminDeleteVariantGroup(id);
}
