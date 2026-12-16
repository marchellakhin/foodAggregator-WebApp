import test from "node:test";
import assert from "node:assert/strict";

import {
  NOTIFICATION_EVENT,
  NOTIFICATION_DELIVERY,
  CATALOG_PRICE_ALERT_SOURCE_EVENT,
  buildNotificationEvent,
} from "../lib/server/notification/events.js";

test("promotion lifecycle notifications are delivered in-app to applicants", () => {
  assert.equal(
    NOTIFICATION_DELIVERY[NOTIFICATION_EVENT.PROMOTION_STATUS_CHANGED].recipient,
    "applicant"
  );
  assert.deepEqual(
    NOTIFICATION_DELIVERY[NOTIFICATION_EVENT.PROMOTION_STATUS_CHANGED].channels,
    ["in_app"]
  );
});

test("stale-price notification uses the supported in-app channel, not dashboard delivery", () => {
  assert.equal(
    NOTIFICATION_DELIVERY[NOTIFICATION_EVENT.PRICE_UPDATE_STALE].recipient,
    "admins"
  );
  assert.deepEqual(
    NOTIFICATION_DELIVERY[NOTIFICATION_EVENT.PRICE_UPDATE_STALE].channels,
    ["in_app"]
  );
  assert.equal(
    NOTIFICATION_DELIVERY[NOTIFICATION_EVENT.PRICE_UPDATE_STALE].channels.includes("dashboard"),
    false
  );
});

test("P2 source contract exposes only the stale event", () => {
  assert.equal(
    CATALOG_PRICE_ALERT_SOURCE_EVENT.STALE,
    "catalog.price_update_stale"
  );
  assert.equal(
    Object.hasOwn(CATALOG_PRICE_ALERT_SOURCE_EVENT, "RECOVERED"),
    false
  );
});

test("P2 recovery state is not a notification event and is read from closed_at", () => {
  assert.throws(() =>
    buildNotificationEvent({ event: "catalog.price_update_recovered" })
  );
});
