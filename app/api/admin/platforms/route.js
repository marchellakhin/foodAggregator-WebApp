import { connection } from "next/server";
import { handleAdminListPlatforms } from "@/lib/server/catalog/admin-route-handler";

export async function GET() {
  await connection();
  return handleAdminListPlatforms();
}
