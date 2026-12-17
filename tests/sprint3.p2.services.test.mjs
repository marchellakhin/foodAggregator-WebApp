import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createFakeSupabase } from "./helpers/fake-supabase.mjs";
import {
  getProfile,
  updateProfile,
} from "../lib/server/sprint3/profile.service.js";
import {
  createAddress,
  deleteAddress,
  listAddresses,
  setPrimaryAddress,
  updateAddress,
} from "../lib/server/sprint3/address.service.js";
import {
  addFavorite,
  deleteFavorite,
  listFavorites,
} from "../lib/server/sprint3/favorite.service.js";
import {
  listActivityHistory,
  recordActivity,
} from "../lib/server/sprint3/history.service.js";
import {
  calculateVoucher,
  createVoucher,
  deleteVoucher,
  estimateVoucher,
} from "../lib/server/sprint3/voucher.service.js";
import {
  appendVariantAvailability,
  appendVariantPrice,
  listVariantPrices,
} from "../lib/server/catalog/variant-platform.service.js";
import {
  confirmProductMapping,
  listMappingSuggestions,
} from "../lib/server/catalog/mapping.service.js";
import { comparePlatformPrices } from "../lib/server/sprint3/comparison.service.js";

const USER_ID = randomUUID();
const RESTAURANT_ID = randomUUID();
const PRODUCT_ID = randomUUID();
const PRODUCT_ID_2 = randomUUID();
const GOFOOD_ID = randomUUID();
const GRABFOOD_ID = randomUUID();
const GOFOOD_OFFER_ID = randomUUID();
const GRABFOOD_OFFER_ID = randomUUID();
const VARIANT_GROUP_ID = randomUUID();
const VARIANT_OPTION_ID = randomUUID();
const VARIANT_OPTION_2_ID = randomUUID();
const ADDRESS_ID = randomUUID();
const ADDRESS_2_ID = randomUUID();

const user = {
  id: USER_ID,
  email: "user@example.com",
  email_confirmed_at: "2026-01-01T00:00:00.000Z",
  created_at: "2026-01-01T00:00:00.000Z",
  user_metadata: { full_name: "Metadata Name" },
};

function platform(
  id,
  code,
  name,
  {
    shippingFee = 10000,
    serviceFee = 2000,
    defaultVoucherCode = null,
  } = {}
) {
  return {
    id,
    code,
    name,
    shipping_fee: shippingFee,
    service_fee: serviceFee,
    default_voucher_code: defaultVoucherCode,
  };
}

function offerRow({
  id,
  productId,
  platformId,
  code,
  name,
  price,
  status = "available",
  recordedAt = "2026-01-02T00:00:00.000Z",
}) {
  return {
    id,
    product_id: productId,
    platform_id: platformId,
    external_product_id: `${code}-external`,
    product_url: `https://example.com/${code}`,
    is_active: true,
    platforms: platform(platformId, code, name),
    platform_offer_prices: [
      {
        id: randomUUID(),
        price,
        currency: "IDR",
        source_type: "manual",
        source_reference: null,
        recorded_at: recordedAt,
      },
    ],
    platform_offer_availability: [
      {
        id: randomUUID(),
        status,
        source_type: "manual",
        recorded_at: recordedAt,
      },
    ],
  };
}

