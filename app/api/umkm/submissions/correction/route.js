import { handleApplicantSubmission } from "@/lib/server/submission/route-handler";
import { createCorrectionSubmission } from "@/lib/server/submission/submission.service";

export async function POST(request) {
  return handleApplicantSubmission(request, createCorrectionSubmission);
}
