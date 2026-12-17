import type {
  ExploreProductData,
  ExploreService,
} from "@/features/explore/services/explore-service";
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
      item.menus.some((menu) => menu.id === id),
    );
    const menu = restaurant?.menus.find((item) => item.id === id);

    if (!restaurant || !menu) {
      throw Object.assign(new Error("Product not found."), {
        status: 404,
        code: "PRODUCT_NOT_FOUND",
      });
    }

    const data: ExploreProductData = {
      id: menu.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantSlug: restaurant.slug,
      categoryId: null,
      category: menu.category ? { id: menu.category, name: menu.category } : null,
      name: menu.name,
      description: menu.description,
      imageUrl: menu.imageUrl,
      isActive: menu.available !== false,
      isVisible: true,
      availability: { isVisible: menu.available !== false },
      variantGroups: [],
      platformOffers: [],
    };

    return { data, menu };
  },
};
