import test from "node:test";
import assert from "node:assert/strict";

import {
  diceCoefficient,
  findDuplicateCandidates,
  findDuplicateProduct,
  normalizeAddress,
  normalizeText,
  restaurantMatchKey,
  tokenSimilarity,
} from "../lib/server/catalog/import/duplicates.js";

const restaurants = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    name: "DEMO Dapur Pandan Semarang",
    address: "Jl. Contoh Demo No. 1, Semarang",
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    name: "DEMO Warung Melati",
    address: "Jl. Contoh Demo No. 2, Semarang",
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    name: "Kedai Kopi Banyumanik",
    address: "Jl. Kopi No. 3, Banyumanik",
  },
];

test("normalizeText removes accents, punctuation, and case", () => {
  assert.equal(normalizeText("  Café  Jl. A!  "), "cafe jl a");
  assert.equal(normalizeText(null), "");
});

test("normalizeAddress removes common Indonesian address stopwords", () => {
  assert.equal(
    normalizeAddress("Jl. Contoh No. 1, Kel. Tembalang, Kec. Tembalang"),
    "contoh 1 tembalang tembalang"
  );
});

test("restaurantMatchKey is stable for equal name and address", () => {
  assert.equal(
    restaurantMatchKey("Warung A", "Jl. A No. 1"),
    "warung a|a 1"
  );
});

test("diceCoefficient and tokenSimilarity detect equal and similar text", () => {
  assert.equal(diceCoefficient("warung melati", "warung melati"), 1);
  assert.equal(tokenSimilarity("warung melati", "warung melati"), 1);
  assert.ok(diceCoefficient("warung melati", "warung mawar") < 1);
  assert.ok(tokenSimilarity("warung melati", "warung mawar") < 1);
});

test("findDuplicateCandidates returns an exact match with score 1", () => {
  const candidates = findDuplicateCandidates(
    {
      restaurant_name: "DEMO Dapur Pandan Semarang",
      restaurant_address: "Jl. Contoh Demo No. 1, Semarang",
    },
    restaurants
  );

  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].restaurantId, restaurants[0].id);
  assert.equal(candidates[0].score, 1);
  assert.equal(candidates[0].reason, "nama dan alamat sama");
});

test("findDuplicateCandidates matches a similar name when address also matches", () => {
  const candidates = findDuplicateCandidates(
    {
      restaurant_name: "Dapur Pandan Semarang",
      restaurant_address: "Jl. Contoh Demo No. 1, Semarang",
    },
    restaurants
  );

  assert.ok(candidates.length >= 1);
  assert.equal(candidates[0].restaurantId, restaurants[0].id);
  assert.ok(candidates[0].score >= 0.75);
});

test("findDuplicateCandidates returns no candidates for unrelated data", () => {
  const candidates = findDuplicateCandidates(
    {
      restaurant_name: "Bakery Baru Sekali",
      restaurant_address: "Jl. Jauh No. 99, Ungaran",
    },
    restaurants
  );

  assert.deepEqual(candidates, []);
});

test("findDuplicateCandidates caps results at three candidates", () => {
  const many = [
    { id: "1", name: "Warung Sama", address: "Jl. A" },
    { id: "2", name: "Warung Sama", address: "Jl. B" },
    { id: "3", name: "Warung Sama", address: "Jl. C" },
    { id: "4", name: "Warung Sama", address: "Jl. D" },
  ];

  const candidates = findDuplicateCandidates(
    { restaurant_name: "Warung Sama", restaurant_address: "Jl. E" },
    many
  );

  assert.equal(candidates.length, 3);
});

test("findDuplicateProduct matches normalized product names", () => {
  const products = [
    { id: "p1", name: "DEMO Nasi Ayam Panggang" },
    { id: "p2", name: "DEMO Es Teh Manis" },
  ];

  assert.deepEqual(
    findDuplicateProduct({ product_name: "demo nasi ayam panggang" }, products),
    { productId: "p1", name: "DEMO Nasi Ayam Panggang" }
  );
  assert.equal(
    findDuplicateProduct({ product_name: "Menu Baru" }, products),
    null
  );
  assert.equal(findDuplicateProduct({ product_name: "" }, products), null);
});
