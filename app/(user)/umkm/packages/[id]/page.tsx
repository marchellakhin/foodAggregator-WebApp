import { Suspense } from "react";
import LoadingState from "@/components/ui/loading-state";
import PromotionPackageBrowser from "@/features/profile/components/promotion-package-browser";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default function UmkmPackageDetailPage({
  params,
}: PageProps) {
  return (
    <Suspense
      fallback={<LoadingState label="Loading promotion package..." />}
    >
      <PackageContent params={params} />
    </Suspense>
  );
}

async function PackageContent({ params }: PageProps) {
  const { id } = await params;

  return <PromotionPackageBrowser packageId={id} />;
}