function baseTables() {
  return {
    profiles: [
      {
        id: USER_ID,
        full_name: "Database Name",
        phone: null,
        avatar_url: null,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    ],
    restaurants: [
      {
        id: RESTAURANT_ID,
        slug: "warung-nusantara",
        name: "Warung Nusantara",
        is_active: true,
      },
    ],
    products: [
      {
        id: PRODUCT_ID,
        restaurant_id: RESTAURANT_ID,
        category_id: null,
        name: "Nasi Goreng",
        description: "Enak",
        image_url: null,
        is_active: true,
        restaurants: {
          id: RESTAURANT_ID,
          slug: "warung-nusantara",
          name: "Warung Nusantara",
          is_active: true,
        },
        categories: null,
      },
      {
        id: PRODUCT_ID_2,
        restaurant_id: RESTAURANT_ID,
        category_id: null,
        name: "Nasi Goreng",
        description: "Enak",
        image_url: null,
        is_active: true,
      },
    ],
    variants: [],
    platforms: [
      platform(GOFOOD_ID, "gofood", "GoFood", {
        shippingFee: 10000,
        serviceFee: 2000,
      }),
      platform(GRABFOOD_ID, "grabfood", "GrabFood", {
        shippingFee: 12000,
        serviceFee: 3000,
      }),
    ],
    variant_groups: [
      {
        id: VARIANT_GROUP_ID,
        product_id: PRODUCT_ID,
        name: "Ukuran",
        is_required: true,
        min_select: 1,
        max_select: 1,
        is_active: true,
        created_at: "2026-01-01T00:00:00.000Z",
      },
    ],
    variant_options: [
      {
        id: VARIANT_OPTION_ID,
        variant_group_id: VARIANT_GROUP_ID,
        name: "Jumbo",
        additional_price: 2000,
        is_active: true,
        created_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: VARIANT_OPTION_2_ID,
        variant_group_id: randomUUID(),
        name: "Lain",
        additional_price: 1000,
        is_active: true,
        created_at: "2026-01-01T00:00:00.000Z",
      },
    ],
    platform_offers: [
      offerRow({
        id: GOFOOD_OFFER_ID,
        productId: PRODUCT_ID,
        platformId: GOFOOD_ID,
        code: "gofood",
        name: "GoFood",
        price: 20000,
      }),
      offerRow({
        id: GRABFOOD_OFFER_ID,
        productId: PRODUCT_ID,
        platformId: GRABFOOD_ID,
        code: "grabfood",
        name: "GrabFood",
        price: 21000,
      }),
    ],
    user_addresses: [
      {
        id: ADDRESS_ID,
        user_id: USER_ID,
        label: "Rumah",
        recipient_name: "Budi",
        phone: "08123456789",
        address_line: "Jl. Merdeka 1",
        city: "Bandung",
        district: null,
        postal_code: "40111",
        latitude: -6.9,
        longitude: 107.6,
        notes: null,
        is_primary: true,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: ADDRESS_2_ID,
        user_id: USER_ID,
        label: "Kantor",
        recipient_name: null,
        phone: null,
        address_line: "Jl. Asia Afrika 2",
        city: "Bandung",
        district: null,
        postal_code: null,
        latitude: null,
        longitude: null,
        notes: null,
        is_primary: false,
        created_at: "2026-01-02T00:00:00.000Z",
        updated_at: "2026-01-02T00:00:00.000Z",
      },
    ],
    user_favorites: [],
    user_activity_history: [],
    platform_vouchers: [],
    platform_variant_prices: [],
    platform_variant_availability: [],
  };
}

function createClient(overrides = {}, rpc) {
  return createFakeSupabase({
    tables: { ...baseTables(), ...overrides },
    rpc,
  });
}

function sprintError(code) {
  return (error) => error?.code === code;
}

test("profile returns database values with auth fallback email", async () => {
  const client = createClient();

  const profile = await getProfile({ supabaseClient: client, user });

  assert.equal(profile.id, USER_ID);
  assert.equal(profile.fullName, "Database Name");
  assert.equal(profile.email, "user@example.com");
  assert.equal(profile.emailConfirmed, true);
});

test("profile update patches only supplied fields", async () => {
  const client = createClient();

  const updated = await updateProfile({
    supabaseClient: client,
    user,
    body: { fullName: "Nama Baru", phone: "08123" },
  });

  assert.equal(updated.fullName, "Nama Baru");
  assert.equal(updated.phone, "08123");
  assert.equal(client.records.profiles[0].full_name, "Nama Baru");
});

test("profile update rejects an empty patch", async () => {
  const client = createClient();

  await assert.rejects(
    updateProfile({ supabaseClient: client, user, body: {} }),
    sprintError("INVALID_INPUT")
  );
});

test("addresses list newest first and map camelCase", async () => {
  const client = createClient();

  const items = await listAddresses({
    supabaseClient: client,
    userId: USER_ID,
  });

  assert.equal(items.length, 2);
  assert.equal(items[0].id, ADDRESS_2_ID);
  assert.equal(items[0].isPrimary, false);
  assert.equal(items[1].latitude, -6.9);
});

test("create address calls the owner RPC with validated fields", async () => {
  const created = {
    id: randomUUID(),
    user_id: USER_ID,
    label: "Kos",
    address_line: "Jl. Baru 3",
    city: "Jakarta",
    is_primary: false,
    created_at: "2026-01-03T00:00:00.000Z",
    updated_at: "2026-01-03T00:00:00.000Z",
  };
  const client = createClient({}, (name) => {
    assert.equal(name, "create_user_address");
    return { data: created, error: null };
  });

  const result = await createAddress({
    supabaseClient: client,
    body: {
      label: "Kos",
      addressLine: "Jl. Baru 3",
      city: "Jakarta",
      latitude: "-6.2",
    },
  });

  assert.equal(result.id, created.id);
  assert.equal(result.addressLine, "Jl. Baru 3");
  const args = client.calls.find((call) => call.method === "rpc").args;
  assert.equal(args.p_latitude, -6.2);
  assert.equal(args.p_is_primary, false);
});

test("create address requires address line and city", async () => {
  const client = createClient();

  await assert.rejects(
    createAddress({
      supabaseClient: client,
      body: { label: "Kos", city: "Jakarta" },
    }),
    sprintError("INVALID_INPUT")
  );
});

test("update address is scoped to the owner", async () => {
  const client = createClient();

  await assert.rejects(
    updateAddress({
      supabaseClient: client,
      userId: randomUUID(),
      addressId: ADDRESS_ID,
      body: { label: "Tidak boleh" },
    }),
    sprintError("ADDRESS_NOT_FOUND")
  );
});

test("delete and set primary address use RPC results", async () => {
  const client = createClient({}, (name) => {
    if (name === "delete_user_address") {
      return {
        data: { deletedId: ADDRESS_ID, newPrimaryId: ADDRESS_2_ID },
        error: null,
      };
    }

    return {
      data: {
        ...baseTables().user_addresses[1],
        is_primary: true,
      },
      error: null,
    };
  });

  const deleted = await deleteAddress({
    supabaseClient: client,
    addressId: ADDRESS_ID,
  });
  const primary = await setPrimaryAddress({
    supabaseClient: client,
    addressId: ADDRESS_2_ID,
  });

  assert.equal(deleted.newPrimaryId, ADDRESS_2_ID);
  assert.equal(primary.isPrimary, true);
});

test("address RPC missing row maps to a 404 service error", async () => {
  const client = createClient({}, () => ({
    data: null,
    error: { code: "P0002", message: "not found" },
  }));

  await assert.rejects(
    deleteAddress({ supabaseClient: client, addressId: ADDRESS_ID }),
    sprintError("ADDRESS_NOT_FOUND")
  );
});

test("favorites use snapshot names when targets are inactive", async () => {
  const client = createClient({
    products: [
      {
        id: PRODUCT_ID,
        restaurant_id: RESTAURANT_ID,
        name: "Nasi Goreng",
        is_active: false,
      },
    ],
    user_favorites: [
      {
        id: randomUUID(),
        user_id: USER_ID,
        restaurant_id: null,
        product_id: PRODUCT_ID,
        restaurant_name: "Warung Snapshot",
        product_name: "Nasi Snapshot",
        created_at: "2026-01-05T00:00:00.000Z",
      },
    ],
  });

  const items = await listFavorites({
    supabaseClient: client,
    userId: USER_ID,
  });

  assert.equal(items[0].isAvailable, false);
  assert.equal(items[0].unavailableReason, "PRODUCT_UNAVAILABLE");
  assert.equal(items[0].productName, "Nasi Snapshot");
  assert.equal(items[0].restaurantName, "Warung Snapshot");
});

test("add favorite rejects missing targets and inserts snapshots", async () => {
  const client = createClient();

  const favorite = await addFavorite({
    supabaseClient: client,
    userId: USER_ID,
    body: { type: "product", productId: PRODUCT_ID },
  });

  assert.equal(favorite.productId, PRODUCT_ID);
  assert.equal(favorite.productName, "Nasi Goreng");
  assert.equal(favorite.isAvailable, true);
  assert.equal(client.records.user_favorites.length, 1);
  assert.equal(client.records.user_favorites[0].restaurant_name, "Warung Nusantara");
});

test("delete favorite returns 404 when the row is not owned", async () => {
  const client = createClient();

  await assert.rejects(
    deleteFavorite({
      supabaseClient: client,
      userId: USER_ID,
      favoriteId: randomUUID(),
    }),
    sprintError("FAVORITE_NOT_FOUND")
  );
});

test("history records search activity and lists paginated items", async () => {
  const client = createClient();

  const created = await recordActivity({
    supabaseClient: client,
    userId: USER_ID,
    body: { activityType: "search", query: "nasi goreng" },
  });

  assert.equal(created.activityType, "search");
  assert.equal(created.queryText, "nasi goreng");

  const list = await listActivityHistory({
    supabaseClient: client,
    userId: USER_ID,
    page: 1,
    pageSize: 10,
    from: 0,
    to: 9,
    activityType: null,
  });

  assert.equal(list.items.length, 1);
  assert.equal(list.pagination.total, 1);
});

test("history product view snapshots product and restaurant names", async () => {
  const client = createClient();

  const created = await recordActivity({
    supabaseClient: client,
    userId: USER_ID,
    body: { activityType: "product_view", productId: PRODUCT_ID },
  });

  assert.equal(created.productName, "Nasi Goreng");
  assert.equal(created.restaurantName, "Warung Nusantara");
});

test("voucher calculation applies percentage with max discount", () => {
  const result = calculateVoucher({
    subtotal: 100000,
    now: new Date("2026-02-01T00:00:00.000Z"),
    voucher: {
      id: randomUUID(),
      code: "SAVE20",
      discountType: "percentage",
      discountValue: 20,
      maxDiscount: 15000,
      minTransaction: 50000,
      verificationStatus: "verified",
      startsAt: "2026-01-01T00:00:00.000Z",
      endsAt: "2026-12-31T00:00:00.000Z",
      isActive: true,
    },
  });

  assert.equal(result.applied, true);
  assert.equal(result.discountAmount, 15000);
  assert.equal(result.afterDiscount, 85000);
  assert.equal(result.isEstimate, false);
});

test("voucher calculation reports expired and minimum reasons", () => {
  const expired = calculateVoucher({
    subtotal: 100000,
    now: new Date("2026-02-01T00:00:00.000Z"),
    voucher: {
      code: "OLD",
      discountType: "nominal",
      discountValue: 10000,
      verificationStatus: "verified",
      startsAt: "2025-01-01T00:00:00.000Z",
      endsAt: "2025-12-31T00:00:00.000Z",
      isActive: true,
    },
  });
  const minimum = calculateVoucher({
    subtotal: 10000,
    now: new Date("2026-02-01T00:00:00.000Z"),
    voucher: {
      code: "MIN",
      discountType: "nominal",
      discountValue: 10000,
      minTransaction: 50000,
      verificationStatus: "unverified",
      isActive: true,
    },
  });

  assert.equal(expired.reason, "EXPIRED");
  assert.equal(minimum.reason, "MIN_TRANSACTION_NOT_MET");
  assert.equal(minimum.isEstimate, true);
});

test("voucher create normalizes code and rejects nominal max discount", async () => {
  const client = createClient();

  const created = await createVoucher({
    supabaseClient: client,
    body: {
      platformCode: "gofood",
      code: " save10 ",
      title: "Diskon",
      discountType: "percentage",
      discountValue: 10,
      maxDiscount: 20000,
    },
  });

  assert.equal(created.code, "SAVE10");
  assert.equal(created.platform.code, "gofood");
  assert.equal(created.isActive, true);

  await assert.rejects(
    createVoucher({
      supabaseClient: client,
      body: {
        platformCode: "gofood",
        code: "NOMINAL",
        title: "Diskon",
        discountType: "nominal",
        discountValue: 10000,
        maxDiscount: 1000,
      },
    }),
    sprintError("INVALID_INPUT")
  );
});

test("voucher estimate resolves via RPC and returns estimate", async () => {
  const client = createClient({}, (name, args) => {
    assert.equal(name, "resolve_platform_voucher");
    assert.equal(args.p_code, "SAVE10");
    return {
      data: {
        id: randomUUID(),
        platformId: GOFOOD_ID,
        platformCode: "gofood",
        platformName: "GoFood",
        code: "SAVE10",
        title: "Diskon",
        discountType: "percentage",
        discountValue: 10,
        maxDiscount: null,
        minTransaction: 0,
        currency: "IDR",
        startsAt: "2026-01-01T00:00:00.000Z",
        endsAt: "2099-12-31T00:00:00.000Z",
        verificationStatus: "verified",
        isActive: true,
      },
      error: null,
    };
  });

  const result = await estimateVoucher({
    supabaseClient: client,
    body: { platformCode: "gofood", code: "save10", subtotal: 50000 },
  });

  assert.equal(result.applied, true);
  assert.equal(result.discountAmount, 5000);
  assert.equal(result.afterDiscount, 45000);
});

test("voucher soft delete deactivates the row", async () => {
  const client = createClient({
    platform_vouchers: [
      {
        id: randomUUID(),
        platform_id: GOFOOD_ID,
        code: "SAVE10",
        title: "Diskon",
        discount_type: "percentage",
        discount_value: 10,
        is_active: true,
      },
    ],
  });
  const voucherId = client.records.platform_vouchers[0].id;

  const deleted = await deleteVoucher({
    supabaseClient: client,
    voucherId,
  });

  assert.equal(deleted.isActive, false);
});

test("variant price append validates the option belongs to the offer product", async () => {
  const client = createClient({
    variant_options: [
      {
        id: VARIANT_OPTION_ID,
        variant_group_id: VARIANT_GROUP_ID,
        name: "Jumbo",
        is_active: true,
      },
    ],
  });

  const result = await appendVariantPrice({
    supabaseClient: client,
    offerId: GOFOOD_OFFER_ID,
    body: { variantOptionId: VARIANT_OPTION_ID, additionalPrice: 3000 },
  });

  assert.equal(result.additionalPrice, 3000);
  assert.equal(client.records.platform_variant_prices.length, 1);

  await assert.rejects(
    appendVariantPrice({
      supabaseClient: client,
      offerId: GOFOOD_OFFER_ID,
      body: { variantOptionId: VARIANT_OPTION_2_ID, additionalPrice: 1000 },
    }),
    (error) =>
      error?.code === "INVALID_REFERENCE" ||
      error?.code === "INVALID_INPUT"
  );
});

test("variant availability rejects unknown status and lists history", async () => {
  const client = createClient({
    platform_variant_prices: [
      {
        id: randomUUID(),
        offer_id: GOFOOD_OFFER_ID,
        variant_option_id: VARIANT_OPTION_ID,
        additional_price: 3000,
        currency: "IDR",
        source_type: "manual",
        recorded_at: "2026-01-02T00:00:00.000Z",
        created_at: "2026-01-02T00:00:00.000Z",
      },
    ],
  });

  const list = await listVariantPrices({
    supabaseClient: client,
    offerId: GOFOOD_OFFER_ID,
    page: 1,
    pageSize: 20,
    from: 0,
    to: 19,
  });

  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].additionalPrice, 3000);

  await assert.rejects(
    appendVariantAvailability({
      supabaseClient: client,
      offerId: GOFOOD_OFFER_ID,
      body: { variantOptionId: VARIANT_OPTION_ID, status: "maybe" },
    }),
    sprintError("INVALID_INPUT")
  );
});

