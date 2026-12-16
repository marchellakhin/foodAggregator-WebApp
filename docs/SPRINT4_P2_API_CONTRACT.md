# Bite N Byte Sprint 4 P2 Contract - Price and Availability Sync Foundation

> Status: **Sprint 4 P2 Stages 2-7 implemented** in the provider, sync runner,
> scheduling, dashboard, and override layers.
>
> The scheduler is an external-cron design: no in-process timer is started by
> Next.js. The demo provider only simulates data for existing offers; no scraping
> or external marketplace API is integrated. All example data is DEMO and is not
> real restaurant, price, or availability data.

Scope:

- Database foundation for price/availability sync jobs and freshness state.
- Admin manual override metadata that wins over automatic updates.
- Stale alert lifecycle with deterministic idempotency keys.
- A server-only service-role Supabase client for future P2 jobs.
- The `catalog.price_update_stale` event contract consumed by P3.

## 1. Migration ownership

Required migration (apply manually in the Supabase SQL Editor, after P3 migrations `001`-`018`):

1. `supabase/migrations/019_sprint4_p2_price_sync.sql`

Migrations 013-018 are reserved for P3. This P2 migration is numbered `019` in the integrated repository.

The migration is file-only in this change. It has **not** been applied to any
Supabase project from this repository.

## 2. Data model

### 2.1 `public.catalog_price_sync_jobs`

One row per scheduled or manual sync run.

Key columns:

- `job_key`: optional deterministic run key, unique when present.
- `job_type`: `scheduled` or `manual`.
- `provider_code`: provider/platform adapter code.
- `status`: `running`, `succeeded`, `partial`, or `failed`.
- `started_at`, `finished_at`.
- `items_total`, `items_succeeded`, `items_failed`.
- `error_summary`.
- `triggered_by`: Admin user ID for manual runs.

Constraints:

- A running job has no `finished_at`; a finished job always has one.
- `items_succeeded + items_failed <= items_total`.
- `job_key` is unique, which prevents duplicate scheduled runs for the same period.

### 2.2 `public.catalog_offer_sync_state`

Freshness and failure tracking per `(offer_id, platform_id)`.

Key columns:

- `last_attempt_at`, `last_success_at`.
- `last_price_updated_at`, `last_availability_updated_at`.
- `consecutive_failures`, `last_error`.

Constraints:

- Unique per `(offer_id, platform_id)`.
- `last_success_at` cannot be later than `last_attempt_at`.

A failed attempt updates `last_attempt_at`, increments `consecutive_failures`,
and records `last_error`. It must not clear the last successful price or
availability timestamp.

### 2.3 `public.catalog_stale_alerts`

Stale alert lifecycle per `(offer_id, platform_id)`.

Key columns:

- `event_key`: unique P2 idempotency key consumed by P3.
- `stale_basis`: `price`, `availability`, or `both`.
- `last_price_updated_at`, `last_availability_updated_at`.
- `hours_stale`: numeric age at alert creation.
- `severity`: `warning` or `critical`.
- `opened_at`, `closed_at`, `closed_reason`.

Constraints:

- `hours_stale > 24`.
- Unique `event_key`.
- At most one open alert per `(offer_id, platform_id)` (partial unique index
  where `closed_at IS NULL`).
- `closed_at` cannot be earlier than `opened_at`.

### 2.4 `public.catalog_offer_overrides`

Admin-owned values that take priority over automatic updates.

Key columns:

- `price_override_active`, `override_price`, `price_override_set_at`,
  `price_override_set_by`, `price_override_reason`.
- `availability_override_active`, `override_availability`,
  `availability_override_set_at`, `availability_override_set_by`,
  `availability_override_reason`.

Constraints:

- Unique per `(offer_id, platform_id)`.
- An active price override requires `override_price` and
  `price_override_set_at`.
- An active availability override requires `override_availability` and
  `availability_override_set_at`.
- `override_availability` is one of `available`, `unavailable`, `unknown`.

## 3. Business rules

### 3.1 Override precedence

