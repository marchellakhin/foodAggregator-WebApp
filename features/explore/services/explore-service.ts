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
  productUrl?: string | null;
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

export type OpeningHoursDayKey =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export interface OpeningHoursInterval {
  open: string;
  close: string;
}

export type WeeklyOpeningHours = Partial<
  Record<OpeningHoursDayKey, OpeningHoursInterval[]>
>;

export interface RestaurantItem {
  id: string;
  slug: string;
  name: string;
  category: string;
  rating: string | null;
  openingHours?: WeeklyOpeningHours | null;
  distance: string;
  preparationTime: string;
  summary: string;
  imageUrl: string;
  imagePosition?: string;
  menus: MenuItem[];
}

export interface ExploreCategoryOption {
  id: string;
  name: string;
}

export interface ExploreVariantOption {
  id: string;
  name: string;
  additionalPrice: number;
  isActive?: boolean;
}

export interface ExploreVariantGroup {
  id: string;
  name: string;
  isRequired: boolean;
  minSelect: number;
  maxSelect: number;
  options: ExploreVariantOption[];
  isActive?: boolean;
}

export interface ExploreProductData {
  id: string;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string | null;
  categoryId: string | null;
  category: ExploreCategoryOption | null;
  name: string;
  description: string | null;
  imageUrl: string | null;
  isActive: boolean;
  isVisible: boolean;
  availability: {
    isVisible: boolean;
    [key: string]: unknown;
  };
  variantGroups: ExploreVariantGroup[];
  platformOffers: Array<{
    id: string;
    platform: { id: string; code: string; name: string } | null;
    externalProductId: string | null;
    productUrl: string | null;
    isActive: boolean;
    latestPrice: {
      price: number | null;
      currency: string;
      recordedAt: string | null;
      sourceType: string;
    } | null;
    latestAvailability: {
      status: string;
      recordedAt: string | null;
      sourceType: string;
    } | null;
  }>;
}

export interface ExploreProductResult {
  data: ExploreProductData;
  menu: MenuItem;
}

export interface ExploreContent {
  categories: ExploreCategory[];
  restaurants: RestaurantItem[];
}

export interface ExploreService {
  getExploreContent(): Promise<ExploreContent>;
  getRestaurantBySlug(slug: string): Promise<RestaurantItem | undefined>;
  getProduct(id: string): Promise<ExploreProductResult>;
}
