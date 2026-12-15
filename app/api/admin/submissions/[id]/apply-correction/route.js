import { connection } from "next/server";
import { handleApplyCorrection } from "@/lib/server/submission/action-route-handler";

export async function POST(_request, context) {
  await connection();
  const { id } = await context.params;
  return handleApplyCorrection(id);
}
