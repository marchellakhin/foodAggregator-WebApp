import test from "node:test";
import assert from "node:assert/strict";

import {
  appendOfferAvailability,
  appendOfferPrice,
  createCategory,
  createProduct,
  createRestaurant,
  createVariantGroup,
  createVariantOption,
  deleteCategory,
  deleteProduct,
  deleteRestaurant,
  deleteVariantGroup,
  deleteVariantOption,
  getAdminRestaurant,
  listAdminRestaurants,
  listOfferPrices,
  updateCategory,
  updateProduct,
  updateRestaurant,
  updateVariantGroup,
  updateVariantOption,
} from "../lib/server/catalog/catalog-admin.service.js";
import { createFakeSupabase } from "./helpers/fake-supabase.mjs";

const restaurantId = "11111111-1111-4111-8111-111111111101";
const categoryId = "22222222-2222-4222-8222-222222222201";
const productId = "33333333-3333-4333-8333-333333333301";
const groupId = "44444444-4444-4444-8444-444444444401";
const optionId = "55555555-5555-4555-8555-555555555501";
const offerId = "66666666-6666-4666-8666-666666666601";

const restaurantRow = {
  id: restaurantId,
  slug: "demo-dapur-pandan",
  name: "DEMO Dapur Pandan",
  description: "Restoran demo.",
  address: "Jl. Demo No. 1",
  image_url: null,
  is_active: true,
  created_at: "2026-12-12T00:00:00.000Z",
  updated_at: "2026-12-12T00:00:00.000Z",
};

const categoryRow = {
  id: categoryId,
  name: "Makanan Utama",
  description: "Kategori demo.",
  is_active: true,
};

const productRow = {
  id: productId,
  restaurant_id: restaurantId,
  category_id: categoryId,
  name: "DEMO Nasi Ayam",
  description: "Menu demo.",
  image_url: null,
  is_active: true,
  created_at: "2026-12-12T00:00:00.000Z",
  updated_at: "2026-12-12T00:00:00.000Z",
};

test("createRestaurant generates a unique slug and returns admin fields", async () => {
  const supabaseClient = createFakeSupabase({ tables: { restaurants: [] } });

  const result = await createRestaurant({
    supabaseClient,
    body: {
      name: "Warung Baru",
      address: "Jl. Baru No. 10",
      description: "Restoran baru.",
    },
  });

  assert.equal(result.slug, "warung-baru");
  assert.equal(result.name, "Warung Baru");
  assert.equal(result.isActive, true);
  assert.equal(typeof result.createdAt, "string");
  assert.equal(supabaseClient.records.restaurants.length, 1);
});

test("createRestaurant honors an explicit available slug", async () => {
  const supabaseClient = createFakeSupabase({ tables: { restaurants: [] } });

  const result = await createRestaurant({
    supabaseClient,
    body: { name: "Warung Baru", slug: "warung-pilihan" },
  });

  assert.equal(result.slug, "warung-pilihan");
});

test("updateRestaurant applies a partial patch without clearing other fields", async () => {
  const supabaseClient = createFakeSupabase({
    tables: { restaurants: [restaurantRow] },
  });

  const result = await updateRestaurant({
    supabaseClient,
    restaurantId,
    body: { name: "DEMO Dapur Pandan Baru" },
  });

  assert.equal(result.name, "DEMO Dapur Pandan Baru");
  assert.equal(result.address, "Jl. Demo No. 1");
  assert.equal(result.slug, "demo-dapur-pandan");
});

test("updateRestaurant rejects an empty patch", async () => {
  const supabaseClient = createFakeSupabase({
    tables: { restaurants: [restaurantRow] },
  });

  await assert.rejects(
    () =>
      updateRestaurant({
        supabaseClient,
        restaurantId,
        body: {},
      }),
    (error) => error.code === "INVALID_INPUT"
  );
});

test("deleteRestaurant and deleteProduct are soft deletes", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      restaurants: [restaurantRow],
      products: [productRow],
    },
  });

  const deletedRestaurant = await deleteRestaurant({
    supabaseClient,
    restaurantId,
  });
  const deletedProduct = await deleteProduct({
    supabaseClient,
    productId,
  });

  assert.equal(deletedRestaurant.isActive, false);
  assert.equal(deletedProduct.isActive, false);
  assert.equal(supabaseClient.records.restaurants[0].is_active, false);
  assert.equal(supabaseClient.records.products[0].is_active, false);
});

test("getAdminRestaurant returns 404 for a missing restaurant", async () => {
  const supabaseClient = createFakeSupabase({ tables: { restaurants: [] } });

  await assert.rejects(
    () =>
      getAdminRestaurant({
        supabaseClient,
        restaurantId,
      }),
    (error) => {
      assert.equal(error.code, "RESTAURANT_NOT_FOUND");
      assert.equal(error.status, 404);
      return true;
    }
  );
});