test("mapping suggestions find same-name products with complementary platforms", async () => {
  const client = createClient({
    platform_offers: [
      offerRow({
        id: GOFOOD_OFFER_ID,
        productId: PRODUCT_ID,
        platformId: GOFOOD_ID,
        code: "gofood",
        name: "GoFood",
        price: 20000,
      }),
      offerRow({
        id: randomUUID(),
        productId: PRODUCT_ID_2,
        platformId: GRABFOOD_ID,
        code: "grabfood",
        name: "GrabFood",
        price: 21000,
      }),
    ],
  });

  const result = await listMappingSuggestions({
    supabaseClient: client,
    productId: PRODUCT_ID,
    platform: null,
  });

  assert.equal(result.total, 1);
  assert.equal(result.candidates[0].candidateProductId, PRODUCT_ID_2);
  assert.equal(result.candidates[0].score, 1);
  assert.equal(result.candidates[0].platformOffers[0].platform.code, "grabfood");
});

test("mapping confirmation copies latest state and deactivates the source", async () => {
  const client = createClient({
    platform_offers: [
      offerRow({
        id: GOFOOD_OFFER_ID,
        productId: PRODUCT_ID,
        platformId: GOFOOD_ID,
        code: "gofood",
        name: "GoFood",
        price: 20000,
      }),
    ],
  });

  const result = await confirmProductMapping({
    supabaseClient: client,
    productId: PRODUCT_ID_2,
    body: { sourceProductId: PRODUCT_ID, platformCode: "gofood" },
  });

  assert.equal(result.targetProductId, PRODUCT_ID_2);
  assert.equal(result.sourceOfferDeactivated, true);
  assert.equal(result.sourceProductDeactivated, true);
  assert.equal(result.copied.price, true);
  assert.equal(result.variantDataMoved, false);
  assert.equal(
    client.records.platform_offers.find((offer) => offer.id === GOFOOD_OFFER_ID)
      .is_active,
    false
  );
  assert.equal(
    client.records.products.find((product) => product.id === PRODUCT_ID)
      .is_active,
    false
  );
});

