import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/008_review_resubmission.sql", import.meta.url),
  "utf8"
);

const adminDetailRoute = await readFile(
  new URL("../app/api/admin/submissions/[id]/route.js", import.meta.url),
  "utf8"
);

test("migration adds explicit correction application state", () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS correction_resolution TEXT/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS correction_applied_at TIMESTAMPTZ/i);
  assert.match(migration, /correction_resolution IN \('automatic', 'manual'\)/i);
});

test("resubmission RPC replaces details atomically and restricts owner/status", () => {
  assert.match(
    migration,
    /CREATE OR REPLACE FUNCTION public\.resubmit_umkm_submission_with_details\s*\(\s*p_submission_id UUID,\s*p_details JSONB/i
  );
  assert.match(migration, /submission\.applicant_id = v_user_id/i);
  assert.match(migration, /status NOT IN \('revision_requested', 'rejected'\)/i);
  assert.match(migration, /DELETE FROM public\.correction_submission_items/i);
  assert.match(migration, /SET status = 'pending_approval'/i);
  assert.match(
    migration,
    /REVOKE ALL ON FUNCTION public\.resubmit_umkm_submission\(UUID\) FROM PUBLIC, anon, authenticated/i
  );
});

test("promotion cancellation requires a reason and only allows pre-approval statuses", () => {
  assert.match(migration, /length\(pg_catalog\.btrim\(p_cancel_reason\)\) > 1000/i);
  assert.match(migration, /status IN \('pending_approval', 'revision_requested', 'rejected'\)/i);
  assert.match(migration, /cancel_reason = pg_catalog\.btrim\(p_cancel_reason\)/i);
});

test("review RPC stores correction mode and requires Admin role", () => {
  assert.match(
    migration,
    /CREATE OR REPLACE FUNCTION public\.review_umkm_submission\s*\([\s\S]*p_correction_resolution TEXT DEFAULT NULL/i
  );
  assert.match(migration, /IF NOT public\.is_admin\(\) THEN/i);
  assert.match(migration, /Correction approval requires an application mode/i);
  assert.match(migration, /INSERT INTO public\.submission_reviews/i);
});

test("automatic correction marker is restricted to approved automatic corrections", () => {
  assert.match(
    migration,
    /CREATE OR REPLACE FUNCTION public\.mark_umkm_correction_submission_applied/i
  );
  assert.match(migration, /v_submission\.correction_resolution <> 'automatic'/i);
  assert.match(
    migration,
    /GRANT EXECUTE ON FUNCTION public\.mark_umkm_correction_submission_applied\(UUID\) TO authenticated/i
  );
});

test("Storage bucket enforces private access, 5 MiB and PDF/JPEG/PNG allow-list", () => {
  assert.match(migration, /SET public = FALSE/i);
  assert.match(migration, /file_size_limit = 5242880/i);
  assert.match(
    migration,
    /ARRAY\['application\/pdf', 'image\/jpeg', 'image\/png'\]/i
  );
});

test("Admin submission detail route uses Admin-only handler", () => {
  assert.match(adminDetailRoute, /handleGetAdminSubmissionDetail/);
  assert.doesNotMatch(adminDetailRoute, /handleGetSubmissionDetail\(/);
});

test("submission and attachment evidence are versioned and RLS exposes only the relevant version", () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS revision_number INTEGER NOT NULL DEFAULT 1/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS submission_version INTEGER NOT NULL DEFAULT 1/i);
  assert.match(migration, /revision_number = revision_number \+ 1/i);
  assert.match(migration, /submission_attachments\.submission_version = CASE/i);

  assert.match(
    migration,
    /DROP POLICY IF EXISTS "admins read UMKM attachments"/i
  );

  assert.match(
    migration,
    /CREATE POLICY "admins read UMKM attachments"[\s\S]*submission_version = submission\.revision_number/i
  );
});

test("attachment metadata INSERT policy enforces applicant ownership and expected version", () => {
  assert.match(
    migration,
    /DROP POLICY IF EXISTS "applicants add own attachment metadata"/i
  );

  assert.match(
    migration,
    /CREATE POLICY "applicants add own attachment metadata"[\s\S]*uploaded_by = \(SELECT auth\.uid\(\)\)[\s\S]*submission_attachments\.submission_version = CASE/i
  );
});
