import PromotionPackageBrowser from "@/features/profile/components/promotion-package-browser";
export default async function UmkmPackageDetailPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <PromotionPackageBrowser packageId={id} />; }
