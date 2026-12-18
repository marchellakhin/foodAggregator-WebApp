import { Suspense } from "react";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import LoadingState from "@/components/ui/loading-state";
import ProductDetailExperience from "@/features/explore/components/product-detail-experience";
import { exploreService } from "@/features/explore/services";
import type { ExploreProductResult } from "@/features/explore/services/explore-service";
import { getCurrentUser } from "@/lib/auth";

interface MenuDetailPageProps {
  params: Promise<{ slug: string; menuId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function isProductNotFound(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { status?: unknown; code?: unknown };
  return candidate.status === 404 || candidate.code === "PRODUCT_NOT_FOUND";
}

export default function MenuDetailPage(props: MenuDetailPageProps) {
  return (
    <Suspense fallback={<LoadingState label="Loading menu details..." />}>
      <MenuDetailContent {...props} />
    </Suspense>
  );
}

async function MenuDetailContent({
  params,
  searchParams,
}: MenuDetailPageProps) {
  // Product and restaurant queries use request-time Supabase access.
  await io();

  const { slug, menuId } = await params;
  const query = await searchParams;
  const [restaurant, user] = await Promise.all([
    exploreService.getRestaurantBySlug(slug),
    getCurrentUser(),
  ]);

  let product: ExploreProductResult | null = null;
  try {
    product = await exploreService.getProduct(menuId);
  } catch (error: unknown) {
    if (!isProductNotFound(error)) throw error;
  }

  const menu =
    product?.menu ?? restaurant?.menus.find((item) => item.id === menuId);

  if (
    !restaurant ||
    !menu ||
    !product ||
    product.data.restaurantId !== restaurant.id
  ) {
    notFound();
  }

  const returnParams = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string") returnParams.set(key, value);
  }

  return (
    <ProductDetailExperience
      restaurant={restaurant}
      menu={menu}
      variantGroups={product.data.variantGroups}
      backHref={`/explore/${restaurant.slug}${returnParams.size ? `?${returnParams.toString()}` : ""}`}
      isAuthenticated={Boolean(user)}
    />
  );
}
