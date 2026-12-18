import { Suspense } from "react";
import LoadingState from "@/components/ui/loading-state";
import SubmissionDetail from "@/features/profile/components/submission-detail";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default function UmkmSubmissionDetailPage({
  params,
}: PageProps) {
  return (
    <Suspense
      fallback={
        <LoadingState label="Loading submission details..." />
      }
    >
      <SubmissionDetailContent params={params} />
    </Suspense>
  );
}

async function SubmissionDetailContent({
  params,
}: PageProps) {
  const { id } = await params;

  return <SubmissionDetail id={id} />;
}