test("listAdminRestaurants returns pagination and maps rows", async () => {
  const supabaseClient = createFakeSupabase({
    tables: { restaurants: [restaurantRow] },
  });

  const result = await listAdminRestaurants({
    supabaseClient,
    page: 1,
    pageSize: 20,
    from: 0,
    to: 19,
    keyword: null,
    isActive: true,
    sort: "name_asc",
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].slug, "demo-dapur-pandan");
  assert.deepEqual(result.pagination, { page: 1, pageSize: 20, total: 1 });
});

test("category create, update, and soft delete preserve inactive state", async () => {
  const supabaseClient = createFakeSupabase({
    tables: { categories: [categoryRow] },
  });

  const created = await createCategory({
    supabaseClient,
    body: { name: "Minuman", description: "Kategori minuman." },
  });
  assert.equal(created.name, "Minuman");

  const updated = await updateCategory({
    supabaseClient,
    categoryId,
    body: { description: "Deskripsi baru." },
  });
  assert.equal(updated.name, "Makanan Utama");
  assert.equal(updated.description, "Deskripsi baru.");

  const deleted = await deleteCategory({ supabaseClient, categoryId });
  assert.equal(deleted.isActive, false);
});

test("product create and partial update work without overwriting other fields", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      restaurants: [restaurantRow],
      categories: [categoryRow],
      products: [productRow],
    },
  });

  const created = await createProduct({
    supabaseClient,
    body: {
      restaurantId,
      categoryId,
      name: "DEMO Mie Goreng",
      description: "Menu demo.",
    },
  });
  assert.equal(created.restaurantId, restaurantId);
  assert.equal(created.name, "DEMO Mie Goreng");

  const updated = await updateProduct({
    supabaseClient,
    productId,
    body: { description: "Deskripsi produk baru." },
  });

  assert.equal(updated.name, "DEMO Nasi Ayam");
  assert.equal(updated.description, "Deskripsi produk baru.");
});

test("variant group and option CRUD supports soft delete", async () => {
  const groupRow = {
    id: groupId,
    product_id: productId,
    name: "Ukuran",
    is_required: false,
    min_select: 0,
    max_select: 2,
    is_active: true,
    created_at: "2026-12-12T00:00:00.000Z",
  };
  const optionRow = {
    id: optionId,
    variant_group_id: groupId,
    name: "Regular",
    additional_price: 0,
    is_active: true,
    created_at: "2026-12-12T00:00:00.000Z",
  };
  const supabaseClient = createFakeSupabase({
    tables: {
      products: [productRow],
      variant_groups: [groupRow],
      variant_options: [optionRow],
    },
  });

  const createdGroup = await createVariantGroup({
    supabaseClient,
    productId,
    body: { name: "Level Pedas", minSelect: 1, maxSelect: 1, isRequired: true },
  });
  assert.equal(createdGroup.name, "Level Pedas");
  assert.equal(createdGroup.minSelect, 1);

  const updatedGroup = await updateVariantGroup({
    supabaseClient,
    groupId,
    body: { name: "Ukuran Baru" },
  });
  assert.equal(updatedGroup.name, "Ukuran Baru");

  const createdOption = await createVariantOption({
    supabaseClient,
    groupId,
    body: { name: "Large", additionalPrice: 5000 },
  });
  assert.equal(createdOption.name, "Large");
  assert.equal(createdOption.additionalPrice, 5000);

  const updatedOption = await updateVariantOption({
    supabaseClient,
    optionId,
    body: { additionalPrice: 2000 },
  });
  assert.equal(updatedOption.name, "Regular");
  assert.equal(updatedOption.additionalPrice, 2000);

  const deletedGroup = await deleteVariantGroup({ supabaseClient, groupId });
  const deletedOption = await deleteVariantOption({
    supabaseClient,
    optionId,
  });

  assert.equal(deletedGroup.isActive, false);
  assert.equal(deletedOption.isActive, false);
});

test("appendOfferPrice and appendOfferAvailability append history rows", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      platform_offers: [{ id: offerId, product_id: productId, is_active: true }],
      platform_offer_prices: [],
      platform_offer_availability: [],
    },
  });

  const price = await appendOfferPrice({
    supabaseClient,
    offerId,
    body: { price: 25000, currency: "idr", sourceType: "manual" },
  });
  const availability = await appendOfferAvailability({
    supabaseClient,
    offerId,
    body: { status: "available", sourceType: "manual" },
  });
  const history = await listOfferPrices({
    supabaseClient,
    offerId,
    page: 1,
    pageSize: 50,
    from: 0,
    to: 49,
  });

  assert.equal(price.price, 25000);
  assert.equal(price.currency, "IDR");
  assert.equal(availability.status, "available");
  assert.equal(history.items.length, 1);
  assert.equal(history.pagination.total, 1);
});