test("mapping confirmation rejects a target offer that is already active", async () => {
  const client = createClient({
    platform_offers: [
      offerRow({
        id: GOFOOD_OFFER_ID,
        productId: PRODUCT_ID,
        platformId: GOFOOD_ID,
        code: "gofood",
        name: "GoFood",
        price: 20000,
      }),
      offerRow({
        id: randomUUID(),
        productId: PRODUCT_ID_2,
        platformId: GOFOOD_ID,
        code: "gofood",
        name: "GoFood",
        price: 19000,
      }),
    ],
  });

  await assert.rejects(
    confirmProductMapping({
      supabaseClient: client,
      productId: PRODUCT_ID_2,
      body: { sourceProductId: PRODUCT_ID, platformCode: "gofood" },
    }),
    (error) => error?.code === "OFFER_EXISTS"
  );
});

test("comparison applies variant prices and vouchers and reports cheapest", async () => {
  const client = createClient(
    {
      platform_variant_prices: [
        {
          id: randomUUID(),
          offer_id: GOFOOD_OFFER_ID,
          variant_option_id: VARIANT_OPTION_ID,
          additional_price: 3000,
          currency: "IDR",
          source_type: "manual",
          recorded_at: "2026-01-02T00:00:00.000Z",
        },
        {
          id: randomUUID(),
          offer_id: GRABFOOD_OFFER_ID,
          variant_option_id: VARIANT_OPTION_ID,
          additional_price: 4000,
          currency: "IDR",
          source_type: "manual",
          recorded_at: "2026-01-02T00:00:00.000Z",
        },
      ],
      platform_variant_availability: [
        {
          id: randomUUID(),
          offer_id: GOFOOD_OFFER_ID,
          variant_option_id: VARIANT_OPTION_ID,
          status: "available",
          source_type: "manual",
          recorded_at: "2026-01-02T00:00:00.000Z",
        },
        {
          id: randomUUID(),
          offer_id: GRABFOOD_OFFER_ID,
          variant_option_id: VARIANT_OPTION_ID,
          status: "available",
          source_type: "manual",
          recorded_at: "2026-01-02T00:00:00.000Z",
        },
      ],
    },
    (name) => {
      assert.equal(name, "resolve_platform_voucher");
      return {
        data: {
          id: randomUUID(),
          platformId: GOFOOD_ID,
          platformCode: "gofood",
          platformName: "GoFood",
          code: "SAVE10",
          title: "Diskon",
          discountType: "percentage",
          discountValue: 10,
          maxDiscount: null,
          minTransaction: 0,
          currency: "IDR",
          startsAt: "2026-01-01T00:00:00.000Z",
          endsAt: "2099-12-31T00:00:00.000Z",
          verificationStatus: "verified",
          isActive: true,
        },
        error: null,
      };
    }
  );

  const result = await comparePlatformPrices({
    supabaseClient: client,
    user: null,
    body: {
      productId: PRODUCT_ID,
      variantOptionIds: [VARIANT_OPTION_ID],
      voucherCodes: { gofood: "SAVE10" },
      address: { addressLine: "Jl. Merdeka 1", city: "Bandung" },
    },
  });

  assert.equal(result.platforms.length, 2);
  assert.equal(result.platforms[0].platform.code, "gofood");
  assert.equal(result.platforms[0].basePrice, 20000);
  assert.equal(result.platforms[0].variantAdjustment, 3000);
  assert.equal(result.platforms[0].discountAmount, 2300);
  assert.equal(result.platforms[0].priceAfterDiscount, 20700);
  assert.equal(result.platforms[0].shippingFee, 10000);
  assert.equal(result.platforms[0].serviceFee, 2000);
  assert.equal(result.platforms[0].totalEstimate, 32700);
  assert.equal(result.platforms[0].feesIncluded, true);
  assert.equal(result.platforms[0].totalBasis, "menu_variant_after_voucher_with_fees");
  assert.equal(result.platforms[0].isEstimate, true);
  assert.equal(result.platforms[1].discountAmount, 0);
  assert.equal(result.platforms[1].priceAfterDiscount, 25000);
  assert.equal(result.platforms[1].shippingFee, 12000);
  assert.equal(result.platforms[1].serviceFee, 3000);
  assert.equal(result.platforms[1].totalEstimate, 40000);
  assert.deepEqual(result.cheapestPlatforms, ["gofood"]);
  assert.equal(result.address.source, "manual");
  assert.equal(result.feesAvailable, true);
  assert.equal(
    result.comparisonBasis,
    "menu_variant_voucher_and_platform_fees"
  );
});

