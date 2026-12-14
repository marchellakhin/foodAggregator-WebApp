import { connection } from "next/server";
import { handleListUserSubmissions } from "@/lib/server/submission/read-route-handler";

export async function GET(request) {
  await connection();
  return handleListUserSubmissions(request);
}
