import test from "node:test";
import assert from "node:assert/strict";

import {
  getProductById,
  getRestaurantByIdentifier,
  listCategories,
  listRestaurantProducts,
  listRestaurants,
} from "../lib/server/catalog/catalog.service.js";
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
  rating: 4.8,
  opening_hours: {
    monday: [{ open: "10:00", close: "21:30" }],
    tuesday: [{ open: "10:00", close: "21:30" }],
    sunday: [{ open: "10:00", close: "20:00" }],
  },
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

const offerRow = {
  id: offerId,
  product_id: productId,
  platform_id: 1,
  external_product_id: "gofood-demo-1",
  product_url: null,
  is_active: true,
  platforms: { id: 1, code: "gofood", name: "GoFood" },
  platform_offer_prices: [
    {
      id: "77777777-7777-4777-8777-777777777701",
      price: 25000,
      currency: "IDR",
      source_type: "demo",
      recorded_at: "2026-12-12T00:00:00.000Z",
    },
  ],
  platform_offer_availability: [
    {
      id: "88888888-8888-4888-8888-888888888801",
      status: "available",
      source_type: "demo",
      recorded_at: "2026-12-12T00:00:00.000Z",
    },
  ],
};

function verificationRpc(verifiedIds = []) {
  const verified = new Set(verifiedIds);

  return (name, parameters) => {
    if (name !== "get_restaurant_verification_statuses") {
      return {
        data: null,
        error: { code: "42883", message: `Unexpected RPC: ${name}` },
      };
    }

    return {
      data: (parameters.p_restaurant_ids ?? []).map((id) => ({
        restaurant_id: id,
        is_verified: verified.has(id),
      })),
      error: null,
    };
  };
}

test("listCategories hides inactive categories", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      categories: [
        categoryRow,
        { ...categoryRow, id: "inactive", name: "Arsip", is_active: false },
      ],
    },
  });

  const result = await listCategories({ supabaseClient });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, categoryId);
  assert.equal(result.items[0].isActive, true);
});

test("listRestaurants returns active rows, slug, and pagination", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      restaurants: [
        restaurantRow,
        { ...restaurantRow, id: "inactive", name: "Tutup", is_active: false },
      ],
    },
    rpc: verificationRpc([restaurantId]),
  });

  const result = await listRestaurants({
    supabaseClient,
    page: 1,
    pageSize: 20,
    from: 0,
    to: 19,
    keyword: "dapur",
    categoryId: null,
    platform: null,
    sort: "name_asc",
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].slug, "demo-dapur-pandan");
  assert.equal(result.items[0].isVerified, true);
  assert.equal(result.items[0].rating, "4,8");
  assert.deepEqual(result.items[0].openingHours, {
    monday: [{ open: "10:00", close: "21:30" }],
    tuesday: [{ open: "10:00", close: "21:30" }],
    sunday: [{ open: "10:00", close: "20:00" }],
  });
  assert.deepEqual(result.pagination, { page: 1, pageSize: 20, total: 1 });
});

test("listRestaurants filters by category through active products", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      restaurants: [restaurantRow],
      products: [productRow],
    },
    rpc: verificationRpc(),
  });

  const result = await listRestaurants({
    supabaseClient,
    page: 1,
    pageSize: 20,
    from: 0,
    to: 19,
    keyword: null,
    categoryId,
    platform: null,
    sort: "name_asc",
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, restaurantId);
  assert.equal(result.items[0].isVerified, false);
});

test("listRestaurants filters by platform offer", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      restaurants: [restaurantRow],
      products: [productRow],
      platforms: [{ id: 1, code: "gofood", name: "GoFood" }],
      platform_offers: [{ product_id: productId, platform_id: 1, is_active: true }],
    },
    rpc: verificationRpc(),
  });

  const result = await listRestaurants({
    supabaseClient,
    page: 1,
    pageSize: 20,
    from: 0,
    to: 19,
    keyword: null,
    categoryId: null,
    platform: "gofood",
    sort: "name_asc",
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, restaurantId);
});

test("listRestaurants returns an empty list when a filter has no matches", async () => {
  const supabaseClient = createFakeSupabase({
    tables: { restaurants: [restaurantRow], products: [] },
  });

  const result = await listRestaurants({
    supabaseClient,
    page: 1,
    pageSize: 20,
    from: 0,
    to: 19,
    keyword: null,
    categoryId,
    platform: null,
    sort: "name_asc",
  });

  assert.deepEqual(result, {
    items: [],
    pagination: { page: 1, pageSize: 20, total: 0 },
  });
});