- An active manual override wins for its own field only.
- Price and availability are independent: a price override does not block
  availability updates, and the reverse.
- An automatic update must not silently overwrite an active override.
- Releasing an override is an explicit Admin action. It is not a side effect of
  a sync job.
- `resolveEffectiveOffer()` returns the effective price/availability and marks
  whether each field is overridden.
- Effective price and availability fields include `dataStatus` (`demo`,
  `actual`, or `unknown`), `verificationStatus` (`simulated`, `unverified`, or
  `unknown`), `isDemo`, `sourceType`, and `recordedAt`. Demo and unverified data
  are never presented as verified market pricing.
- `guardAutomaticUpdate()` returns `{ allowed: false, reason:
  "manual_override_active" }` when the target field is overridden.

### 3.2 Stale detection

- The stale threshold is **more than 24 hours**. Exactly 24 hours is fresh.
- A missing timestamp is not stale. Staleness requires a known last update.
- A single stale field is enough to trigger an alert.
- `hours_stale` uses the oldest stale timestamp.
- `stale_basis = both` means both price and availability are stale.
- Proposed severity: `warning` for more than 24 hours and `critical` at 72
  hours or older. The 72-hour boundary still needs product/team confirmation.

### 3.3 DEMO data

- `source_type = 'demo'` never triggers a stale alert.
- DEMO data must never be described as real or current market pricing.

### 3.4 Failed sync behavior

- A failed attempt keeps the last valid price and availability.
- A failed attempt does not close an open stale alert.
- A successful update refreshes the relevant timestamp and closes alerts whose
  data is now fresh.

### 3.5 Alert idempotency

- The event key format is:
  `catalog.price_update_stale:<offerId>:<platformCode>:<staleAnchorISO>`
- The anchor is the oldest stale timestamp for the alert.
- While the same alert remains open, P2 reuses the open alert's `event_key`.
- P3 treats `event_key` as the immutable alert-episode identifier while an
  alert is open; escalation may update metadata and stale basis without
  changing that key.
- A new stale episode after a successful update produces a new anchor and key.

## 4. Event contract

P2 produces the following domain event. P3 owns notification storage and
delivery.

```json
{
  "event": "catalog.price_update_stale",
  "eventKey": "catalog.price_update_stale:66666666-6666-4666-8666-666666666601:gofood:2026-12-13T06:00:00.000Z",
  "offerId": "66666666-6666-4666-8666-666666666601",
  "platformCode": "gofood",
  "staleBasis": "price",
  "hoursStale": 30,
  "severity": "warning",
  "lastPriceUpdatedAt": "2026-12-13T06:00:00.000Z",
  "lastAvailabilityUpdatedAt": "2026-12-14T10:00:00.000Z",
  "occurredAt": "2026-12-14T12:00:00.000Z"
}
```

Field rules:

- `event`: always `catalog.price_update_stale`.
- `eventKey`: non-empty and deterministic; P3 must use it for deduplication.
- `offerId`: platform offer UUID.
- `platformCode`: platform code such as `gofood` or `grabfood`.
- `staleBasis`: `price`, `availability`, or `both`.
- `hoursStale`: numeric hours, rounded to two decimals.
- `severity`: `warning` or `critical`.
- `lastPriceUpdatedAt` / `lastAvailabilityUpdatedAt`: ISO 8601 UTC or `null`.
- `occurredAt`: ISO 8601 UTC.

P2 does not insert into `public.notifications` and does not send notifications.
P3 must map this event to the Admin recipient and the agreed channels
(`dashboard`, `in_app`), store it idempotently, and keep P2 catalog tables
read-only from its side.

## 5. Service-role client

`lib/supabase/service.js` is the single service-role client module and exports:

- `readServiceRoleConfig(env)`: validates `NEXT_PUBLIC_SUPABASE_URL` and
  `SUPABASE_SECRET_KEY`.
- `createServiceRoleClient()`: creates a Supabase client with
  `persistSession: false`, `autoRefreshToken: false`, and
  `detectSessionInUrl: false`.