test("comparison applies backend default demo vouchers when codes are omitted", async () => {
  const requestedCodes = [];
  const client = createClient(
    {
      platforms: [
        platform(GOFOOD_ID, "gofood", "GoFood", {
          shippingFee: 10000,
          serviceFee: 2000,
          defaultVoucherCode: "DEMO10",
        }),
        platform(GRABFOOD_ID, "grabfood", "GrabFood", {
          shippingFee: 12000,
          serviceFee: 3000,
          defaultVoucherCode: "GRAB15",
        }),
      ],
    },
    (name, args) => {
      assert.equal(name, "resolve_platform_voucher");
      requestedCodes.push(`${args.p_platform_code}:${args.p_code}`);
      const isGofood = args.p_platform_code === "gofood";

      return {
        data: {
          id: randomUUID(),
          platformId: isGofood ? GOFOOD_ID : GRABFOOD_ID,
          platformCode: args.p_platform_code,
          platformName: isGofood ? "GoFood" : "GrabFood",
          code: args.p_code,
          title: "Diskon Demo",
          discountType: "percentage",
          discountValue: isGofood ? 10 : 15,
          maxDiscount: isGofood ? 15000 : 20000,
          minTransaction: 0,
          currency: "IDR",
          startsAt: "2026-01-01T00:00:00.000Z",
          endsAt: "2099-12-31T00:00:00.000Z",
          verificationStatus: "unverified",
          isActive: true,
        },
        error: null,
      };
    }
  );

  const result = await comparePlatformPrices({
    supabaseClient: client,
    user: null,
    body: { productId: PRODUCT_ID, variantOptionIds: [VARIANT_OPTION_ID] },
  });

  assert.deepEqual(requestedCodes, ["gofood:DEMO10", "grabfood:GRAB15"]);

  const gofood = result.platforms.find(
    (platform) => platform.platform.code === "gofood"
  );
  const grabfood = result.platforms.find(
    (platform) => platform.platform.code === "grabfood"
  );

  assert.equal(gofood.voucher.code, "DEMO10");
  assert.equal(gofood.discountAmount, 2200);
  assert.equal(gofood.priceAfterDiscount, 19800);
  assert.equal(gofood.totalEstimate, 31800);
  assert.equal(grabfood.voucher.code, "GRAB15");
  assert.equal(grabfood.discountAmount, 3450);
  assert.equal(grabfood.priceAfterDiscount, 19550);
  assert.equal(grabfood.totalEstimate, 34550);
  assert.deepEqual(result.cheapestPlatforms, ["gofood"]);
  assert.equal(result.feesAvailable, true);
});

