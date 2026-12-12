import { connection } from "next/server";
import { handleGetNotifications } from "@/lib/server/notification/route-handler";

export async function GET(request) {
  await connection();

  return handleGetNotifications(request);
}