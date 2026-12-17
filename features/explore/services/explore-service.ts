export type ExploreCategoryIcon =
  | "coffee"
  | "noodles"
  | "rice"
  | "sweet"
  | "western";

export interface ExploreCategory {
  id: string;
  label: string;
  icon: ExploreCategoryIcon;
}

export interface PlatformPriceQuote {
  price: string;
  sourceType?: string;
  recordedAt?: string | null;
  availabilityStatus?: "available" | "unavailable" | "unknown";
  available?: boolean;
  additionalFeeEstimate?: string;
  isCheapest?: boolean;
  strikethrough?: boolean;
  note: string;
  subNote: string;
}

export interface PlatformPrices {
  gofood: PlatformPriceQuote;
  grabfood: PlatformPriceQuote;
  actionLabel: string;
}

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  category?: string;
  available?: boolean;
  imageUrl: string;
  imagePosition?: string;
  prices: PlatformPrices;
}

export interface RestaurantItem {
  id: string;
  slug: string;
  name: string;
  category: string;
  rating: string;
  distance: string;
  preparationTime: string;
  summary: string;
  imageUrl: string;
  imagePosition?: string;
  menus: MenuItem[];
}

export interface ExploreContent {
  categories: ExploreCategory[];
  restaurants: RestaurantItem[];
}

export interface ExploreService {
  getExploreContent(): Promise<ExploreContent>;
  getRestaurantBySlug(slug: string): Promise<RestaurantItem | undefined>;
  getProduct(id: string): Promise<any>;
}
