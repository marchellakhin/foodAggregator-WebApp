import { connection } from "next/server";
import { handleGetAdminCoreStats } from "@/lib/server/catalog/admin-stats-route-handler";

export async function GET() {
  await connection();
  return handleGetAdminCoreStats();
}