test("comparison explicit voucher code overrides the platform default", async () => {
  const requestedCodes = [];
  const client = createClient(
    {
      platforms: [
        platform(GOFOOD_ID, "gofood", "GoFood", {
          defaultVoucherCode: "DEMO10",
        }),
        platform(GRABFOOD_ID, "grabfood", "GrabFood", {
          shippingFee: 12000,
          serviceFee: 3000,
        }),
      ],
    },
    (name, args) => {
      assert.equal(name, "resolve_platform_voucher");
      requestedCodes.push(`${args.p_platform_code}:${args.p_code}`);

      return {
        data: {
          id: randomUUID(),
          platformId: GOFOOD_ID,
          platformCode: "gofood",
          platformName: "GoFood",
          code: args.p_code,
          title: "Voucher Pilihan",
          discountType: "nominal",
          discountValue: 5000,
          maxDiscount: null,
          minTransaction: 0,
          currency: "IDR",
          startsAt: "2026-01-01T00:00:00.000Z",
          endsAt: "2099-12-31T00:00:00.000Z",
          verificationStatus: "verified",
          isActive: true,
        },
        error: null,
      };
    }
  );

  const result = await comparePlatformPrices({
    supabaseClient: client,
    user: null,
    body: {
      productId: PRODUCT_ID,
      variantOptionIds: [VARIANT_OPTION_ID],
      voucherCodes: { gofood: "PILIH5" },
    },
  });

  assert.deepEqual(requestedCodes, ["gofood:PILIH5"]);
  const gofood = result.platforms.find(
    (platform) => platform.platform.code === "gofood"
  );
  assert.equal(gofood.voucher.code, "PILIH5");
  assert.equal(gofood.discountAmount, 5000);
  assert.equal(gofood.priceAfterDiscount, 17000);
  assert.equal(gofood.totalEstimate, 29000);
});

