import test from "node:test";
import assert from "node:assert/strict";
import {
  getSubmissionDetail,
  listUserSubmissions,
  SubmissionReadServiceError,
} from "../lib/server/submission/read.service.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "99999999-9999-4999-8999-999999999999";
const SUBMISSION_ID = "22222222-2222-4222-8222-222222222222";
const RESTAURANT_ID = "33333333-3333-4333-8333-333333333333";

const restaurant = {
  id: RESTAURANT_ID,
  name: "Warung Soto Bening",
  address: "Tembalang, Semarang",
  image_url: "https://example.test/restaurant.jpg",
};

const baseSubmission = {
  id: SUBMISSION_ID,
  applicant_id: USER_ID,
  restaurant_id: RESTAURANT_ID,
  submission_type: "claim",
  status: "pending_approval",
  submitted_at: "2026-12-12T08:00:00.000Z",
  resubmitted_at: null,
  cancelled_at: null,
  cancel_reason: null,
  created_at: "2026-12-12T08:00:00.000Z",
  updated_at: "2026-12-12T08:00:00.000Z",
  restaurant,
};

function createMockSupabase(responses = {}) {
  const calls = [];
  const queues = Object.fromEntries(
    Object.entries(responses).map(([table, value]) => [
      table,
      Array.isArray(value) ? [...value] : [value],
    ])
  );

  return {
    calls,
    from(table) {
      calls.push({ method: "from", table });
      const queue = queues[table];
      if (!queue || queue.length === 0) {
        throw new Error(`No mock response configured for table: ${table}`);
      }
      const result = queue.shift();
      const builder = {
        select(columns, options) {
          calls.push({ method: "select", table, columns, options });
          return builder;
        },
        eq(column, value) {
          calls.push({ method: "eq", table, column, value });
          return builder;
        },
        order(column, options) {
          calls.push({ method: "order", table, column, options });
          return builder;
        },
        limit(value) {
          calls.push({ method: "limit", table, value });
          return builder;
        },
        range(from, to) {
          calls.push({ method: "range", table, from, to });
          return Promise.resolve(result);
        },
        maybeSingle() {
          calls.push({ method: "maybeSingle", table });
          return Promise.resolve(result);
        },
        then(resolve, reject) {
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return builder;
    },
  };
}

const ok = (data, count = null) => ({ data, error: null, count });
const failed = (error) => ({ data: null, error, count: null });

test("mengambil daftar submission milik User dan memetakan field ke camelCase", async () => {
  const client = createMockSupabase({
    umkm_submissions: ok([baseSubmission], 1),
  });

  const result = await listUserSubmissions(client, USER_ID);

  assert.deepEqual(result, {
    items: [{
      id: SUBMISSION_ID,
      type: "claim",
      status: "pending_approval",
      restaurantId: RESTAURANT_ID,
      restaurant: {
        id: RESTAURANT_ID,
        name: "Warung Soto Bening",
        address: "Tembalang, Semarang",
        imageUrl: "https://example.test/restaurant.jpg",
      },
      submittedAt: "2026-12-12T08:00:00.000Z",
      resubmittedAt: null,
      createdAt: "2026-12-12T08:00:00.000Z",
      updatedAt: "2026-12-12T08:00:00.000Z",
    }],
    pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
  });
  assert.ok(client.calls.some((call) => call.method === "eq"
    && call.table === "umkm_submissions"
    && call.column === "applicant_id"
    && call.value === USER_ID));
  assert.ok(client.calls.some((call) => call.method === "order"
    && call.column === "submitted_at"
    && call.options.ascending === false));
});

test("menerapkan pagination dan menghitung total halaman", async () => {
  const client = createMockSupabase({
    umkm_submissions: ok([baseSubmission], 21),
  });

  const result = await listUserSubmissions(client, USER_ID, { page: 2, pageSize: 10 });

  assert.deepEqual(result.pagination, {
    page: 2,
    pageSize: 10,
    total: 21,
    totalPages: 3,
  });
  assert.ok(client.calls.some((call) => call.method === "range" && call.from === 10 && call.to === 19));
});

test("daftar pengajuan promosi menurunkan status lifecycle dari invoice dan jadwal", async () => {
  const promotionSubmission = {
    ...baseSubmission,
    submission_type: "promotion",
    status: "pending_payment",
  };
  const client = createMockSupabase({
    umkm_submissions: ok([promotionSubmission], 1),
    payment_invoices: ok({
      payment_status: "paid",
      due_at: "2027-01-06T10:00:00.000Z",
      paid_at: "2026-12-30T10:00:00.000Z",
      refund_status: "not_requested",
    }),
    promotions: ok({
      id: "77777777-7777-4777-8777-777777777777",
      starts_at: "2027-01-01T00:00:00.000Z",
      ends_at: "2027-01-08T00:00:00.000Z",
      cancelled_at: null,
    }),
  });

  const result = await listUserSubmissions(client, USER_ID, {
    now: new Date("2026-12-31T00:00:00.000Z"),
  });

  assert.equal(result.items[0].status, "scheduled");
});

test("menerapkan filter type dan status", async () => {
  const client = createMockSupabase({ umkm_submissions: ok([], 0) });

  const result = await listUserSubmissions(client, USER_ID, {
    type: "correction",
    status: "revision_requested",
  });

  assert.deepEqual(result.items, []);
  assert.equal(result.pagination.totalPages, 0);
  assert.ok(client.calls.some((call) => call.method === "eq"
    && call.column === "submission_type" && call.value === "correction"));
  assert.ok(client.calls.some((call) => call.method === "eq"
    && call.column === "status" && call.value === "revision_requested"));
});

test("menolak Applicant ID tidak valid sebelum query database", async () => {
  const client = createMockSupabase();

  await assert.rejects(
    listUserSubmissions(client, "invalid-user-id"),
    (error) => error instanceof SubmissionReadServiceError
      && error.code === "UNAUTHENTICATED"
      && error.status === 401
  );
  assert.equal(client.calls.length, 0);
});

test("menolak pagination tidak valid sebelum query database", async () => {
  const client = createMockSupabase();

  await assert.rejects(
    listUserSubmissions(client, USER_ID, { page: 0, pageSize: 20 }),
    { code: "INVALID_PAGINATION", status: 400 }
  );
  await assert.rejects(
    listUserSubmissions(client, USER_ID, { page: 1, pageSize: 51 }),
    { code: "INVALID_PAGINATION", status: 400 }
  );
  assert.equal(client.calls.length, 0);
});

test("menolak filter tipe atau status yang tidak dikenal", async () => {
  const client = createMockSupabase();

  await assert.rejects(
    listUserSubmissions(client, USER_ID, { type: "unknown" }),
    { code: "INVALID_SUBMISSION_TYPE", status: 400 }
  );
  await assert.rejects(
    listUserSubmissions(client, USER_ID, { status: "unknown" }),
    { code: "INVALID_SUBMISSION_STATUS", status: 400 }
  );
  assert.equal(client.calls.length, 0);
});

test("mengembalikan daftar kosong dan pagination saat User belum punya pengajuan", async () => {
  const client = createMockSupabase({ umkm_submissions: ok([], 0) });

  const result = await listUserSubmissions(client, USER_ID);

  assert.deepEqual(result.items, []);
  assert.deepEqual(result.pagination, { page: 1, pageSize: 20, total: 0, totalPages: 0 });
});

test("memetakan error database menjadi error aman", async () => {
  const client = createMockSupabase({
    umkm_submissions: failed({ code: "XX000", message: "secret internal database detail" }),
  });

  await assert.rejects(
    listUserSubmissions(client, USER_ID),
    (error) => error instanceof SubmissionReadServiceError
      && error.code === "SUBMISSION_FETCH_FAILED"
      && error.status === 500
      && !error.message.includes("secret internal database detail")
  );
});

test("mengambil detail Claim beserta catatan review yang terlihat bagi pemohon", async () => {
  const client = createMockSupabase({
    umkm_submissions: ok(baseSubmission),
    claim_submission_details: ok({
      applicant_full_name: "Nama Pemohon",
      applicant_phone: "081234567890",
      business_relationship: "Pemilik",
      social_media_url: null,
      official_contact: "081234567890",
      additional_information: "Informasi tambahan",
    }),
    submission_reviews: ok([{
      id: "44444444-4444-4444-8444-444444444444",
      action: "request_revision",
      note: "Mohon unggah bukti kepemilikan.",
      reviewed_at: "2026-12-13T08:00:00.000Z",
    }]),
  });

  const result = await getSubmissionDetail(client, SUBMISSION_ID, { applicantId: USER_ID });

  assert.equal(result.details.claim.applicantFullName, "Nama Pemohon");
  assert.equal(result.details.claim.socialMediaUrl, null);
  assert.equal(result.reviews.length, 1);
  assert.equal(result.reviews[0].note, "Mohon unggah bukti kepemilikan.");
  assert.ok(client.calls.some((call) => call.method === "eq"
    && call.table === "umkm_submissions"
    && call.column === "applicant_id"
    && call.value === USER_ID));
  assert.ok(client.calls.some((call) => call.method === "eq"
    && call.table === "submission_reviews"
    && call.column === "visible_to_applicant"
    && call.value === true));
});

test("mengambil detail Correction beserta seluruh item sesuai urutan sort_order", async () => {
  const correctionSubmission = {
    ...baseSubmission,
    submission_type: "correction",
    status: "revision_requested",
  };
  const client = createMockSupabase({
    umkm_submissions: ok(correctionSubmission),
    correction_submission_details: ok({ additional_information: "Tolong periksa alamat." }),
    correction_submission_items: ok([{
      id: "55555555-5555-4555-8555-555555555555",
      field_key: "address",
      field_label: "Alamat",
      current_value: "Alamat lama",
      proposed_value: "Alamat baru",
      reason: "Bisnis pindah lokasi.",
      sort_order: 0,
    }]),
    submission_reviews: ok([]),
  });

  const result = await getSubmissionDetail(client, SUBMISSION_ID, { applicantId: USER_ID });

  assert.equal(result.details.correction.additionalInformation, "Tolong periksa alamat.");
  assert.equal(result.details.correction.items.length, 1);
  assert.equal(result.details.correction.items[0].fieldKey, "address");
  assert.equal(result.details.correction.items[0].proposedValue, "Alamat baru");
  assert.deepEqual(
    client.calls.filter((call) => call.method === "order" && call.table === "correction_submission_items")
      .map((call) => call.column),
    ["sort_order", "created_at"]
  );
});

test("mengambil detail Promotion dari snapshot paket, bukan harga paket terbaru", async () => {
  const promotionSubmission = {
    ...baseSubmission,
    submission_type: "promotion",
    status: "pending_payment",
  };
  const startsAt = "2027-01-01T00:00:00.000Z";
  const client = createMockSupabase({
    umkm_submissions: ok(promotionSubmission),
    promotion_submission_details: ok({
      package_id: "66666666-6666-4666-8666-666666666666",
      package_name_snapshot: "Paket Basic",
      package_price_snapshot: "50000.00",
      package_currency_snapshot: "IDR",
      package_duration_days_snapshot: 7,
      package_terms_snapshot: "Satu restoran.",
      promotion_title: "Promo Akhir Tahun",
      promotion_description: null,
      starts_at: startsAt,
    }),
    payment_invoices: ok({
      payment_status: "paid",
      paid_at: "2026-12-30T10:00:00.000Z",
      due_at: "2027-01-06T10:00:00.000Z",
      refund_status: "not_requested",
    }),
    promotions: ok({
      id: "77777777-7777-4777-8777-777777777777",
      starts_at: startsAt,
      ends_at: "2027-01-08T00:00:00.000Z",
      cancelled_at: null,
    }),
    submission_reviews: ok([]),
  });

  const result = await getSubmissionDetail(client, SUBMISSION_ID, {
    applicantId: USER_ID,
    now: new Date("2026-12-31T00:00:00.000Z"),
  });

  assert.equal(result.details.promotion.package.priceAmount, 50000);
  assert.equal(result.details.promotion.package.durationDays, 7);
  assert.equal(result.details.promotion.promotionTitle, "Promo Akhir Tahun");
  assert.equal(result.details.promotion.lifecycle.status, "scheduled");
  assert.equal(result.details.promotion.lifecycle.promotionId, "77777777-7777-4777-8777-777777777777");
  assert.equal(result.details.promotion.lifecycle.endsAt, "2027-01-08T00:00:00.000Z");
  assert.ok(client.calls.some((call) => call.method === "from" && call.table === "promotion_submission_details"));
  assert.ok(client.calls.some((call) => call.method === "from" && call.table === "payment_invoices"));
  assert.ok(client.calls.some((call) => call.method === "from" && call.table === "promotions"));
  assert.equal(client.calls.some((call) => call.method === "from" && call.table === "promotion_packages"), false);
});

test("mengembalikan 404 untuk submission milik User lain atau tidak ditemukan", async () => {
  const client = createMockSupabase({ umkm_submissions: ok(null) });

  await assert.rejects(
    getSubmissionDetail(client, SUBMISSION_ID, { applicantId: OTHER_USER_ID }),
    { code: "SUBMISSION_NOT_FOUND", status: 404 }
  );
});

test("menolak Submission ID yang bukan UUID sebelum query database", async () => {
  const client = createMockSupabase();

  await assert.rejects(
    getSubmissionDetail(client, "not-a-uuid", { applicantId: USER_ID }),
    { code: "INVALID_SUBMISSION_ID", status: 400 }
  );
  assert.equal(client.calls.length, 0);
});

test("Admin dapat membaca detail tanpa filter applicant_id dan hanya melihat review terbaru", async () => {
  const client = createMockSupabase({
    umkm_submissions: ok(baseSubmission),
    claim_submission_details: ok({
      applicant_full_name: "Nama Pemohon",
      applicant_phone: "081234567890",
      business_relationship: "Pemilik",
    }),
    submission_reviews: ok([]),
  });

  await getSubmissionDetail(client, SUBMISSION_ID, { isAdmin: true });

  assert.equal(client.calls.some((call) => call.method === "eq"
    && call.table === "umkm_submissions"
    && call.column === "applicant_id"), false);
  assert.equal(client.calls.some((call) => call.method === "eq"
    && call.table === "submission_reviews"
    && call.column === "visible_to_applicant"), false);
  assert.ok(client.calls.some((call) => call.method === "limit"
    && call.table === "submission_reviews"
    && call.value === 1));
});

test("memetakan kegagalan query detail menjadi error aman", async () => {
  const client = createMockSupabase({
    umkm_submissions: failed({ code: "XX000", message: "private database error" }),
  });

  await assert.rejects(
    getSubmissionDetail(client, SUBMISSION_ID, { applicantId: USER_ID }),
    (error) => error instanceof SubmissionReadServiceError
      && error.code === "SUBMISSION_FETCH_FAILED"
      && error.status === 500
      && !error.message.includes("private database error")
  );
});
