
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/010_attachment_policy_cleanup.sql", import.meta.url),
  "utf8"
);

test("removes legacy attachment metadata policies", () => {
  assert.match(
    migration,
    /DROP POLICY IF EXISTS "P3 admins read attachment metadata"\s+ON public\.submission_attachments/i
  );

  assert.match(
    migration,
    /DROP POLICY IF EXISTS "P3 applicants read own attachment metadata"\s+ON public\.submission_attachments/i
  );

  assert.match(
    migration,
    /DROP POLICY IF EXISTS "P3 applicants add own attachment metadata"\s+ON public\.submission_attachments/i
  );
});

test("removes legacy Storage SELECT policies", () => {
  assert.match(
    migration,
    /DROP POLICY IF EXISTS "P3 admins read UMKM attachments"\s+ON storage\.objects/i
  );

  assert.match(
    migration,
    /DROP POLICY IF EXISTS "P3 applicants read own UMKM attachments"\s+ON storage\.objects/i
  );
});

test("recreates applicant upload policy with ownership restrictions", () => {
  assert.match(
    migration,
    /CREATE POLICY "applicants upload own UMKM attachments"[\s\S]*?ON storage\.objects\s+FOR\s+INSERT\s+TO\s+authenticated/i
  );

  assert.match(
    migration,
    /bucket_id = 'umkm-submission-attachments'/i
  );

  assert.match(
    migration,
    /\(storage\.foldername\(name\)\)\[1\] = \(SELECT auth\.uid\(\)\)::TEXT/i
  );

  assert.match(
    migration,
    /submission\.applicant_id = \(SELECT auth\.uid\(\)\)/i
  );

  assert.match(
    migration,
    /submission\.submission_type IN \('claim', 'correction'\)/i
  );

  assert.match(
    migration,
    /submission\.status IN \([\s\S]*?'pending_approval'[\s\S]*?'revision_requested'[\s\S]*?'rejected'/i
  );
});

test("preserves cleanup of unregistered attachment uploads", () => {
  assert.match(
    migration,
    /DROP POLICY IF EXISTS "P3 applicants delete unregistered UMKM attachment uploads"/i
  );

  assert.match(
    migration,
    /CREATE POLICY "applicants delete unregistered UMKM attachment uploads"[\s\S]*?ON storage\.objects\s+FOR\s+DELETE\s+TO\s+authenticated/i
  );

  assert.match(
    migration,
    /NOT EXISTS\s*\([\s\S]*?FROM public\.submission_attachments AS attachment/i
  );

  assert.match(
    migration,
    /attachment\.uploaded_by = \(SELECT auth\.uid\(\)\)/i
  );
});

test("replaces existing renamed upload and delete policies safely", () => {
  assert.match(
    migration,
    /DROP POLICY IF EXISTS "applicants upload own UMKM attachments"/i
  );

  assert.match(
    migration,
    /DROP POLICY IF EXISTS "applicants delete unregistered UMKM attachment uploads"/i
  );
});

test("wraps policy changes in a transaction", () => {
  assert.match(
    migration,
    /\bBEGIN;\s*[\s\S]*\bCOMMIT;/i
  );
});
