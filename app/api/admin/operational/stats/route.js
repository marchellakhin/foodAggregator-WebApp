import { connection } from "next/server";
import { handleGetP3OperationalStats } from "@/lib/server/operational/admin-operational-route-handler";

export async function GET() {
  await connection();
  return handleGetP3OperationalStats();
}