test("getRestaurantByIdentifier resolves by slug and includes products", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      restaurants: [restaurantRow],
      products: [
        {
          ...productRow,
          categories: { id: categoryId, name: "Makanan Utama" },
        },
      ],
    },
    rpc: verificationRpc([restaurantId]),
  });

  const result = await getRestaurantByIdentifier({
    supabaseClient,
    identifier: "demo-dapur-pandan",
  });

  assert.equal(result.id, restaurantId);
  assert.equal(result.slug, "demo-dapur-pandan");
  assert.equal(result.isVerified, true);
  assert.equal(result.rating, "4,8");
  assert.equal(result.openingHours.monday[0].open, "10:00");
  assert.equal(result.products.length, 1);
  assert.equal(result.products[0].category.name, "Makanan Utama");
});

test("getRestaurantByIdentifier rejects inactive restaurants", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      restaurants: [{ ...restaurantRow, is_active: false }],
      products: [],
    },
  });

  await assert.rejects(
    () =>
      getRestaurantByIdentifier({
        supabaseClient,
        identifier: "demo-dapur-pandan",
      }),
    (error) => error.code === "RESTAURANT_NOT_FOUND"
  );
});

test("listRestaurants keeps null fallbacks and filters invalid schedule entries", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      restaurants: [
        {
          ...restaurantRow,
          rating: null,
          opening_hours: {},
        },
        {
          ...restaurantRow,
          id: "11111111-1111-4111-8111-111111111199",
          slug: "demo-jadwal-khusus",
          name: "Jadwal Khusus",
          rating: "4.7",
          opening_hours: {
            monday: [
              { open: "10:00", close: "14:00" },
              { open: "25:00", close: "26:00" },
            ],
            tuesday: [],
          },
        },
      ],
    },
    rpc: verificationRpc([
      restaurantId,
      "11111111-1111-4111-8111-111111111199",
    ]),
  });

  const result = await listRestaurants({
    supabaseClient,
    page: 1,
    pageSize: 20,
    from: 0,
    to: 19,
    keyword: null,
    categoryId: null,
    platform: null,
    sort: "name_asc",
  });

  const unavailable = result.items.find((item) => item.id === restaurantId);
  const scheduled = result.items.find((item) => item.name === "Jadwal Khusus");

  assert.equal(unavailable.rating, null);
  assert.equal(unavailable.openingHours, null);
  assert.equal(scheduled.rating, "4,7");
  assert.deepEqual(scheduled.openingHours, {
    monday: [{ open: "10:00", close: "14:00" }],
    tuesday: [],
  });
});

test("listRestaurantProducts includes category and platform price summary", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      restaurants: [restaurantRow],
      products: [productRow],
      categories: [categoryRow],
      platform_offers: [offerRow],
    },
  });

  const result = await listRestaurantProducts({
    supabaseClient,
    identifier: restaurantId,
    page: 1,
    pageSize: 20,
    from: 0,
    to: 19,
    keyword: null,
    categoryId: null,
    platform: null,
    sort: "name_asc",
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].category.name, "Makanan Utama");
  assert.equal(result.items[0].platforms.length, 1);
  assert.deepEqual(result.items[0].platforms[0], {
    code: "gofood",
    name: "GoFood",
    price: 25000,
    currency: "IDR",
    availability: "available",
  });
});

test("getProductById returns variants, options, and offer history", async () => {
  const supabaseClient = createFakeSupabase({
    tables: {
      products: [
        {
          ...productRow,
          restaurants: {
            id: restaurantId,
            slug: "demo-dapur-pandan",
            name: "DEMO Dapur Pandan",
            is_active: true,
          },
          categories: { id: categoryId, name: "Makanan Utama" },
        },
      ],
      variant_groups: [
        {
          id: groupId,
          product_id: productId,
          name: "Ukuran",
          is_required: true,
          min_select: 1,
          max_select: 1,
          is_active: true,
          created_at: "2026-12-12T00:00:00.000Z",
        },
      ],
      variant_options: [
        {
          id: optionId,
          variant_group_id: groupId,
          name: "Regular",
          additional_price: 0,
          is_active: true,
          created_at: "2026-12-12T00:00:00.000Z",
        },
      ],
      platform_offers: [offerRow],
    },
  });

  const result = await getProductById({
    supabaseClient,
    productId,
  });

  assert.equal(result.id, productId);
  assert.equal(result.restaurantSlug, "demo-dapur-pandan");
  assert.equal(result.variantGroups.length, 1);
  assert.equal(result.variantGroups[0].options.length, 1);
  assert.equal(result.variantGroups[0].options[0].name, "Regular");
  assert.equal(result.platformOffers.length, 1);
  assert.equal(result.platformOffers[0].latestPrice.price, 25000);
});

test("getProductById hides inactive products and inactive parent restaurants", async () => {
  const inactiveClient = createFakeSupabase({
    tables: {
      products: [
        {
          ...productRow,
          is_active: false,
          restaurants: {
            id: restaurantId,
            name: "DEMO Dapur Pandan",
            is_active: true,
          },
          categories: null,
        },
      ],
    },
  });

  await assert.rejects(
    () => getProductById({ supabaseClient: inactiveClient, productId }),
    (error) => error.code === "PRODUCT_NOT_FOUND"
  );
});