- `createServiceClient()`: returns the cached service-role client used by
  existing internal workers.

Security rules:

- Use this module only in server-side code (jobs, schedulers, internal services).
- Never import it from a Client Component.
- Never expose `SUPABASE_SECRET_KEY` through `NEXT_PUBLIC_*`.
- Do not change `lib/supabase/server.js` or `lib/supabase/client.js` for
  service-role work.

## 6. Security and RLS

All four P2 tables enable RLS and revoke all privileges from `PUBLIC`, `anon`,
and `authenticated`. Only `service_role` receives table privileges.

Admin UI access must go through trusted backend endpoints, not direct browser
access to these tables.

## 7. Backend policy helpers

`lib/server/catalog/price-sync.service.js` provides pure helpers used by future
jobs:

- `isDemoSource(sourceType)`.
- `computeHoursSince(value, now)`.
- `evaluateOfferFreshness({ ... })`.
- `buildStaleAlertEventKey({ offerId, platformCode, anchorAt })`.
- `buildPriceUpdateStaleEvent({ ... })`.
- `resolveEffectiveOffer({ override, latestPrice, latestAvailability })`.
- `guardAutomaticUpdate({ override, field })`.
- `decideStaleAlertAction({ openAlert, evaluation })`.
- `buildScheduledJobKey({ providerCode, periodStart })`.
- `buildSyncSuccessState({ ... })`.
- `buildSyncFailureState({ ... })`.

These helpers do not perform database I/O.

## 8. Testing

- `tests/catalog.price-sync.test.mjs`: policy behavior, thresholds, override
  precedence, idempotency keys, and failure preservation.
- `tests/catalog.price-sync.migration.test.mjs`: migration structure, checks,
  RLS, triggers, and P2/P3 ownership boundaries.
- `tests/supabase.service-role.test.mjs`: environment validation, secret-key
  usage, session safety, and browser refusal.

Structural tests verify the migration file; they do not replace applying the
migration and testing against a real Supabase project.

## 9. Open decisions

| Item | Current state |
|---|---|
| Stale threshold | More than 24 hours, per Sprint 4 requirements. |
| Critical severity boundary | Proposed 72 hours; needs confirmation. |
| Provider | `demo` is the default simulation provider. `manual` and `null` intentionally produce no automatic updates. No external provider is integrated. |
| Scheduler | External cron calls the secret-protected internal endpoint every 3 hours. `CATALOG_SYNC_SECRET` must be configured before it can run. |
| Event delivery | P2 emits the domain event through an injectable sink and returns emitted events in the job result. P3 owns notification storage/delivery. |
| Alert close rule | Close after a successful manual or automatic refresh makes the non-demo data fresh. |
| Migration application | `019` is not applied in this change. Apply manually after review. |

## 10. Provider architecture

Files:

- `lib/server/catalog/providers/provider.js`: provider contract, normalization,
  supported provider codes, and provider error type.
- `lib/server/catalog/providers/demo.provider.js`: deterministic simulation
  provider aligned to 3-hour UTC buckets.
- `lib/server/catalog/providers/manual.provider.js`: `ManualProvider` and
  `NullProvider` that intentionally return no automatic updates.
- `lib/server/catalog/providers/index.js`: registry and
  `resolveCatalogProviderFromEnv()`.

Provider selection:

| `CATALOG_SYNC_PROVIDER` | Behavior |
|---|---|
| `demo` (default) | Simulates valid price/availability updates for existing offers only. |
| `manual` | Automatic runs perform no writes. Admin manual endpoints remain available. |
| `null` | Same as `manual`; used to explicitly disable automatic updates. |

The demo provider:

- Never creates products, offers, platforms, or variants.
- Produces deterministic values for the same offer, platform, and 3-hour UTC
  period.
- Writes only `source_type = 'demo'`.
- Produces non-negative prices and one of `available`, `unavailable`, or
  `unknown`.

## 11. Sync job runner

File: `lib/server/catalog/sync/sync.service.js`.

