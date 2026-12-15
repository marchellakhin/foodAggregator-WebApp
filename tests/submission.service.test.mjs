import test from "node:test";
import assert from "node:assert/strict";
import {
  createClaimSubmission,
  createCorrectionSubmission,
  createPromotionSubmission,
  SubmissionServiceError,
} from "../lib/server/submission/submission.service.js";

const restaurantId = "11111111-1111-4111-8111-111111111111";
const packageId = "22222222-2222-4222-8222-222222222222";

function createMockSupabase({ data, error } = {}) {
  const calls = [];
  return {
    calls,
    async rpc(name, parameters) {
      calls.push({ name, parameters });
      return {
        data: data ?? {
          id: "33333333-3333-4333-8333-333333333333",
          type: "claim",
          status: "pending_approval",
        },
        error: error ?? null,
      };
    },
  };
}

test("claim submission maps request fields to the claim RPC", async () => {
  const supabase = createMockSupabase();
  const result = await createClaimSubmission(supabase, {
    restaurantId,
    applicantFullName: "Nama Pemohon",
    applicantPhone: "081234567890",
    businessRelationship: "Pemilik",
  });

  assert.equal(result.status, "pending_approval");
  assert.equal(supabase.calls.length, 1);
  assert.equal(supabase.calls[0].name, "create_umkm_claim_submission");
  assert.equal(supabase.calls[0].parameters.p_restaurant_id, restaurantId);
  assert.equal(supabase.calls[0].parameters.p_applicant_full_name, "Nama Pemohon");
});

test("correction submission requires at least one valid item", async () => {
  const supabase = createMockSupabase();

  await assert.rejects(
    createCorrectionSubmission(supabase, { restaurantId, items: [] }),
    (error) => error instanceof SubmissionServiceError && error.code === "VALIDATION_ERROR"
  );
  assert.equal(supabase.calls.length, 0);
});

test("correction submission sends all correction items to one atomic RPC", async () => {
  const supabase = createMockSupabase({
    data: { id: "33333333-3333-4333-8333-333333333333", type: "correction", status: "pending_approval" },
  });

  await createCorrectionSubmission(supabase, {
    restaurantId,
    items: [{
      fieldKey: "address",
      fieldLabel: "Alamat",
      currentValue: "Alamat lama",
      proposedValue: "Alamat baru",
      reason: "Informasi sudah berubah",
    }],
  });

  assert.equal(supabase.calls[0].name, "create_umkm_correction_submission");
  assert.equal(supabase.calls[0].parameters.p_items.length, 1);
  assert.equal(supabase.calls[0].parameters.p_items[0].sortOrder, 0);
});

test("promotion submission normalizes future startsAt to ISO and does not accept client price", async () => {
  const supabase = createMockSupabase({
    data: { id: "33333333-3333-4333-8333-333333333333", type: "promotion", status: "pending_approval" },
  });
  const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  await createPromotionSubmission(supabase, {
    restaurantId,
    packageId,
    promotionTitle: "Promo Akhir Tahun",
    startsAt,
    price: 1,
  });

  assert.equal(supabase.calls[0].name, "create_umkm_promotion_submission");
  assert.equal(supabase.calls[0].parameters.p_starts_at, new Date(startsAt).toISOString());
  assert.equal("p_price" in supabase.calls[0].parameters, false);
});

test("database permission failures are mapped to a safe 403 response error", async () => {
  const supabase = createMockSupabase({ error: { code: "42501", message: "internal database detail" } });

  await assert.rejects(
    createClaimSubmission(supabase, {
      restaurantId,
      applicantFullName: "Nama Pemohon",
      applicantPhone: "081234567890",
      businessRelationship: "Pemilik",
    }),
    (error) => error instanceof SubmissionServiceError
      && error.status === 403
      && error.message !== "internal database detail"
  );
});

test("promotion submission rejects a start date in the past", async () => {
  const supabase = createMockSupabase();

  await assert.rejects(
    createPromotionSubmission(supabase, {
      restaurantId,
      packageId,
      promotionTitle: "Promo Lama",
      startsAt: "2020-01-01T00:00:00.000Z",
    }),
    (error) => error instanceof SubmissionServiceError
      && error.code === "VALIDATION_ERROR"
      && error.message.includes("masa depan")
  );

  assert.equal(supabase.calls.length, 0);
});

test("promotion submission rejects an invalid start date", async () => {
  const supabase = createMockSupabase();

  await assert.rejects(
    createPromotionSubmission(supabase, {
      restaurantId,
      packageId,
      promotionTitle: "Promo Invalid",
      startsAt: "not-a-date",
    }),
    (error) => error instanceof SubmissionServiceError
      && error.code === "VALIDATION_ERROR"
  );

  assert.equal(supabase.calls.length, 0);
});
