import test from "node:test";
import assert from "node:assert/strict";

import {
  NOTIFICATION_EVENT,
  NOTIFICATION_DELIVERY,
  CATALOG_PRICE_ALERT_SOURCE_EVENT,
  buildNotificationEvent,
} from "../lib/server/notification/events.js";

test("promotion lifecycle notifications are delivered in-app to applicants", () => {
  assert.equal(NOTIFICATION_DELIVERY[NOTIFICATION_EVENT.PROMOTION_STATUS_CHANGED].recipient, "applicant");
  assert.deepEqual(NOTIFICATION_DELIVERY[NOTIFICATION_EVENT.PROMOTION_STATUS_CHANGED].channels, ["in_app"]);
});

test("stale-price notification uses the supported in-app channel, not dashboard delivery", () => {
  assert.equal(NOTIFICATION_DELIVERY[NOTIFICATION_EVENT.PRICE_UPDATE_STALE].recipient, "admins");
  assert.deepEqual(NOTIFICATION_DELIVERY[NOTIFICATION_EVENT.PRICE_UPDATE_STALE].channels, ["in_app"]);
  assert.equal(NOTIFICATION_DELIVERY[NOTIFICATION_EVENT.PRICE_UPDATE_STALE].channels.includes("dashboard"), false);
});

test("P2 source contract exposes stale and recovered event names", () => {
  assert.equal(CATALOG_PRICE_ALERT_SOURCE_EVENT.STALE, "catalog.price_update_stale");
  assert.equal(CATALOG_PRICE_ALERT_SOURCE_EVENT.RECOVERED, "catalog.price_update_recovered");
});

test("recovered source event is not accepted as a persisted notification event", () => {
  assert.throws(() => buildNotificationEvent({ event: CATALOG_PRICE_ALERT_SOURCE_EVENT.RECOVERED }));
});
