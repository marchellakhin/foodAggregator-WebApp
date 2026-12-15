import { connection } from "next/server";
import { handleGetAdminSubmissionDetail } from "@/lib/server/submission/read-route-handler";

export async function GET(_request, context) {
  await connection();
  const { id } = await context.params;
  return handleGetAdminSubmissionDetail(id);
}
