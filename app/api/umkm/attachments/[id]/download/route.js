import { handleCreateAttachmentDownloadUrl } from "@/lib/server/storage/route-handler";

export async function GET(_request, { params }) {
  const { id } = await params;
  return handleCreateAttachmentDownloadUrl(id);
}
