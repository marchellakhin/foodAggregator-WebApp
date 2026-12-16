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
  const menu = restaurant?.menus.find((item) => item.id === menuId);
  if (!restaurant || !menu) notFound();

  const returnParams = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (typeof value === "string") returnParams.set(key, value);
  return <ProductDetailExperience restaurant={restaurant} menu={menu} backHref={`/explore/${restaurant.slug}${returnParams.size ? `?${returnParams.toString()}` : ""}`} />;
}
