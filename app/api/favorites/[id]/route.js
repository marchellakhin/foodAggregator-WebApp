import { handleDeleteFavorite } from "@/lib/server/sprint3/personal-route-handler";

export async function DELETE(_request, context) {
  const { id } = await context.params;
  return handleDeleteFavorite(id);
}
