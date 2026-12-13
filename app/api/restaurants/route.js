import { connection } from "next/server";
import { handleListRestaurants } from "@/lib/server/catalog/route-handler";

export async function GET(request) {
  await connection();
  return handleListRestaurants(request);
}
