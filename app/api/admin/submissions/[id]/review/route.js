import { connection } from "next/server";
import { handleReviewSubmission } from "@/lib/server/submission/action-route-handler";

export async function PATCH(request, context) {
  await connection();
  const { id } = await context.params;
  return handleReviewSubmission(request, id);
}
