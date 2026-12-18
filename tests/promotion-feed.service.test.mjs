import test from "node:test";
import assert from "node:assert/strict";

import {
  getActivePromotionFeed,
  PromotionFeedServiceError,
} from "../lib/server/promotion/promotion-feed.service.js";

const promotionRow = {
  promotion_id: "77777777-7777-4777-8777-777777777777",
  restaurant_id: "33333333-3333-4333-8333-333333333333",
  restaurant_slug: "warung-soto-bening",
  restaurant_name: "Warung Soto Bening",
  restaurant_description: "Soto ayam rumahan.",
  restaurant_address: "Tembalang, Semarang",
  restaurant_image_url: "https://example.test/restaurant.jpg",
  promotion_title: "Promo Akhir Tahun",
  promotion_description: "Diskon menu pilihan.",
  starts_at: "2026-12-15T00:00:00.000Z",
  ends_at: "2026-12-22T00:00:00.000Z",
};

function createMockClient({ data = [], error = null } = {}) {
  const calls = [];
  return {
    calls,
    async rpc(functionName, args) {
      calls.push({ functionName, args });
      return { data, error };
    },
  };
}

test("mengambil feed aktif melalui public RPC dan memetakan field ke camelCase", async () => {
  const client = createMockClient({ data: [promotionRow] });

  const result = await getActivePromotionFeed(client);

  assert.deepEqual(result, [{
    id: promotionRow.promotion_id,
    title: "Promo Akhir Tahun",
    description: "Diskon menu pilihan.",
    startsAt: "2026-12-15T00:00:00.000Z",
    endsAt: "2026-12-22T00:00:00.000Z",
    restaurant: {
      id: promotionRow.restaurant_id,
      slug: "warung-soto-bening",
      name: "Warung Soto Bening",
      description: "Soto ayam rumahan.",
      address: "Tembalang, Semarang",
      imageUrl: "https://example.test/restaurant.jpg",
    },
  }]);
  assert.deepEqual(client.calls, [{
    functionName: "get_active_promotion_feed",
    args: { p_limit: 20 },
  }]);
});

test("menggunakan limit yang diminta dan mengembalikan array kosong", async () => {
  const client = createMockClient({ data: [] });
  assert.deepEqual(await getActivePromotionFeed(client, { limit: 7 }), []);
  assert.deepEqual(client.calls[0].args, { p_limit: 7 });
});

test("menolak limit tidak valid sebelum memanggil database", async () => {
  const client = createMockClient();

  await assert.rejects(
    getActivePromotionFeed(client, { limit: 51 }),
    (error) => error instanceof PromotionFeedServiceError
      && error.code === "INVALID_PROMOTION_FEED_LIMIT"
      && error.status === 400
  );
  assert.equal(client.calls.length, 0);
});

test("memetakan error database menjadi error aman", async () => {
  const client = createMockClient({
    error: { code: "42501", message: "secret database detail" },
  });

  await assert.rejects(
    getActivePromotionFeed(client),
    (error) => error instanceof PromotionFeedServiceError
      && error.code === "PROMOTION_FEED_QUERY_FAILED"
      && error.status === 503
      && !error.message.includes("secret database detail")
  );
});

test("menolak response RPC yang tidak berupa array", async () => {
  const client = createMockClient({ data: null });

  await assert.rejects(
    getActivePromotionFeed(client),
    (error) => error instanceof PromotionFeedServiceError
      && error.code === "INVALID_PROMOTION_FEED_RESPONSE"
  );
});

test("menolak row feed yang kehilangan field identitas", async () => {
  const client = createMockClient({ data: [{ ...promotionRow, restaurant_name: " " }] });

  await assert.rejects(
    getActivePromotionFeed(client),
    (error) => error instanceof PromotionFeedServiceError
      && error.code === "INVALID_PROMOTION_FEED_RESPONSE"
  );
});


test("menolak periode promosi yang tidak valid", async () => {
  const client = createMockClient({
    data: [{ ...promotionRow, ends_at: promotionRow.starts_at }],
  });

  await assert.rejects(
    getActivePromotionFeed(client),
    (error) => error instanceof PromotionFeedServiceError
      && error.code === "INVALID_PROMOTION_FEED_RESPONSE"
  );
});
