import {
  handleListSubmissionAttachments,
  handleUploadSubmissionAttachment,
} from "@/lib/server/storage/route-handler";

export async function GET(_request, { params }) {
  const { id } = await params;
  return handleListSubmissionAttachments(id);
}

export async function POST(request, { params }) {
  const { id } = await params;
  return handleUploadSubmissionAttachment(request, id);
}
