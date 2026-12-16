import test from "node:test";
import assert from "node:assert/strict";

import {
  handleGetPromotionFeed,
} from "../lib/server/promotion/promotion-feed-route-handler.js";
import {
  PromotionFeedServiceError,
} from "../lib/server/promotion/promotion-feed.service.js";

function createRequest(query = "") {
  return new Request(`https://example.test/api/promotions${query}`);
}

const sampleItems = [{
  id: "77777777-7777-4777-8777-777777777777",
  title: "Promo Akhir Tahun",
  description: null,
  startsAt: "2026-12-15T00:00:00.000Z",
  endsAt: "2026-12-22T00:00:00.000Z",
  restaurant: {
    id: "33333333-3333-4333-8333-333333333333",
    slug: "warung-soto-bening",
    name: "Warung Soto Bening",
    description: null,
    address: "Tembalang, Semarang",
    imageUrl: null,
  },
}];

test("mengembalikan daftar promosi aktif dengan format response standar", async () => {
  const client = { rpc() {} };
  let receivedOptions;
  const response = await handleGetPromotionFeed(createRequest("?limit=5"), {
    createClientImpl: async () => client,
    getActivePromotionFeedImpl: async (receivedClient, options) => {
      assert.equal(receivedClient, client);
      receivedOptions = options;
      return sampleItems;
    },
  });

  assert.equal(response.status, 200);
  assert.deepEqual(receivedOptions, { limit: 5 });
  assert.deepEqual(await response.json(), {
    data: { items: sampleItems, count: 1, limit: 5 },
  });
});

test("menggunakan limit default saat parameter tidak diberikan", async () => {
  const response = await handleGetPromotionFeed(createRequest(), {
    createClientImpl: async () => ({ rpc() {} }),
    getActivePromotionFeedImpl: async () => [],
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    data: { items: [], count: 0, limit: 20 },
  });
});

test("menolak limit invalid tanpa membuat Supabase client", async () => {
  let clientCreated = false;
  const response = await handleGetPromotionFeed(createRequest("?limit=51"), {
    createClientImpl: async () => {
      clientCreated = true;
      return {};
    },
  });

  assert.equal(response.status, 400);
  assert.equal(clientCreated, false);
  assert.equal((await response.json()).error.code, "INVALID_PROMOTION_FEED_LIMIT");
});

test("mengembalikan error service tanpa membocorkan detail database", async () => {
  const response = await handleGetPromotionFeed(createRequest(), {
    createClientImpl: async () => ({ rpc() {} }),
    getActivePromotionFeedImpl: async () => {
      throw new PromotionFeedServiceError("Gagal mengambil promotion feed", {
        code: "PROMOTION_FEED_QUERY_FAILED",
        status: 503,
        cause: new Error("secret database detail"),
      });
    },
  });

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, "PROMOTION_FEED_QUERY_FAILED");
  assert.equal(JSON.stringify(body).includes("secret database detail"), false);
});