`runCatalogSync()`:

1. Creates a `catalog_price_sync_jobs` row with `running` status.
2. For scheduled runs, derives `scheduled:<provider>:<periodStartISO>` and
   returns the existing job instead of running twice for the same period.
3. Loads active `platform_offers` up to `CATALOG_SYNC_MAX_OFFERS`.
4. Resolves each offer's platform and latest price/availability, override, and
   sync state.
5. Fetches a provider snapshot and writes valid price/availability history
   rows, unless the matching manual override is active.
6. Updates `catalog_offer_sync_state` on success or failure.
7. Evaluates freshness and creates, reuses, or closes stale alerts.
8. Emits `catalog.price_update_stale` for new/reopened stale episodes.
9. Finishes the job as `succeeded`, `partial`, or `failed`.

Counters:

- `items_total`: active offers considered by the run.
- `items_succeeded`: offers processed successfully.
- `items_failed`: offers whose processing raised an error.
- `itemsSkipped`: derived as `total - succeeded - failed`; no extra migration
  column is added.

Failure rules:

- A provider failure does not delete or replace the last valid price or
  availability.
- The failure updates `last_attempt_at`, increments `consecutive_failures`, and
  stores `last_error`.
- The last successful price/availability timestamps are preserved.

Manual side effect:

- Successful Admin manual price/availability appends update sync state and close
  an open stale alert when the data is fresh again.
- The history insert always stays committed. If the side effect cannot update
  sync state or the stale alert, the append response includes
  `syncSideEffect = { applied: false, reason, error }` instead of silently
  reporting success.
- Clients must not retry the history append only because the side effect failed;
  retrying would duplicate append-only history rows.
- The side effect is best-effort for schema availability. If migration 019 is not
  applied, the manual append still succeeds and reports
  `syncSideEffect.reason = "schema_outdated"`.
- Admin manual `sourceType` input is limited to `manual` and `demo`. Other values
  such as `provider`, `gofood`, or `grabfood` are rejected with
  `400 INVALID_INPUT` so a manual caller cannot impersonate an internal provider.
  Automatic sync source types are always assigned by the internal provider.

## 12. Scheduler activation

There is no in-process `setInterval`/`setTimeout` scheduler. This avoids
duplicate timers across server instances and serverless restarts.

Endpoint:

- `GET|POST /api/internal/catalog-sync`
- Authentication: `x-catalog-sync-secret: <secret>` or
  `Authorization: Bearer <secret>`.
- Secret environment variable: `CATALOG_SYNC_SECRET`.
- If the secret is missing, the endpoint returns
  `503 CATALOG_SYNC_NOT_CONFIGURED`.
- Invalid secrets return `401 UNAUTHORIZED`.
- The endpoint cannot be triggered with an empty, missing, or incorrect secret.
- Dashboard `scheduler.configured` is only `true` when the secret exists and
  `CATALOG_SYNC_SCHEDULER_ENABLED` is explicitly enabled. A secret alone is
  reported as `secretConfigured = true` but `configured = false`.

Configure an external scheduler (cron, hosted cron, or deployment scheduler) to
call the endpoint every 3 hours. Duplicate calls in the same 3-hour UTC period
return the existing scheduled job and do not duplicate updates.

Suggested cron:

```text
0 */3 * * * curl -fsS -X POST https://your-app.example.com/api/internal/catalog-sync \
  -H "x-catalog-sync-secret: $CATALOG_SYNC_SECRET"
```

The scheduler is not considered active until the external cron and
`CATALOG_SYNC_SECRET` are configured in the deployment environment.

## 13. Admin endpoints

All Admin endpoints require an authenticated Admin. They use the service-role
client for P2 tables whose RLS blocks browser roles.

### 13.1 Manual refresh

`POST /api/admin/catalog/sync/refresh`

Optional body:

```json
{
  "providerCode": "demo",
  "maxOffers": 100
}
```

Response: the same job summary returned by `runCatalogSync()`.

