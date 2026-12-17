import { notFound } from "next/navigation";
import ProductDetailExperience from "@/features/explore/components/product-detail-experience";
import { exploreService } from "@/features/explore/services";

interface MenuDetailPageProps {
  params: Promise<{ slug: string; menuId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function MenuDetailPage({ params, searchParams }: MenuDetailPageProps) {
  const { slug, menuId } = await params;
  const query = await searchParams;
  const restaurant = await exploreService.getRestaurantBySlug(slug);
  let product: any;
  try { product = await exploreService.getProduct(menuId); } catch (error: any) { if (error?.status !== 404 && error?.code !== "PRODUCT_NOT_FOUND") throw error; }
  const menu = product?.menu ?? restaurant?.menus.find((item) => item.id === menuId);
  if (!restaurant || !menu || !product || product.data.restaurantId !== restaurant.id) notFound();

  const returnParams = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (typeof value === "string") returnParams.set(key, value);
  return <ProductDetailExperience restaurant={restaurant} menu={menu} variantGroups={product.data.variantGroups} backHref={`/explore/${restaurant.slug}${returnParams.size ? `?${returnParams.toString()}` : ""}`} />;
}
