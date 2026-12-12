
import test from "node:test";
import assert from "node:assert/strict";

import {
  calculatePromotionEndsAt,
  isPromotionPaymentLate,
  isPromotionDisplayable,
  isPromotionPeriodCompleted,
} from "../lib/server/promotion/lifecycle.js";

const startsAt = "2026-12-15T00:00:00.000Z";
const endsAt = "2026-12-22T00:00:00.000Z";
const paidBeforeStart = "2026-12-14T12:00:00.000Z";

test("Menghitung tanggal akhir berdasarkan durasi promosi", () => {
  const result = calculatePromotionEndsAt({
    startsAt,
    durationDays: 7,
  });

  assert.equal(result.toISOString(), endsAt);
});

test("Menolak durasi promosi yang tidak valid", () => {
  assert.throws(
    () => calculatePromotionEndsAt({
      startsAt,
      durationDays: 0,
    }),
    TypeError
  );
});

test("Menolak tanggal mulai yang tidak valid", () => {
  assert.throws(
    () => calculatePromotionEndsAt({
      startsAt: "invalid-date",
      durationDays: 7,
    }),
    TypeError
  );
});

test("Pembayaran belum berhasil tidak dianggap terlambat", () => {
  assert.equal(
    isPromotionPaymentLate({
      paidAt: null,
      startsAt,
    }),
    false
  );
});

test("Pembayaran sebelum tanggal mulai tidak terlambat", () => {
  assert.equal(
    isPromotionPaymentLate({
      paidAt: paidBeforeStart,
      startsAt,
    }),
    false
  );
});

test("Pembayaran tepat pada tanggal mulai tidak terlambat", () => {
  assert.equal(
    isPromotionPaymentLate({
      paidAt: startsAt,
      startsAt,
    }),
    false
  );
});

test("Pembayaran setelah tanggal mulai dianggap terlambat", () => {
  assert.equal(
    isPromotionPaymentLate({
      paidAt: "2026-12-15T00:00:01.000Z",
      startsAt,
    }),
    true
  );
});

test("Promosi belum ditampilkan sebelum tanggal mulai", () => {
  assert.equal(
    isPromotionDisplayable({
      paidAt: paidBeforeStart,
      startsAt,
      endsAt,
      now: "2026-12-14T23:59:59.000Z",
    }),
    false
  );
});

test("Promosi ditampilkan tepat pada tanggal mulai", () => {
  assert.equal(
    isPromotionDisplayable({
      paidAt: paidBeforeStart,
      startsAt,
      endsAt,
      now: startsAt,
    }),
    true
  );
});

test("Promosi ditampilkan selama periode aktif", () => {
  assert.equal(
    isPromotionDisplayable({
      paidAt: paidBeforeStart,
      startsAt,
      endsAt,
      now: "2026-12-18T00:00:00.000Z",
    }),
    true
  );
});

test("Promosi tidak ditampilkan setelah tanggal akhir", () => {
  assert.equal(
    isPromotionDisplayable({
      paidAt: paidBeforeStart,
      startsAt,
      endsAt,
      now: endsAt,
    }),
    false
  );
});

test("Pembayaran terlambat tidak boleh menampilkan promosi", () => {
  assert.equal(
    isPromotionDisplayable({
      paidAt: "2026-12-16T00:00:00.000Z",
      startsAt,
      endsAt,
      now: "2026-12-17T00:00:00.000Z",
    }),
    false
  );
});

test("Promosi yang belum mencapai akhir periode belum selesai", () => {
  assert.equal(
    isPromotionPeriodCompleted({
      paidAt: paidBeforeStart,
      startsAt,
      endsAt,
      now: "2026-12-20T00:00:00.000Z",
    }),
    false
  );
});

test("Promosi menjadi selesai tepat pada tanggal akhir", () => {
  assert.equal(
    isPromotionPeriodCompleted({
      paidAt: paidBeforeStart,
      startsAt,
      endsAt,
      now: endsAt,
    }),
    true
  );
});

test("Pembayaran terlambat tidak dianggap sebagai promosi selesai", () => {
  assert.equal(
    isPromotionPeriodCompleted({
      paidAt: "2026-12-16T00:00:00.000Z",
      startsAt,
      endsAt,
      now: "2026-12-23T00:00:00.000Z",
    }),
    false
  );
});

test("Tanggal akhir harus setelah tanggal mulai", () => {
  assert.throws(
    () => isPromotionDisplayable({
      paidAt: paidBeforeStart,
      startsAt,
      endsAt: startsAt,
      now: startsAt,
    }),
    TypeError
  );
});
