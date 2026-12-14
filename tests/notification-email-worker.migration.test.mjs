
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL(
    "../supabase/migrations/011_notification_email_worker.sql",
    import.meta.url
  ),
  "utf8"
);

test("adds the required email delivery worker columns", () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS lease_token UUID/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS lease_until TIMESTAMPTZ/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS provider_message_id TEXT/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ/i);
});

test("enforces a consistent lease token and expiration pair", () => {
  assert.match(
    migration,
    /notification_deliveries_lease_pair_check/i
  );

  assert.match(
    migration,
    /\(lease_token IS NULL\)\s*=\s*\(lease_until IS NULL\)/i
  );
});

test("creates an index for pending email delivery scheduling", () => {
  assert.match(
    migration,
    /CREATE INDEX IF NOT EXISTS idx_notification_deliveries_email_due/i
  );

  assert.match(
    migration,
    /WHERE channel = 'email'\s+AND status = 'pending'/i
  );
});

test("claim RPC validates its configuration", () => {
  assert.match(
    migration,
    /FUNCTION public\.claim_notification_email_deliveries\s*\(\s*p_batch_size INTEGER,\s*p_lease_seconds INTEGER,\s*p_max_attempts INTEGER\s*\)/i
  );

  assert.match(
    migration,
    /p_batch_size < 1[\s\S]*?p_batch_size > 50/i
  );

  assert.match(
    migration,
    /p_lease_seconds < 30[\s\S]*?p_lease_seconds > 3600/i
  );

  assert.match(
    migration,
    /p_max_attempts < 1[\s\S]*?p_max_attempts > 20/i
  );
});

test("claim RPC only selects supported submission-created events", () => {
  assert.match(
    migration,
    /notification\.event IS DISTINCT FROM 'submission\.created'/i
  );

  assert.match(
    migration,
    /notification\.event = 'submission\.created'/i
  );
});

test("claim RPC uses row locking to prevent duplicate concurrent claims", () => {
  assert.match(
    migration,
    /FOR UPDATE OF delivery\s+SKIP LOCKED/i
  );

  assert.match(
    migration,
    /lease_token = pg_catalog\.gen_random_uuid\(\)/i
  );

  assert.match(
    migration,
    /attempt_count = delivery\.attempt_count \+ 1/i
  );

  assert.match(
    migration,
    /lease_until = pg_catalog\.now\(\)[\s\S]*?p_lease_seconds/i
  );
});

test("claim RPC returns all fields expected by the email delivery service", () => {
  const requiredFields = [
    "delivery_id UUID",
    "notification_id UUID",
    "recipient_id UUID",
    "recipient_email TEXT",
    "title TEXT",
    "body TEXT",
    "event TEXT",
    "lease_token UUID",
  ];

  for (const field of requiredFields) {
    assert.ok(
      migration.includes(field),
      `Missing claim result field: ${field}`
    );
  }

  assert.match(
    migration,
    /INNER JOIN auth\.users AS recipient/i
  );
});

test("complete RPC checks the lease token and persists provider information", () => {
  assert.match(
    migration,
    /FUNCTION public\.complete_notification_email_delivery\s*\(\s*p_delivery_id UUID,\s*p_lease_token UUID,\s*p_provider_message_id TEXT\s*\)/i
  );

  assert.match(
    migration,
    /status = 'delivered'[\s\S]*?delivered_at = pg_catalog\.now\(\)/i
  );

  assert.match(
    migration,
    /provider_message_id = pg_catalog\.btrim\(p_provider_message_id\)/i
  );

  assert.match(
    migration,
    /delivery\.lease_token = p_lease_token/i
  );

  assert.match(
    migration,
    /RETURN v_updated_rows = 1/i
  );
});

test("fail RPC distinguishes retryable and permanent failures", () => {
  assert.match(
    migration,
    /FUNCTION public\.fail_notification_email_delivery\s*\(\s*p_delivery_id UUID,\s*p_lease_token UUID,\s*p_error TEXT,\s*p_retryable BOOLEAN,\s*p_max_attempts INTEGER\s*\)/i
  );

  assert.match(
    migration,
    /WHEN p_retryable[\s\S]*?THEN 'pending'[\s\S]*?ELSE 'failed'/i
  );

  assert.match(
    migration,
    /next_attempt_at = CASE[\s\S]*?pg_catalog\.make_interval/i
  );

  assert.match(
    migration,
    /RETURN 'lease_lost'/i
  );
});

test("fail RPC protects updates with the active delivery lease token", () => {
  assert.match(
    migration,
    /delivery\.status = 'pending'\s+AND delivery\.lease_token = p_lease_token/i
  );

  assert.match(
    migration,
    /lease_token = NULL,\s*lease_until = NULL/i
  );
});


test("worker RPC execution is restricted to service_role", () => {
  const rpcNames = [
    "claim_notification_email_deliveries",
    "complete_notification_email_delivery",
    "fail_notification_email_delivery",
  ];

  for (const rpcName of rpcNames) {
    const escapedName = rpcName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const revokePattern = new RegExp(
      `REVOKE ALL ON FUNCTION[\\s\\S]*?public\\.${escapedName}[\\s\\S]*?FROM PUBLIC, anon, authenticated`,
      "i"
    );

    const grantPattern = new RegExp(
      `GRANT EXECUTE ON FUNCTION[\\s\\S]*?public\\.${escapedName}[\\s\\S]*?TO service_role`,
      "i"
    );

    assert.match(
      migration,
      revokePattern,
      `${rpcName} must revoke public API execution`
    );

    assert.match(
      migration,
      grantPattern,
      `${rpcName} must grant execution to service_role`
    );
  }
});

test("complete and fail RPC require an unexpired lease", () => {
  const leaseChecks = migration.match(
    /delivery\.lease_token = p_lease_token\s+AND delivery\.lease_until > pg_catalog\.now\(\)/gi
  );

  assert.equal(
    leaseChecks?.length,
    2,
    "Both complete and fail RPC must reject expired leases"
  );
});