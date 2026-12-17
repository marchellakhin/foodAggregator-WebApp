import PromotionInvoice from "@/features/profile/components/promotion-invoice";
export default async function UmkmPaymentPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <PromotionInvoice id={id} checkout />; }
