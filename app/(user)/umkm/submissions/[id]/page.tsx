import SubmissionDetail from "@/features/profile/components/submission-detail";
export default async function UmkmSubmissionDetailPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <SubmissionDetail id={id} />; }
