import type { ExploreService } from "@/features/explore/services/explore-service";
import { exploreContent, restaurantsCatalog } from "@/mocks/explore/content";

export const mockExploreService: ExploreService = {
  async getExploreContent() {
    return exploreContent;
  },
  async getRestaurantBySlug(slug: string) {
    return restaurantsCatalog.find((restaurant) => restaurant.slug === slug);
  },
  async getProduct(id: string) {
    const restaurant = restaurantsCatalog.find((item) =>
      item.menus.some((menu) => menu.id === id)
    );
    const menu = restaurant?.menus.find((item) => item.id === id);
    return { data: null, menu };
  },
};
