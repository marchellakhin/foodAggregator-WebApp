import type { ExploreService } from "@/features/explore/services/explore-service";
import { exploreContent, restaurantsCatalog } from "@/mocks/explore/content";

export const mockExploreService: ExploreService = {
  async getExploreContent() {
    return exploreContent;
  },
  async getRestaurantBySlug(slug: string) {
    return restaurantsCatalog.find((restaurant) => restaurant.slug === slug);
  },
};
