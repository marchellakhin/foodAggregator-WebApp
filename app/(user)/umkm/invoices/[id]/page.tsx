import PromotionInvoice from "@/features/profile/components/promotion-invoice";
export default async function UmkmInvoicePage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <PromotionInvoice id={id} />; }
