import { handleGetNotifications } from "@/lib/server/notification/route-handler";

export async function GET(request) {
  return handleGetNotifications(request);
}
