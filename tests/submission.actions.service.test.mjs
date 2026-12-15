import test from "node:test";
import assert from "node:assert/strict";
import {
  cancelPromotionSubmission,
  resubmitSubmission,
} from "../lib/server/submission/applicant-action.service.js";
import {
  reviewSubmission,
  requiresCorrectionResolution,
} from "../lib/server/submission/review.service.js";
import {
  buildRestaurantPatch,
} from "../lib/server/submission/correction-application.service.js";

const SUBMISSION_ID = "33333333-3333-4333-8333-333333333333";

function makeRpcClient({ data, error } = {}) {
  const calls = [];
  return {
    calls,
    async rpc(name, args) {
      calls.push({ name, args });
      return { data, error: error ?? null };
    },
  };
}

test("resubmit sends the latest claim details through the atomic RPC", async () => {
  const client = makeRpcClient({
    data: { id: SUBMISSION_ID, type: "claim", status: "pending_approval", resubmittedAt: "2026-12-14T00:00:00.000Z" },
  });
  const details = {
    applicantFullName: "Nama Pemohon",
    applicantPhone: "081234567890",
    businessRelationship: "Pemilik",
    additionalInformation: "Dokumen diperbarui",
  };
  const result = await resubmitSubmission({ supabaseClient: client, submissionId: SUBMISSION_ID, details });
  assert.equal(result.status, "pending_approval");
  assert.equal(client.calls[0].name, "resubmit_umkm_submission_with_details");
  assert.deepEqual(client.calls[0].args.p_details, details);
});

test("resubmit rejects malformed details before calling RPC", async () => {
  const client = makeRpcClient();
  await assert.rejects(
    resubmitSubmission({ supabaseClient: client, submissionId: SUBMISSION_ID, details: [] }),
    { code: "VALIDATION_ERROR", status: 400 }
  );
  assert.equal(client.calls.length, 0);
});

test("cancel requires a reason and calls the guarded promotion cancellation RPC", async () => {
  const client = makeRpcClient({ data: { id: SUBMISSION_ID, status: "cancelled", cancelReason: "Tidak jadi" } });
  const result = await cancelPromotionSubmission({
    supabaseClient: client,
    submissionId: SUBMISSION_ID,
    reason: "Tidak jadi",
  });
  assert.equal(result.status, "cancelled");
  assert.equal(client.calls[0].name, "cancel_umkm_promotion_submission");
  assert.equal(client.calls[0].args.p_cancel_reason, "Tidak jadi");
});

test("review calls the Admin RPC with applicant-visible note and correction mode", async () => {
  const client = makeRpcClient({
    data: {
      submissionId: SUBMISSION_ID,
      status: "approved",
      reviewId: "44444444-4444-4444-8444-444444444444",
      reviewedAt: "2026-12-14T00:00:00.000Z",
      correctionResolution: "automatic",
    },
  });
  const result = await reviewSubmission({
    supabaseClient: client,
    submissionId: SUBMISSION_ID,
    action: "approve",
    correctionResolution: "automatic",
  });
  assert.equal(result.status, "approved");
  assert.equal(client.calls[0].name, "review_umkm_submission");
  assert.equal(client.calls[0].args.p_visible_to_applicant, true);
  assert.equal(client.calls[0].args.p_correction_resolution, "automatic");
});

test("review rejects reject/request_revision without a note", async () => {
  const client = makeRpcClient();
  await assert.rejects(
    reviewSubmission({
      supabaseClient: client,
      submissionId: SUBMISSION_ID,
      action: "request_revision",
    }),
    { code: "REVIEW_NOTE_REQUIRED", status: 400 }
  );
  assert.equal(client.calls.length, 0);
});

test("correction resolution is mandatory only when approving corrections", () => {
  assert.equal(requiresCorrectionResolution({ submissionType: "correction", action: "approve" }), true);
  assert.equal(requiresCorrectionResolution({ submissionType: "claim", action: "approve" }), false);
  assert.equal(requiresCorrectionResolution({ submissionType: "correction", action: "reject" }), false);
});

test("buildRestaurantPatch only maps supported restaurant fields", () => {
  assert.deepEqual(buildRestaurantPatch([
    { field_key: "name", proposed_value: "Warung Baru" },
    { field_key: "address", proposed_value: "Semarang" },
    { field_key: "image_url", proposed_value: "https://example.test/image.png" },
  ]), {
    name: "Warung Baru",
    address: "Semarang",
    imageUrl: "https://example.test/image.png",
  });
});

test("buildRestaurantPatch rejects unsupported and duplicate correction fields", () => {
  assert.throws(
    () => buildRestaurantPatch([{ field_key: "price", proposed_value: "10000" }]),
    { code: "CORRECTION_FIELD_NOT_SUPPORTED", status: 422 }
  );
  assert.throws(
    () => buildRestaurantPatch([
      { field_key: "image_url", proposed_value: "https://example.test/a.png" },
      { field_key: "imageUrl", proposed_value: "https://example.test/b.png" },
    ]),
    { code: "DUPLICATE_CORRECTION_FIELD", status: 422 }
  );
});


test("buildRestaurantPatch validates values with P2 catalog field rules before Admin approval", () => {
  assert.throws(
    () => buildRestaurantPatch([{ field_key: "name", proposed_value: "   " }]),
    { code: "CORRECTION_FIELD_INVALID", status: 422 }
  );
  assert.throws(
    () => buildRestaurantPatch([{ field_key: "image_url", proposed_value: "javascript:alert(1)" }]),
    { code: "CORRECTION_FIELD_INVALID", status: 422 }
  );
  assert.deepEqual(
    buildRestaurantPatch([{ field_key: "description", proposed_value: "   " }]),
    { description: null }
  );
});
