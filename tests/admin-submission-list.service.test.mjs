import test from "node:test";
import assert from "node:assert/strict";
import {
  listAdminSubmissions,
  SubmissionReadServiceError,
} from "../lib/server/submission/read.service.js";

const APPLICANT_ID = "11111111-1111-4111-8111-111111111111";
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
  applicant_id: APPLICANT_ID,
  restaurant_id: RESTAURANT_ID,
  submission_type: "claim",
  status: "pending_approval",
  submitted_at: "2026-12-12T08:00:00.000Z",
  resubmitted_at: null,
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
        range(from, to) {
          calls.push({ method: "range", table, from, to });
          return Promise.resolve(result);
        },
        limit(limit) {
          calls.push({ method: "limit", table, limit });
          return builder;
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

test("Admin mengambil semua jenis pengajuan terbaru dan menerima applicantId", async () => {
  const rows = [
    baseSubmission,
    {
      ...baseSubmission,
      id: "44444444-4444-4444-8444-444444444444",
      submission_type: "correction",
      status: "revision_requested",
    },
    {
      ...baseSubmission,
      id: "55555555-5555-4555-8555-555555555555",
      submission_type: "promotion",
      status: "approved",
    },
  ];
  const client = createMockSupabase({
    umkm_submissions: ok(rows, 3),
    payment_invoices: ok({
      payment_status: "paid",
      due_at: "2026-12-20T00:00:00.000Z",
      paid_at: "2026-12-15T08:00:00.000Z",
      refund_status: "not_requested",
    }),
    promotions: ok({
      id: "66666666-6666-4666-8666-666666666666",
      starts_at: "2027-01-01T00:00:00.000Z",
      ends_at: "2027-01-08T00:00:00.000Z",
      cancelled_at: null,
    }),
  });

  const result = await listAdminSubmissions(client, {
    now: new Date("2026-12-18T00:00:00.000Z"),
  });

  assert.equal(result.items.length, 3);
  assert.deepEqual(result.items.map((item) => item.type), ["claim", "correction", "promotion"]);
  assert.equal(result.items[0].applicantId, APPLICANT_ID);
  assert.equal(result.items[2].status, "scheduled");
  assert.deepEqual(result.items[0].restaurant, {
    id: RESTAURANT_ID,
    name: "Warung Soto Bening",
    address: "Tembalang, Semarang",
    imageUrl: "https://example.test/restaurant.jpg",
  });
  assert.deepEqual(result.pagination, { page: 1, pageSize: 20, total: 3, totalPages: 1 });
  assert.ok(!client.calls.some((call) => call.method === "eq" && call.column === "applicant_id"));
  const selectedColumns = client.calls.find((call) => call.method === "select").columns;
  assert.ok(selectedColumns.includes("applicant_id"));
  assert.ok(selectedColumns.includes("restaurant:restaurants"));
  assert.ok(client.calls.some((call) => call.method === "order"
    && call.column === "submitted_at" && call.options.ascending === false));
});

test("Admin dapat memfilter berdasarkan jenis submission", async () => {
  const client = createMockSupabase({ umkm_submissions: ok([], 0) });

  const result = await listAdminSubmissions(client, { type: "correction" });

  assert.deepEqual(result.items, []);
  assert.ok(client.calls.some((call) => call.method === "eq"
    && call.column === "submission_type" && call.value === "correction"));
});

test("Admin dapat memfilter berdasarkan status submission", async () => {
  const client = createMockSupabase({ umkm_submissions: ok([], 0) });

  await listAdminSubmissions(client, { status: "pending_approval" });

  assert.ok(client.calls.some((call) => call.method === "eq"
    && call.column === "status" && call.value === "pending_approval"));
});

test("Admin dapat menggabungkan filter jenis, status, dan pagination", async () => {
  const client = createMockSupabase({ umkm_submissions: ok([baseSubmission], 21) });

  const result = await listAdminSubmissions(client, {
    type: "claim",
    status: "pending_approval",
    page: 2,
    pageSize: 10,
  });

  assert.deepEqual(result.pagination, { page: 2, pageSize: 10, total: 21, totalPages: 3 });
  assert.ok(client.calls.some((call) => call.method === "eq"
    && call.column === "submission_type" && call.value === "claim"));
  assert.ok(client.calls.some((call) => call.method === "eq"
    && call.column === "status" && call.value === "pending_approval"));
  assert.ok(client.calls.some((call) => call.method === "range" && call.from === 10 && call.to === 19));
});

test("Admin menerima daftar kosong ketika belum ada submission", async () => {
  const client = createMockSupabase({ umkm_submissions: ok([], 0) });

  const result = await listAdminSubmissions(client);

  assert.deepEqual(result, {
    items: [],
    pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
  });
});

test("menolak filter jenis yang tidak dikenal sebelum query database", async () => {
  const client = createMockSupabase();

  await assert.rejects(
    listAdminSubmissions(client, { type: "unknown" }),
    (error) => error instanceof SubmissionReadServiceError
      && error.code === "INVALID_SUBMISSION_TYPE"
      && error.status === 400
  );
  assert.equal(client.calls.length, 0);
});

test("menolak filter status yang tidak dikenal sebelum query database", async () => {
  const client = createMockSupabase();

  await assert.rejects(
    listAdminSubmissions(client, { status: "unknown" }),
    (error) => error instanceof SubmissionReadServiceError
      && error.code === "INVALID_SUBMISSION_STATUS"
      && error.status === 400
  );
  assert.equal(client.calls.length, 0);
});

test("menolak pagination tidak valid sebelum query database", async () => {
  const client = createMockSupabase();

  await assert.rejects(listAdminSubmissions(client, { page: 0 }), {
    code: "INVALID_PAGINATION",
    status: 400,
  });
  await assert.rejects(listAdminSubmissions(client, { pageSize: 51 }), {
    code: "INVALID_PAGINATION",
    status: 400,
  });
  assert.equal(client.calls.length, 0);
});

test("menolak applicantId dari hasil database yang tidak valid", async () => {
  const client = createMockSupabase({
    umkm_submissions: ok([{ ...baseSubmission, applicant_id: null }], 1),
  });

  await assert.rejects(
    listAdminSubmissions(client),
    (error) => error instanceof SubmissionReadServiceError
      && error.code === "INVALID_DATABASE_RESPONSE"
      && error.status === 500
  );
});

test("memetakan database error menjadi pesan aman tanpa detail internal", async () => {
  const client = createMockSupabase({
    umkm_submissions: failed({ code: "XX000", message: "secret database message" }),
  });

  await assert.rejects(
    listAdminSubmissions(client),
    (error) => error instanceof SubmissionReadServiceError
      && error.code === "SUBMISSION_FETCH_FAILED"
      && error.status === 500
      && !error.message.includes("secret database message")
  );
});
