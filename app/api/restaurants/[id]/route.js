import { connection } from "next/server";
import { handleGetRestaurant } from "@/lib/server/catalog/route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleGetRestaurant(id);
}
