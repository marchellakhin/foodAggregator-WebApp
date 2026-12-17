import { createClient } from "@/lib/supabase/server";
import {
  getProductById,
  getRestaurantByIdentifier,
  listCategories,
  listRestaurantProducts,
  listRestaurants,
} from "@/lib/server/catalog/catalog.service.js";
import type {
  ExploreCategory,
  ExploreContent,
  ExploreProductData,
  ExploreProductResult,
  ExploreService,
  MenuItem,
  PlatformPriceQuote,
  RestaurantItem,
  WeeklyOpeningHours,
} from "./explore-service";

type CatalogCategory = {
  id: string;
  name: string;
  description?: string | null;
};

type CatalogRestaurant = {
  id: string;
  slug?: string | null;
  name: string;
  description?: string | null;
  address?: string | null;
  imageUrl?: string | null;
  rating?: string | null;
  openingHours?: WeeklyOpeningHours | null;
};

type CatalogPlatformSummary = {
  code: string | null;
  name?: string | null;
  price: number | null;
  availability: string;
  currency?: string;
  sourceType?: string | null;
  recordedAt?: string | null;
  productUrl?: string | null;
};

type CatalogPlatformOffer = {
  platform: { code: string; name: string } | null;
  productUrl?: string | null;
  latestPrice: {
    price: number | null;
    sourceType: string;
    recordedAt: string | null;
  } | null;
  latestAvailability: {
    status: string;
    sourceType: string;
    recordedAt: string | null;
  } | null;
};

type CatalogProduct = {
  id: string;
  name: string;
  description?: string | null;
  category?: { id?: string; name: string } | null;
  imageUrl?: string | null;
  platformOffers?: CatalogPlatformOffer[];
  platforms?: CatalogPlatformSummary[];
};

type NormalizedPlatformOffer = {
  code: string | null;
  price: number | null;
  availability: string;
  sourceType?: string | null;
  recordedAt?: string | null;
  productUrl?: string | null;
};

type CatalogList<T> = { items: T[] };
type CatalogProductList = CatalogList<CatalogProduct>;

const money = (value: number | null | undefined) =>
  value == null ? "Unavailable" : `Rp${value.toLocaleString("en-US")}`;

const iconFor = (name: string): ExploreCategory["icon"] => {
  const value = name.toLocaleLowerCase("id-ID");
  if (/kopi|minum|teh/.test(value)) return "coffee";
  if (/western|pizza|burger|pasta/.test(value)) return "western";
  if (/dessert|manis|roti|kue|camilan|gorengan/.test(value)) return "sweet";
  if (/mie|bakmi|bakso|soto|sup|rawon|berkuah/.test(value)) return "noodles";
  return "rice";
};

function mapMenu(product: CatalogProduct): MenuItem {
  const summaries: NormalizedPlatformOffer[] = product.platformOffers
    ? product.platformOffers.map((offer) => ({
        code: offer.platform?.code ?? null,
        price: offer.latestPrice?.price ?? null,
        availability: offer.latestAvailability?.status ?? "unknown",
        sourceType:
          offer.latestPrice?.sourceType ??
          offer.latestAvailability?.sourceType,
        recordedAt:
          offer.latestPrice?.recordedAt ??
          offer.latestAvailability?.recordedAt,
        productUrl: offer.productUrl ?? null,
      }))
    : (product.platforms ?? []).map((offer) => ({
        code: offer.code,
        price: offer.price,
        availability: offer.availability,
        sourceType: offer.sourceType,
        recordedAt: offer.recordedAt,
        productUrl: offer.productUrl ?? null,
      }));

  const platforms = new Map<string, NormalizedPlatformOffer>();
  for (const offer of summaries) {
    if (offer.code) platforms.set(offer.code, offer);
  }

  const quote = (code: "gofood" | "grabfood"): PlatformPriceQuote => {
    const offer = platforms.get(code);
    const available = offer?.availability === "available";

    return {
      price: money(offer?.price),
      productUrl: offer?.productUrl ?? null,
      available,
      availabilityStatus:
        offer?.availability === "available" ||
        offer?.availability === "unavailable"
          ? offer.availability
          : "unknown",
      sourceType: offer?.sourceType ?? undefined,
      recordedAt: offer?.recordedAt ?? null,
      note: offer?.sourceType === "demo" ? "Simulated price" : "Catalog price",
      subNote: offer?.recordedAt
        ? `Updated ${new Date(offer.recordedAt).toLocaleString("en-US")}`
        : "Update time unavailable",
    };
  };

  const gofood = quote("gofood");
  const grabfood = quote("grabfood");
  const priced = [gofood, grabfood]
    .filter((item) => item.available && item.price !== "Unavailable")
    .sort(
      (a, b) =>
        Number(a.price.replace(/[^0-9]/g, "")) -
        Number(b.price.replace(/[^0-9]/g, ""))
    );

  if (priced.length > 0) priced[0].isCheapest = true;

  return {
    id: product.id,
    name: product.name,
    description: product.description ?? "",
    category: product.category?.name ?? "Menu utama",
    imageUrl: product.imageUrl ?? "",
    available: summaries.some((offer) => offer.availability === "available"),
    prices: { gofood, grabfood, actionLabel: "Lihat perbandingan" },
  };
}

