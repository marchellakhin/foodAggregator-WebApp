import { handleSetPrimaryAddress } from "@/lib/server/sprint3/personal-route-handler";

export async function POST(_request, context) {
  const { id } = await context.params;
  return handleSetPrimaryAddress(id);
}
