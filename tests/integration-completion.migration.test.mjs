import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  NOTIFICATION_DELIVERY,
  NOTIFICATION_EVENT,
} from "../lib/server/notification/events.js";

const migration = await readFile(
  new URL(
    "../supabase/migrations/012_integration_completion.sql",
    import.meta.url
  ),
  "utf8"
);

test("adds resubmission to the existing notifications event constraint", () => {
  assert.match(
    migration,
    /DROP CONSTRAINT IF EXISTS notifications_event_check/i
  );
  assert.match(
    migration,
    /ADD CONSTRAINT notifications_event_check\s+CHECK\s*\(event IN\s*\([\s\S]*?'submission\.created'[\s\S]*?'submission\.resubmitted'[\s\S]*?'submission\.status_changed'[\s\S]*?'promotion\.status_changed'[\s\S]*?'catalog\.price_update_stale'[\s\S]*?\)\)/i
  );
});

test("exposes only restaurant verification IDs and booleans to public catalog roles", () => {
  assert.match(
    migration,
    /FUNCTION public\.get_restaurant_verification_statuses\s*\(\s*p_restaurant_ids UUID\[\]\s*\)[\s\S]*?RETURNS TABLE\s*\(\s*restaurant_id UUID,\s*is_verified BOOLEAN\s*\)/i
  );
  assert.match(
    migration,
    /SECURITY DEFINER[\s\S]*?public\.is_restaurant_verified\(restaurant\.id\)/i
  );
  assert.match(
    migration,
    /REVOKE ALL ON FUNCTION public\.get_restaurant_verification_statuses\(UUID\[\]\)\s+FROM PUBLIC/i
  );
  assert.match(
    migration,
    /GRANT EXECUTE ON FUNCTION public\.get_restaurant_verification_statuses\(UUID\[\]\)\s+TO anon, authenticated/i
  );
});

test("database trigger rejects promotion start times that are not in the future", () => {
  assert.match(
    migration,
    /NEW\.starts_at IS NULL OR NEW\.starts_at <= pg_catalog\.clock_timestamp\(\)/i
  );
  assert.match(
    migration,
    /BEFORE INSERT OR UPDATE OF starts_at\s+ON public\.promotion_submission_details/i
  );
  assert.match(migration, /USING ERRCODE = '22023'/i);
});

test("resubmission notification trigger only reacts to a real revision resubmit", () => {
  assert.match(
    migration,
    /AFTER UPDATE OF status, revision_number\s+ON public\.umkm_submissions/i
  );
  assert.match(
    migration,
    /OLD\.status IN \('revision_requested', 'rejected'\)[\s\S]*?NEW\.status = 'pending_approval'[\s\S]*?NEW\.revision_number = OLD\.revision_number \+ 1/i
  );
  assert.match(migration, /'submission\.resubmitted'/i);
  assert.match(migration, /'revisionNumber', NEW\.revision_number/i);
});

test("resubmission emits an idempotent in-app notification and an email outbox row", () => {
  assert.match(
    migration,
    /submission\.resubmitted:%s:%s:%s/i
  );
  assert.match(migration, /ON CONFLICT \(event_key\) WHERE event_key IS NOT NULL DO NOTHING/i);
  assert.match(migration, /'in_app',[\s\S]*?'delivered',[\s\S]*?'email',[\s\S]*?'pending'/i);
  assert.match(migration, /FROM public\.user_roles AS user_role[\s\S]*?user_role\.role = 'admin'/i);
});

test("email claim worker accepts both initial and resubmitted submission events", () => {
  assert.match(
    migration,
    /notification\.event NOT IN \('submission\.created', 'submission\.resubmitted'\)/i
  );
  assert.match(
    migration,
    /notification\.event IN \('submission\.created', 'submission\.resubmitted'\)/i
  );
  assert.match(migration, /FOR UPDATE OF delivery\s+SKIP LOCKED/i);
  assert.match(
    migration,
    /GRANT EXECUTE ON FUNCTION public\.claim_notification_email_deliveries\(INTEGER, INTEGER, INTEGER\)\s+TO service_role/i
  );
});

test("application event contract identifies resubmission as an Admin in-app and email event", () => {
  assert.equal(NOTIFICATION_EVENT.SUBMISSION_RESUBMITTED, "submission.resubmitted");
  assert.deepEqual(NOTIFICATION_DELIVERY[NOTIFICATION_EVENT.SUBMISSION_RESUBMITTED], {
    recipient: "admins",
    channels: ["in_app", "email"],
  });
});
