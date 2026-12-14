import { connection } from "next/server";
import { handleListAdminSubmissions } from "@/lib/server/submission/read-route-handler";

export async function GET(request) {
  await connection();
  return handleListAdminSubmissions(request);
}
