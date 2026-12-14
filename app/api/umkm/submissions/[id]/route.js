import { connection } from "next/server";
import { handleGetSubmissionDetail } from "@/lib/server/submission/read-route-handler";

export async function GET(_request, { params }) {
  await connection();

  const { id } = await params;
  return handleGetSubmissionDetail(id);
}