test("comparison treats unknown availability as unavailable", async () => {
  const client = createClient({
    platform_offers: [
      offerRow({
        id: GOFOOD_OFFER_ID,
        productId: PRODUCT_ID,
        platformId: GOFOOD_ID,
        code: "gofood",
        name: "GoFood",
        price: 20000,
        status: "unknown",
      }),
      offerRow({
        id: GRABFOOD_OFFER_ID,
        productId: PRODUCT_ID,
        platformId: GRABFOOD_ID,
        code: "grabfood",
        name: "GrabFood",
        price: 21000,
        status: "unavailable",
      }),
    ],
  });

  const result = await comparePlatformPrices({
    supabaseClient: client,
    user: null,
    body: { productId: PRODUCT_ID, variantOptionIds: [VARIANT_OPTION_ID] },
  });

  assert.equal(result.platforms.length, 0);
  assert.equal(result.cheapestPlatforms.length, 0);
  assert.equal(result.unavailablePlatforms.length, 2);
  assert.equal(
    result.unavailablePlatforms[0].reason,
    "AVAILABILITY_UNKNOWN"
  );
  assert.equal(result.unavailablePlatforms[1].reason, "UNAVAILABLE");
});

test("comparison uses product variant fallback and adds backend platform fees", async () => {
  const client = createClient();

  const result = await comparePlatformPrices({
    supabaseClient: client,
    user: null,
    body: { productId: PRODUCT_ID, variantOptionIds: [VARIANT_OPTION_ID] },
  });

  const gofood = result.platforms.find(
    (platform) => platform.platform.code === "gofood"
  );

  assert.equal(gofood.basePrice, 20000);
  assert.equal(gofood.variantAdjustment, 2000);
  assert.equal(gofood.variantAdjustments[0].source, "product_variant");
  assert.equal(gofood.priceBeforeDiscount, 22000);
  assert.equal(gofood.discountAmount, 0);
  assert.equal(gofood.priceAfterDiscount, 22000);
  assert.equal(gofood.shippingFee, 10000);
  assert.equal(gofood.serviceFee, 2000);
  assert.equal(gofood.totalEstimate, 34000);
  assert.equal(gofood.feesIncluded, true);
  assert.equal(gofood.totalBasis, "menu_variant_after_voucher_with_fees");
  assert.equal(result.feesAvailable, true);
  assert.equal(
    result.comparisonBasis,
    "menu_variant_voucher_and_platform_fees"
  );
  assert.match(result.message, /ongkir dan biaya layanan dummy/);
});

