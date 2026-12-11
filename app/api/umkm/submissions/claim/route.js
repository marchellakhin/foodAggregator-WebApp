import { handleApplicantSubmission } from "@/lib/server/submission/route-handler";
import { createClaimSubmission } from "@/lib/server/submission/submission.service";

export async function POST(request) {
  return handleApplicantSubmission(request, createClaimSubmission);
}
