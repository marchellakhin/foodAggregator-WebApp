import {
  handleDeleteAddress,
  handleUpdateAddress,
} from "@/lib/server/sprint3/personal-route-handler";

export async function PATCH(request, context) {
  const { id } = await context.params;
  return handleUpdateAddress(request, id);
}

export async function DELETE(_request, context) {
  const { id } = await context.params;
  return handleDeleteAddress(id);
}