test("comparison excludes a platform whose selected variant is unavailable", async () => {
  const client = createClient({
    platform_variant_availability: [
      {
        id: randomUUID(),
        offer_id: GOFOOD_OFFER_ID,
        variant_option_id: VARIANT_OPTION_ID,
        status: "unavailable",
        source_type: "manual",
        recorded_at: "2026-01-02T00:00:00.000Z",
      },
    ],
  });

  const result = await comparePlatformPrices({
    supabaseClient: client,
    user: null,
    body: { productId: PRODUCT_ID, variantOptionIds: [VARIANT_OPTION_ID] },
  });

  assert.deepEqual(
    result.platforms.map((platform) => platform.platform.code),
    ["grabfood"]
  );
  assert.equal(result.unavailablePlatforms.length, 1);
  assert.equal(result.unavailablePlatforms[0].platform.code, "gofood");
  assert.equal(result.unavailablePlatforms[0].reason, "VARIANT_UNAVAILABLE");
  assert.equal(result.feesAvailable, true);
});

test("comparison keeps menu and variant total when voucher cannot apply", async () => {
  const client = createClient(
    {
      platform_variant_prices: [
        {
          id: randomUUID(),
          offer_id: GOFOOD_OFFER_ID,
          variant_option_id: VARIANT_OPTION_ID,
          additional_price: 3000,
          currency: "IDR",
          source_type: "manual",
          recorded_at: "2026-01-02T00:00:00.000Z",
        },
      ],
    },
    (name) => {
      assert.equal(name, "resolve_platform_voucher");
      return {
        data: {
          id: randomUUID(),
          platformId: GOFOOD_ID,
          platformCode: "gofood",
          platformName: "GoFood",
          code: "BIG50",
          title: "Diskon Besar",
          discountType: "nominal",
          discountValue: 50000,
          maxDiscount: null,
          minTransaction: 50000,
          currency: "IDR",
          startsAt: "2026-01-01T00:00:00.000Z",
          endsAt: "2099-12-31T00:00:00.000Z",
          verificationStatus: "verified",
          isActive: true,
        },
        error: null,
      };
    }
  );

  const result = await comparePlatformPrices({
    supabaseClient: client,
    user: null,
    body: {
      productId: PRODUCT_ID,
      variantOptionIds: [VARIANT_OPTION_ID],
      voucherCodes: { gofood: "BIG50" },
    },
  });

  const gofood = result.platforms.find(
    (platform) => platform.platform.code === "gofood"
  );

  assert.equal(gofood.priceBeforeDiscount, 23000);
  assert.equal(gofood.voucher.applied, false);
  assert.equal(gofood.voucher.reason, "MIN_TRANSACTION_NOT_MET");
  assert.equal(gofood.discountAmount, 0);
  assert.equal(gofood.priceAfterDiscount, 23000);
  assert.equal(gofood.shippingFee, 10000);
  assert.equal(gofood.serviceFee, 2000);
  assert.equal(gofood.totalEstimate, 35000);
  assert.equal(gofood.feesIncluded, true);
  assert.equal(result.feesAvailable, true);
});
