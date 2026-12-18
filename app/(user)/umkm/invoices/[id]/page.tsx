import { Suspense } from "react";
import LoadingState from "@/components/ui/loading-state";
import PromotionInvoice from "@/features/profile/components/promotion-invoice";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default function UmkmInvoicePage({ params }: PageProps) {
  return (
    <Suspense
      fallback={<LoadingState label="Loading invoice..." />}
    >
      <InvoiceContent params={params} />
    </Suspense>
  );
}

async function InvoiceContent({ params }: PageProps) {
  const { id } = await params;

  return <PromotionInvoice id={id} />;
}