Manual runs intentionally do not use the scheduled job key, so an Admin can
refresh repeatedly. The provider defaults to `CATALOG_SYNC_PROVIDER`.

### 13.2 Sync status

`GET /api/admin/catalog/sync/status`

Returns:

- Scheduler mode, interval, verified configured flag, secret/enabled flags,
  provider, period, next run, and last run/success timestamps.
- Latest job and recent jobs, including `isStuck` for a `running` job older than
  the stuck threshold.
- Open/critical alert counts.
- Tracked offers, active overrides, offers with consecutive failures, failed
  jobs, and stuck jobs.

The secret value is never returned. A run that only skips offers or produces
warnings is reported as `partial`, not `succeeded`.

### 13.3 Offer sync dashboard

`GET /api/admin/catalog/sync/offers`

Query parameters:

- `page`, `pageSize` (maximum 100).
- `platformId`.
- `status`: `fresh`, `stale`, `never_synced`, or `demo`.
- `search` / `q`: offer ID, product name, external product ID, or platform code.

Each item includes platform, product, latest effective price/availability,
freshness, sync state, override state, and open alert summary.

### 13.4 Manual overrides

`GET /api/admin/offers/{offerId}/override`

Returns the stored override and the effective price/availability.

`PUT /api/admin/offers/{offerId}/override`

Example:

```json
{
  "priceOverrideActive": true,
  "overridePrice": 28000,
  "priceOverrideReason": "Koreksi harga manual",
  "availabilityOverrideActive": true,
  "overrideAvailability": "available",
  "availabilityOverrideReason": "Hasil konfirmasi platform"
}
```

Active overrides require their value. Price and availability are independent.

`DELETE /api/admin/offers/{offerId}/override?field=price&reason=...`

- `field`: `price`, `availability`, or `all` (default).
- Releases the override explicitly. Automatic jobs never release overrides.

## 14. Availability visibility

File: `lib/server/catalog/availability.js`.

Rules:

- A product is hidden only when every active platform offer is explicitly
  `unavailable`.
- One `available` or `unknown` platform keeps the product visible.
- No active offer keeps the product visible with visibility `unknown`.
- Missing availability is treated as `unknown`, not as unavailable.

Public product list/detail responses now include:

- `isVisible`.
- `availability`: platform counts and per-platform statuses.

The catalog service exposes these fields without removing existing response
fields.

## 15. Environment variables

Required for jobs and internal scheduler:

```text
CATALOG_SYNC_SECRET=
```

Optional:

```text
CATALOG_SYNC_PROVIDER=demo
CATALOG_SYNC_MAX_OFFERS=500
CATALOG_SYNC_SCHEDULER_ENABLED=false
```

`CATALOG_SYNC_SCHEDULER_ENABLED` must be set to `true` only after the external
cron workflow is active. The dashboard requires both the secret and this flag
before reporting the scheduler as configured.

Existing Supabase variables remain required for service-role jobs:

```text
NEXT_PUBLIC_SUPABASE_URL=
SUPABASE_SECRET_KEY=
```

## 16. Integration notes

P1/Admin UI:

- Use the status and offers dashboard endpoints for monitoring.
- Use the manual refresh endpoint for a "Sync now" action.
- Use the override endpoints for explicit Admin price/availability controls.
- Display `demo` data as simulation, never as current market price.

P3:

- Consume `catalog.price_update_stale` events from the P2 job adapter/sink.
- Deduplicate with `eventKey`.
- Do not write P2 catalog tables.
- Keep alert data visible even if notification delivery fails.
- P2 closes its own `catalog_stale_alerts` row after a successful refresh. The
  current P2 contract does not add a separate resolve event; P3 may reconcile
  notification state from the alert status or define a later resolve event.

## 17. Verification

Expected commands:

```text
npm test
npm run lint
npx tsc --noEmit
npm run build
```

Tests cover provider determinism, job idempotency, failure preservation, stale
alert creation/closing, overrides, scheduler secrets, dashboard classification,
and availability visibility. Migration 019 must still be applied manually and
tested against a real Supabase project.
