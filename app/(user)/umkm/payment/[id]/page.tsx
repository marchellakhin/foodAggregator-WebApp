import { Suspense } from "react";
import LoadingState from "@/components/ui/loading-state";
import PromotionInvoice from "@/features/profile/components/promotion-invoice";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default function UmkmPaymentPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={<LoadingState label="Memuat halaman pembayaran..." />}
    >
      <PaymentContent params={params} />
    </Suspense>
  );
}

async function PaymentContent({ params }: PageProps) {
  const { id } = await params;

  return <PromotionInvoice id={id} checkout />;
}
