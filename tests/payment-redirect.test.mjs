import test from "node:test";
import assert from "node:assert/strict";

import {
  buildPromotionReturnUrl,
  resolveAppBaseUrl,
} from "../lib/server/payment/payment-redirect.js";

const SUBMISSION_ID = "11111111-1111-4111-8111-111111111111";

test("menggunakan NEXT_PUBLIC_SITE_URL sebagai base URL aplikasi", () => {
  const result = resolveAppBaseUrl({
    env: {
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "https://BiteNByte.example.test/",
    },
  });

  assert.equal(result, "https://BiteNByte.example.test");
});

test("memakai origin request ketika env aplikasi belum diatur", () => {
  const result = resolveAppBaseUrl({
    request: { nextUrl: { origin: "https://request.example.test" } },
    env: { NODE_ENV: "production" },
  });

  assert.equal(result, "https://request.example.test");
});

test("menolak base URL production yang bukan HTTPS", () => {
  const result = resolveAppBaseUrl({
    env: {
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "http://BiteNByte.example.test",
    },
  });

  assert.equal(result, null);
});

test("mengizinkan HTTP localhost untuk pengujian production lokal", () => {
  const result = resolveAppBaseUrl({
    env: {
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    },
  });

  assert.equal(result, "http://localhost:3000");
});

test("menolak base URL yang memiliki path atau query", () => {
  assert.equal(
    resolveAppBaseUrl({
      env: {
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "https://BiteNByte.example.test/app",
      },
    }),
    null
  );
  assert.equal(
    resolveAppBaseUrl({
      env: {
        NODE_ENV: "production",
        APP_BASE_URL: "https://BiteNByte.example.test?redirect=evil",
      },
    }),
    null
  );
});

test("membangun URL kembali ke halaman invoice dengan submission ID", () => {
  const result = buildPromotionReturnUrl({
    appBaseUrl: "https://BiteNByte.example.test",
    submissionId: SUBMISSION_ID,
    env: { NODE_ENV: "production" },
  });

  assert.equal(
    result,
    `https://BiteNByte.example.test/umkm/invoices/${SUBMISSION_ID}`
  );
});

test("menolak URL kembali untuk submission ID yang tidak valid", () => {
  const result = buildPromotionReturnUrl({
    appBaseUrl: "https://BiteNByte.example.test",
    submissionId: "not-a-uuid",
    env: { NODE_ENV: "production" },
  });

  assert.equal(result, null);
});
