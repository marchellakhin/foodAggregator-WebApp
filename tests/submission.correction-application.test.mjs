import test from "node:test";
import assert from "node:assert/strict";
import {
  applyApprovedCorrection,
  CorrectionApplicationError,
} from "../lib/server/submission/correction-application.service.js";

const SUBMISSION_ID = "33333333-3333-4333-8333-333333333333";
const RESTAURANT_ID = "44444444-4444-4444-8444-444444444444";
const APPLIED_AT = "2026-12-14T10:00:00.000Z";

function createClient({ submission, items, marker = { correctionAppliedAt: APPLIED_AT }, markerError = null }) {
  const calls = [];
  const responses = {
    umkm_submissions: { data: submission, error: null },
    correction_submission_items: { data: items, error: null },
    restaurants: {
      data: {
        id: RESTAURANT_ID,
        slug: "warung-baru",
        name: "Warung Baru",
        description: null,
        address: "Semarang",
        image_url: null,
        is_active: true,
        created_at: APPLIED_AT,
        updated_at: APPLIED_AT,
      },
      error: null,
    },
  };

  return {
    calls,
    from(table) {
      const response = responses[table];
      const builder = {
        select(columns) {
          calls.push({ method: "select", table, columns });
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
        update(payload) {
          calls.push({ method: "update", table, payload });
          return builder;
        },
        maybeSingle() {
          calls.push({ method: "maybeSingle", table });
          return Promise.resolve(response);
        },
        then(resolve, reject) {
          return Promise.resolve(response).then(resolve, reject);
        },
      };
      return builder;
    },
    async rpc(name, args) {
      calls.push({ method: "rpc", name, args });
      return { data: marker, error: markerError };
    },
  };
}

const autoSubmission = {
  id: SUBMISSION_ID,
  restaurant_id: RESTAURANT_ID,
  submission_type: "correction",
  status: "approved",
  correction_resolution: "automatic",
  correction_applied_at: null,
};

test("automatic correction uses P2 restaurant update service then records applied marker", async () => {
  const client = createClient({
    submission: autoSubmission,
    items: [
      { field_key: "name", proposed_value: "Warung Baru", sort_order: 0 },
      { field_key: "address", proposed_value: "Semarang", sort_order: 1 },
    ],
  });

  const result = await applyApprovedCorrection({ supabaseClient: client, submissionId: SUBMISSION_ID });

  assert.equal(result.status, "applied");
  assert.equal(result.appliedAt, APPLIED_AT);
  const catalogUpdate = client.calls.find((call) => call.method === "update" && call.table === "restaurants");
  assert.deepEqual(catalogUpdate.payload, { name: "Warung Baru", address: "Semarang", updated_at: catalogUpdate.payload.updated_at });
  assert.ok(client.calls.some((call) => call.method === "rpc" && call.name === "mark_umkm_correction_submission_applied"));
});

test("already-applied correction returns without a second catalog write", async () => {
  const client = createClient({
    submission: { ...autoSubmission, correction_applied_at: APPLIED_AT },
    items: [],
  });
  const result = await applyApprovedCorrection({ supabaseClient: client, submissionId: SUBMISSION_ID });
  assert.equal(result.alreadyApplied, true);
  assert.equal(client.calls.some((call) => call.method === "update"), false);
  assert.equal(client.calls.some((call) => call.method === "rpc"), false);
});

test("automatic correction rejects unsupported field before touching catalog", async () => {
  const client = createClient({
    submission: autoSubmission,
    items: [{ field_key: "product_price", proposed_value: "30000", sort_order: 0 }],
  });
  await assert.rejects(
    applyApprovedCorrection({ supabaseClient: client, submissionId: SUBMISSION_ID }),
    (error) => error instanceof CorrectionApplicationError && error.code === "CORRECTION_FIELD_NOT_SUPPORTED"
  );
  assert.equal(client.calls.some((call) => call.method === "update"), false);
});

test("manual correction cannot be applied through the automatic endpoint", async () => {
  const client = createClient({
    submission: { ...autoSubmission, correction_resolution: "manual" },
    items: [],
  });
  await assert.rejects(
    applyApprovedCorrection({ supabaseClient: client, submissionId: SUBMISSION_ID }),
    { code: "CORRECTION_MANUAL_ONLY", status: 409 }
  );
});
