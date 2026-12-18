import { connection } from "next/server";
import { handleListCategories } from "@/lib/server/catalog/route-handler";

export async function GET() {
  await connection();
  return handleListCategories();
}
