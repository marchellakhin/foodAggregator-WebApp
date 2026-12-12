import { handleMarkNotificationAsRead } from "@/lib/server/notification/route-handler";

export async function PATCH(request, context) {
  const { id } = await context.params;
  return handleMarkNotificationAsRead(request, id);
}
