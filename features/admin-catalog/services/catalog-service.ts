import { apiRequest } from "@/lib/api/client";

export type CatalogKind = "restaurants" | "menus" | "categories" | "variants";

export interface RestaurantRow {
  id: string;
  name: string;
  slug?: string | null;
  description?: string | null;
  address?: string | null;
  imageUrl?: string | null;
  isActive: boolean;
}

export interface ProductRow {
  id: string;
  restaurantId: string;
  categoryId?: string | null;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  isActive: boolean;
  category?: { id: string; name: string } | null;
}

export interface CategoryRow {
  id: string;
  name: string;
  description?: string | null;
  isActive: boolean;
}

export interface VariantGroupRow {
  id: string;
  productId: string;
  name: string;
  isRequired: boolean;
  minSelect: number;
  maxSelect: number;
  isActive: boolean;
  options: VariantOptionRow[];
}

export interface VariantOptionRow {
  id: string;
  variantGroupId: string;
  name: string;
  additionalPrice: number;
  isActive: boolean;
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
}

export interface CatalogList<T> {
  items: T[];
  pagination?: Pagination;
}

export interface CatalogImageResult {
  entity: "restaurants" | "products";
  id: string;
  imageUrl: string | null;
  oldImageDeleted?: boolean;
  oldImageRetained?: boolean;
  storageDeleted?: boolean;
  storageRetained?: boolean;
}

export const catalogService = {
  listRestaurants(params: URLSearchParams) {
    return apiRequest<CatalogList<RestaurantRow>>(`/api/admin/restaurants?${params}`);
  },
  createRestaurant(body: Record<string, unknown>) {
    return apiRequest<RestaurantRow>("/api/admin/restaurants", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  updateRestaurant(id: string, body: Record<string, unknown>) {
    return apiRequest<RestaurantRow>(`/api/admin/restaurants/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },
  deleteRestaurant(id: string) {
    return apiRequest(`/api/admin/restaurants/${id}`, { method: "DELETE" });
  },
  listProducts(params: URLSearchParams) {
    return apiRequest<CatalogList<ProductRow>>(`/api/admin/products?${params}`);
  },
  createProduct(body: Record<string, unknown>) {
    return apiRequest<ProductRow>("/api/admin/products", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  updateProduct(id: string, body: Record<string, unknown>) {
    return apiRequest<ProductRow>(`/api/admin/products/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },
  deleteProduct(id: string) {
    return apiRequest(`/api/admin/products/${id}`, { method: "DELETE" });
  },
  listCategories() {
    return apiRequest<CatalogList<CategoryRow>>("/api/admin/categories");
  },
  createCategory(body: Record<string, unknown>) {
    return apiRequest<CategoryRow>("/api/admin/categories", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  updateCategory(id: string, body: Record<string, unknown>) {
    return apiRequest<CategoryRow>(`/api/admin/categories/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },
  deleteCategory(id: string) {
    return apiRequest(`/api/admin/categories/${id}`, { method: "DELETE" });
  },
  uploadCatalogImage(
    entity: "restaurants" | "products",
    id: string,
    file: File
  ) {
    const body = new FormData();
    body.set("file", file);
    return apiRequest<CatalogImageResult>(
      `/api/admin/catalog/images/${entity}/${id}`,
      { method: "POST", body }
    );
  },
  deleteCatalogImage(entity: "restaurants" | "products", id: string) {
    return apiRequest<CatalogImageResult>(
      `/api/admin/catalog/images/${entity}/${id}`,
      { method: "DELETE" }
    );
  },
  listVariantGroups(productId: string) {
    return apiRequest<CatalogList<VariantGroupRow>>(
      `/api/admin/products/${productId}/variant-groups`
    );
  },
  createVariantGroup(productId: string, body: Record<string, unknown>) {
    return apiRequest<VariantGroupRow>(
      `/api/admin/products/${productId}/variant-groups`,
      { method: "POST", body: JSON.stringify(body) }
    );
  },
  updateVariantGroup(id: string, body: Record<string, unknown>) {
    return apiRequest<VariantGroupRow>(`/api/admin/variant-groups/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },
  deleteVariantGroup(id: string) {
    return apiRequest(`/api/admin/variant-groups/${id}`, { method: "DELETE" });
  },
  listVariantOptions(groupId: string) {
    return apiRequest<CatalogList<VariantOptionRow>>(
      `/api/admin/variant-groups/${groupId}/options`
    );
  },
  createVariantOption(groupId: string, body: Record<string, unknown>) {
    return apiRequest<VariantOptionRow>(
      `/api/admin/variant-groups/${groupId}/options`,
      { method: "POST", body: JSON.stringify(body) }
    );
  },
  updateVariantOption(id: string, body: Record<string, unknown>) {
    return apiRequest<VariantOptionRow>(`/api/admin/variant-options/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },
  deleteVariantOption(id: string) {
    return apiRequest(`/api/admin/variant-options/${id}`, { method: "DELETE" });
  },
};