test("successful manual availability append refreshes sync state and closes an alert", async () => {
  const now = new Date();
  const old = new Date(now.getTime() - 30 * 60 * 60 * 1000).toISOString();
  const supabaseClient = createFakeSupabase({
    tables: {
      platform_offers: [
        { id: offerId, product_id: productId, platform_id: 1, is_active: true },
      ],
      platform_offer_availability: [],
      catalog_offer_sync_state: [
        {
          id: "cccccccc-cccc-4ccc-8ccc-cccccccccc01",
          offer_id: offerId,
          platform_id: 1,
          last_attempt_at: old,
          last_success_at: old,
          last_price_updated_at: now.toISOString(),
          last_availability_updated_at: old,
          consecutive_failures: 0,
          last_error: null,
        },
      ],
      catalog_stale_alerts: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01",
          offer_id: offerId,
          platform_id: 1,
          event_key: "catalog.price_update_stale:test",
          stale_basis: "availability",
          last_price_updated_at: now.toISOString(),
          last_availability_updated_at: old,
          hours_stale: 30,
          severity: "warning",
          opened_at: old,
          closed_at: null,
          closed_reason: null,
        },
      ],
    },
  });

  await appendOfferAvailability({
    supabaseClient,
    offerId,
    body: { status: "available", sourceType: "manual" },
  });

  assert.equal(
    supabaseClient.records.catalog_offer_sync_state[0].consecutive_failures,
    0
  );
  assert.ok(supabaseClient.records.catalog_stale_alerts[0].closed_at);
  assert.equal(
    supabaseClient.records.catalog_stale_alerts[0].closed_reason,
    "fresh_after_manual_update"
  );
});

test("a failed manual sync side effect is reported without duplicating history", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      platform_offers: [
        { id: offerId, product_id: productId, platform_id: 1, is_active: true },
      ],
      platform_offer_availability: [],
    },
    onInsert(table) {
      if (table === "catalog_offer_sync_state") {
        return { code: "XX000", message: "sync state write failed" };
      }

      return null;
    },
  });

  const result = await appendOfferAvailability({
    supabaseClient,
    offerId,
    body: { status: "available", sourceType: "manual" },
  });

  assert.equal(result.status, "available");
  assert.equal(result.syncSideEffect.applied, false);
  assert.equal(result.syncSideEffect.reason, "side_effect_failed");
  assert.equal(typeof result.syncSideEffect.error, "string");
  assert.ok(result.syncSideEffect.error.length > 0);
  assert.equal(supabaseClient.records.platform_offer_availability.length, 1);
});

test("an unavailable schema reports a skipped side effect instead of success", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      platform_offers: [
        { id: offerId, product_id: productId, platform_id: 1, is_active: true },
      ],
      platform_offer_prices: [],
    },
    onInsert(table) {
      if (table === "catalog_offer_sync_state") {
        return { code: "42P01", message: "relation does not exist" };
      }

      return null;
    },
  });

  const result = await appendOfferPrice({
    supabaseClient,
    offerId,
    body: { price: 25000, sourceType: "manual" },
  });

  assert.equal(result.price, 25000);
  assert.equal(result.syncSideEffect.applied, false);
  assert.equal(result.syncSideEffect.reason, "schema_outdated");
  assert.equal(supabaseClient.records.platform_offer_prices.length, 1);
});

test("manual endpoints only accept known source types", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      platform_offers: [
        { id: offerId, product_id: productId, platform_id: 1, is_active: true },
      ],
      platform_offer_prices: [],
      platform_offer_availability: [],
    },
  });

  const demo = await appendOfferPrice({
    supabaseClient,
    offerId,
    body: { price: 21000, sourceType: "DEMO" },
  });
  assert.equal(demo.sourceType, "demo");

  await assert.rejects(
    () =>
      appendOfferPrice({
        supabaseClient,
        offerId,
        body: { price: 22000, sourceType: "provider" },
      }),
    (error) => error.code === "INVALID_INPUT"
  );

  await assert.rejects(
    () =>
      appendOfferAvailability({
        supabaseClient,
        offerId,
        body: { status: "available", sourceType: "gofood" },
      }),
    (error) => error.code === "INVALID_INPUT"
  );

  assert.equal(supabaseClient.records.platform_offer_prices.length, 1);
  assert.equal(supabaseClient.records.platform_offer_availability.length, 0);
});

test("appendOfferAvailability rejects an unknown status", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      platform_offers: [{ id: offerId, product_id: productId, is_active: true }],
      platform_offer_availability: [],
    },
  });

  await assert.rejects(
    () =>
      appendOfferAvailability({
        supabaseClient,
        offerId,
        body: { status: "soldout" },
      }),
    (error) => error.code === "INVALID_INPUT"
  );
});
