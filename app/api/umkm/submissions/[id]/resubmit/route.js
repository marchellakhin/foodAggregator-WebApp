import { connection } from "next/server";
import { handleResubmitSubmission } from "@/lib/server/submission/action-route-handler";

export async function POST(request, context) {
  await connection();
  const { id } = await context.params;
  return handleResubmitSubmission(request, id);
}
