import {
  handleAdminDeleteVariantOption,
  handleAdminUpdateVariantOption,
} from "@/lib/server/catalog/admin-route-handler";

export async function PATCH(request, context) {
  const { id } = await context.params;
  return handleAdminUpdateVariantOption(request, id);
}

export async function DELETE(request, context) {
  const { id } = await context.params;
  return handleAdminDeleteVariantOption(id);
}