function mapRestaurant(
  row: CatalogRestaurant,
  menus: MenuItem[] = []
): RestaurantItem {
  return {
    id: row.id,
    slug: row.slug ?? row.id,
    name: row.name,
    category: menus[0]?.category ?? "Restaurant",
    rating: row.rating ?? null,
    openingHours: row.openingHours ?? null,
    distance: row.address ?? "Address unavailable",
    preparationTime: "Unavailable",
    summary: row.description ?? row.address ?? "",
    imageUrl: row.imageUrl ?? "",
    menus,
  };
}

function isNotFoundError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { status?: unknown; code?: unknown };
  return (
    candidate.status === 404 || candidate.code === "RESTAURANT_NOT_FOUND"
  );
}

export const exploreService: ExploreService = {
  async getExploreContent(): Promise<ExploreContent> {
    const db = await createClient();
    const [categoryResult, restaurantResult] = await Promise.all([
      listCategories({ supabaseClient: db }) as Promise<CatalogList<CatalogCategory>>,
      listRestaurants({
        supabaseClient: db,
        page: 1,
        pageSize: 100,
        from: 0,
        to: 99,
        keyword: null,
        categoryId: null,
        platform: null,
        sort: "name_asc",
      }) as Promise<CatalogList<CatalogRestaurant>>,
    ]);

    const categories: ExploreCategory[] = [
      { id: "all", label: "All", icon: "rice" },
      ...categoryResult.items.map((category) => ({
        id: category.id,
        label: category.name,
        icon: iconFor(category.name),
      })),
    ];

    const restaurants = await Promise.all(
      restaurantResult.items.map(async (row) => {
        const result = (await listRestaurantProducts({
          supabaseClient: db,
          identifier: row.slug ?? row.id,
          page: 1,
          pageSize: 100,
          from: 0,
          to: 99,
          keyword: null,
          categoryId: null,
          platform: null,
          sort: "name_asc",
        })) as CatalogProductList;

        return mapRestaurant(row, result.items.map(mapMenu));
      })
    );

    return { categories, restaurants };
  },

  async getRestaurantBySlug(
    slug: string
  ): Promise<RestaurantItem | undefined> {
    const db = await createClient();

    try {
      const restaurant = (await getRestaurantByIdentifier({
        supabaseClient: db,
        identifier: slug,
      })) as CatalogRestaurant;
      const products = (await listRestaurantProducts({
        supabaseClient: db,
        identifier: slug,
        page: 1,
        pageSize: 100,
        from: 0,
        to: 99,
        keyword: null,
        categoryId: null,
        platform: null,
        sort: "name_asc",
      })) as CatalogProductList;

      return mapRestaurant(restaurant, products.items.map(mapMenu));
    } catch (error: unknown) {
      if (isNotFoundError(error)) return undefined;
      throw error;
    }
  },

  async getProduct(id: string): Promise<ExploreProductResult> {
    const db = await createClient();
    const data = (await getProductById({
      supabaseClient: db,
      productId: id,
    })) as ExploreProductData;

    return { data, menu: mapMenu(data) };
  },
};
