import { createClient } from "@/lib/supabase/server";
import { listCategories, listRestaurants, listRestaurantProducts, getRestaurantByIdentifier, getProductById } from "@/lib/server/catalog/catalog.service.js";
import type { ExploreCategory, ExploreContent, ExploreService, MenuItem, PlatformPriceQuote, RestaurantItem } from "./explore-service";

const money = (value: number | null | undefined) => value == null ? "Unavailable" : `Rp${value.toLocaleString("en-US")}`;
const iconFor = (name: string): ExploreCategory["icon"] => {
  const value = name.toLocaleLowerCase("id-ID");
  if (/kopi|minum|teh/.test(value)) return "coffee";
  if (/western|pizza|burger|pasta/.test(value)) return "western";
  if (/dessert|manis|roti|kue|camilan|gorengan/.test(value)) return "sweet";
  if (/mie|bakmi|bakso|soto|sup|rawon|berkuah/.test(value)) return "noodles";
  return "rice";
};
const mapMenu = (product: any): MenuItem => {
  const summaries = product.platformOffers
    ? product.platformOffers.map((offer: any) => ({ code: offer.platform?.code, price: offer.latestPrice?.price ?? null, availability: offer.latestAvailability?.status ?? "unknown", sourceType: offer.latestPrice?.sourceType ?? offer.latestAvailability?.sourceType, recordedAt: offer.latestPrice?.recordedAt ?? offer.latestAvailability?.recordedAt }))
    : product.platforms ?? [];
  const platforms: Record<string, any> = Object.fromEntries(summaries.map((offer: any) => [offer.code, offer]));
  const quote = (code: "gofood" | "grabfood"): PlatformPriceQuote => {
    const offer = platforms[code];
    const available = offer?.availability === "available";
    return { price: money(offer?.price), available, availabilityStatus: offer?.availability ?? "unknown", sourceType: offer?.sourceType, recordedAt: offer?.recordedAt, note: offer?.sourceType === "demo" ? "Simulated price" : "Catalog price", subNote: offer?.recordedAt ? `Updated ${new Date(offer.recordedAt).toLocaleString("en-US")}` : "Update time unavailable" };
  };
  const gofood = quote("gofood"); const grabfood = quote("grabfood");
  const priced = [gofood, grabfood].filter(item => item.available && item.price !== "Unavailable").sort((a,b) => Number(a.price.replace(/[^0-9]/g,""))-Number(b.price.replace(/[^0-9]/g,"")));
  if (priced.length) priced[0].isCheapest = true;
  return { id: product.id, name: product.name, description: product.description ?? "", category: product.category?.name ?? "Menu utama", imageUrl: product.imageUrl ?? "", available: summaries.some((offer: any) => offer.availability === "available"), prices: { gofood, grabfood, actionLabel: "Lihat perbandingan" } };
};
const mapRestaurant = (row: any, menus: MenuItem[] = []): RestaurantItem => ({ id: row.id, slug: row.slug ?? row.id, name: row.name, category: menus[0]?.category ?? "Restaurant", rating: "—", distance: row.address ?? "Address unavailable", preparationTime: "Unavailable", summary: row.description ?? row.address ?? "", imageUrl: row.imageUrl ?? "", menus });

export const exploreService: ExploreService = {
  async getExploreContent(): Promise<ExploreContent> {
    const db = await createClient();
    const [{ items: categories }, restaurants] = await Promise.all([
      listCategories({ supabaseClient: db }),
      listRestaurants({ supabaseClient: db, page: 1, pageSize: 100, from: 0, to: 99, keyword: null, categoryId: null, platform: null, sort: "name_asc" }),
    ]);
    const items: ExploreCategory[] = [{ id: "all", label: "All", icon: "rice" }, ...categories.map((category: any) => ({ id: category.id, label: category.name, icon: iconFor(category.name) }))];
    const enriched = await Promise.all(restaurants.items.map(async (row: any) => {
      const result = await listRestaurantProducts({ supabaseClient: db, identifier: row.slug ?? row.id, page: 1, pageSize: 100, from: 0, to: 99, keyword: null, categoryId: null, platform: null, sort: "name_asc" });
      return mapRestaurant(row, result.items.map(mapMenu));
    }));
    return { categories: items, restaurants: enriched };
  },
  async getRestaurantBySlug(slug: string): Promise<RestaurantItem | undefined> {
    const db = await createClient();
    try {
      const restaurant = await getRestaurantByIdentifier({ supabaseClient: db, identifier: slug });
      const products = await listRestaurantProducts({ supabaseClient: db, identifier: slug, page: 1, pageSize: 100, from: 0, to: 99, keyword: null, categoryId: null, platform: null, sort: "name_asc" });
      return mapRestaurant(restaurant, products.items.map(mapMenu));
    } catch (error: any) {
      if (error?.status === 404 || error?.code === "RESTAURANT_NOT_FOUND") return undefined;
      throw error;
    }
  },
  async getProduct(id: string) {
    const db = await createClient();
    const data = await getProductById({ supabaseClient: db, productId: id });
    return { data, menu: mapMenu(data) };
  },
};
