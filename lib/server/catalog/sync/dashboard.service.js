import { CatalogServiceError, CATALOG_ERROR } from "../errors.js";
import { pickLatestRecord } from "../mappers.js";
import {
  evaluateOfferFreshness,
  resolveEffectiveOffer,
} from "../price-sync.service.js";
import { mapOfferOverride } from "../override.service.js";
import {
  CATALOG_SYNC_STUCK_JOB_MS,
  isSchemaOutdatedError,
  mapSyncJobRow,
} from "./sync.service.js";
import { getSyncPeriod } from "../providers/demo.provider.js";
import {
  CATALOG_SYNC_INTERVAL_HOURS,
  readCatalogSyncConfig,
} from "./scheduler.js";

const SYNC_OFFER_STATUS = Object.freeze({
  FRESH: "fresh",
  STALE: "stale",
  NEVER_SYNCED: "never_synced",
  DEMO: "demo",
});

const SYNC_OFFER_STATUSES = Object.freeze([
  SYNC_OFFER_STATUS.FRESH,
  SYNC_OFFER_STATUS.STALE,
  SYNC_OFFER_STATUS.NEVER_SYNCED,
  SYNC_OFFER_STATUS.DEMO,
]);

const SYNC_OFFER_MAX_SCAN = 2000;

function assertClient(supabaseClient) {
  if (!supabaseClient || typeof supabaseClient.from !== "function") {
    throw new CatalogServiceError("Supabase client tidak tersedia", {
      code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
      status: 500,
    });
  }
}

function assertQuery(error, message) {
  if (!error) {
    return;
  }

  if (isSchemaOutdatedError(error)) {
    throw new CatalogServiceError(
      "Skema price sync belum tersedia. Terapkan migration 013 terlebih dahulu.",
      {
        code: CATALOG_ERROR.CATALOG_SCHEMA_OUTDATED,
        status: 503,
        details: { migration: "013_sprint4_p2_price_sync.sql" },
      }
    );
  }

  throw new CatalogServiceError(message, {
    code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
    status: 500,
    cause: error,
  });
}

function offerKey(offerId, platformId) {
  return `${offerId}|${platformId}`;
}

async function loadLatestPrice(supabaseClient, offerId) {
  const { data, error } = await supabaseClient
    .from("platform_offer_prices")
    .select("id,offer_id,price,currency,source_type,source_reference,recorded_at")
    .eq("offer_id", offerId)
    .order("recorded_at", { ascending: false })
    .limit(20);

  assertQuery(error, "Gagal membaca harga terakhir");

  return pickLatestRecord(data ?? []);
}

async function loadLatestAvailability(supabaseClient, offerId) {
  const { data, error } = await supabaseClient
    .from("platform_offer_availability")
    .select("id,offer_id,status,source_type,recorded_at")
    .eq("offer_id", offerId)
    .order("recorded_at", { ascending: false })
    .limit(20);

  assertQuery(error, "Gagal membaca ketersediaan terakhir");

  return pickLatestRecord(data ?? []);
}

function mapState(row) {
  if (!row) {
    return null;
  }

  return {
    lastAttemptAt: row.last_attempt_at ?? null,
    lastSuccessAt: row.last_success_at ?? null,
    lastPriceUpdatedAt: row.last_price_updated_at ?? null,
    lastAvailabilityUpdatedAt: row.last_availability_updated_at ?? null,
    consecutiveFailures: Number(row.consecutive_failures ?? 0),
    lastError: row.last_error ?? null,
  };
}

function classifyOffer({
  openAlert,
  evaluation,
  latestPrice,
  latestAvailability,
}) {
  if (openAlert || evaluation.isStale) {
    return SYNC_OFFER_STATUS.STALE;
  }

  if (!latestPrice?.recorded_at && !latestAvailability?.recorded_at) {
    return SYNC_OFFER_STATUS.NEVER_SYNCED;
  }

  if (evaluation.reason === "demo_source") {
    return SYNC_OFFER_STATUS.DEMO;
  }

  return SYNC_OFFER_STATUS.FRESH;
}

function normalizeQueryText(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export async function listSyncOffers({
  supabaseClient,
  page = 1,
  pageSize = 20,
  platformId = null,
  status = null,
  search = null,
  now = new Date(),
  maxScan = SYNC_OFFER_MAX_SCAN,
} = {}) {
  assertClient(supabaseClient);

  if (status !== null && !SYNC_OFFER_STATUSES.includes(status)) {
    throw new CatalogServiceError(
      `status harus salah satu dari: ${SYNC_OFFER_STATUSES.join(", ")}`,
      { code: CATALOG_ERROR.INVALID_INPUT, status: 400 }
    );
  }

  const [offerResult, platformResult, stateResult, overrideResult, alertResult] =
    await Promise.all([
      supabaseClient
        .from("platform_offers")
        .select(
          "id,product_id,platform_id,external_product_id,product_url,is_active",
          { count: "exact" }
        )
        .eq("is_active", true)
        .order("id", { ascending: true })
        .limit(Math.min(Math.max(maxScan, 1), SYNC_OFFER_MAX_SCAN)),
      supabaseClient.from("platforms").select("id,code,name"),
      supabaseClient.from("catalog_offer_sync_state").select("*"),
      supabaseClient.from("catalog_offer_overrides").select("*"),
      supabaseClient.from("catalog_stale_alerts").select("*"),
    ]);

  assertQuery(offerResult.error, "Gagal membaca penawaran untuk dashboard");
  assertQuery(platformResult.error, "Gagal membaca platform");
  assertQuery(stateResult.error, "Gagal membaca status sync");
  assertQuery(overrideResult.error, "Gagal membaca override manual");
  assertQuery(alertResult.error, "Gagal membaca alert stale");

  const offers = offerResult.data ?? [];
  const platformsById = new Map(
    (platformResult.data ?? []).map((row) => [String(row.id), row])
  );
  const statesByKey = new Map(
    (stateResult.data ?? []).map((row) => [
      offerKey(row.offer_id, row.platform_id),
      row,
    ])
  );
  const overridesByKey = new Map(
    (overrideResult.data ?? []).map((row) => [
      offerKey(row.offer_id, row.platform_id),
      row,
    ])
  );
  const openAlertsByKey = new Map();

  for (const alert of alertResult.data ?? []) {
    if (!alert.closed_at) {
      openAlertsByKey.set(offerKey(alert.offer_id, alert.platform_id), alert);
    }
  }

  const productIds = [
    ...new Set(offers.map((offer) => offer.product_id).filter(Boolean)),
  ];
  const productsById = new Map();

  if (productIds.length > 0) {
    const { data, error } = await supabaseClient
      .from("products")
      .select("id,name,restaurant_id")
      .in("id", productIds);

    assertQuery(error, "Gagal membaca produk untuk dashboard");

    for (const row of data ?? []) {
      productsById.set(row.id, row);
    }
  }

  const scanned = await Promise.all(
    offers.map(async (offer) => {
      const platform = platformsById.get(String(offer.platform_id)) ?? null;
      const key = offerKey(offer.id, offer.platform_id);
      const [latestPrice, latestAvailability] = await Promise.all([
        loadLatestPrice(supabaseClient, offer.id),
        loadLatestAvailability(supabaseClient, offer.id),
      ]);
      const state = statesByKey.get(key) ?? null;
      const override = overridesByKey.get(key) ?? null;
      const openAlert = openAlertsByKey.get(key) ?? null;
      const effective = resolveEffectiveOffer({
        override,
        latestPrice,
        latestAvailability,
      });
      const evaluation = evaluateOfferFreshness({
        lastPriceUpdatedAt:
          state?.last_price_updated_at ?? latestPrice?.recorded_at ?? null,
        lastAvailabilityUpdatedAt:
          state?.last_availability_updated_at ??
          latestAvailability?.recorded_at ??
          null,
        priceSourceType: latestPrice?.source_type ?? null,
        availabilitySourceType: latestAvailability?.source_type ?? null,
        now,
      });
      const product = productsById.get(offer.product_id) ?? null;

      return {
        offerId: offer.id,
        productId: offer.product_id,
        productName: product?.name ?? null,
        restaurantId: product?.restaurant_id ?? null,
        platform: platform
          ? {
              id: platform.id,
              code: platform.code,
              name: platform.name,
            }
          : null,
        externalProductId: offer.external_product_id ?? null,
        productUrl: offer.product_url ?? null,
        status: classifyOffer({
          openAlert,
          evaluation,
          latestPrice,
          latestAvailability,
        }),
        freshness: evaluation,
        syncState: mapState(state),
        override: mapOfferOverride(override),
        effective,
        openAlert: openAlert
          ? {
              id: openAlert.id,
              eventKey: openAlert.event_key,
              staleBasis: openAlert.stale_basis,
              hoursStale: Number(openAlert.hours_stale),
              severity: openAlert.severity,
              openedAt: openAlert.opened_at,
            }
          : null,
      };
    })
  );

  const term = normalizeQueryText(search);
  const filtered = scanned.filter((item) => {
    if (platformId !== null && String(item.platform?.id) !== String(platformId)) {
      return false;
    }

    if (status !== null && item.status !== status) {
      return false;
    }

    if (term.length > 0) {
      const haystack = [
        item.offerId,
        item.productName,
        item.externalProductId,
        item.platform?.code,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      if (!haystack.includes(term)) {
        return false;
      }
    }

    return true;
  });

  const total = filtered.length;
  const start = (page - 1) * pageSize;

  return {
    items: filtered.slice(start, start + pageSize),
    pagination: {
      page,
      pageSize,
      total,
    },
    summary: {
      total,
      fresh: filtered.filter((item) => item.status === SYNC_OFFER_STATUS.FRESH)
        .length,
      stale: filtered.filter((item) => item.status === SYNC_OFFER_STATUS.STALE)
        .length,
      neverSynced: filtered.filter(
        (item) => item.status === SYNC_OFFER_STATUS.NEVER_SYNCED
      ).length,
      demo: filtered.filter((item) => item.status === SYNC_OFFER_STATUS.DEMO)
        .length,
    },
  };
}

export async function getSyncStatus({
  supabaseClient,
  now = new Date(),
  env = process.env,
} = {}) {
  assertClient(supabaseClient);

  const [jobsResult, alertResult, overrideResult, stateResult] =
    await Promise.all([
      supabaseClient
        .from("catalog_price_sync_jobs")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(10),
      supabaseClient.from("catalog_stale_alerts").select("*"),
      supabaseClient.from("catalog_offer_overrides").select("*"),
      supabaseClient.from("catalog_offer_sync_state").select("*"),
    ]);

  assertQuery(jobsResult.error, "Gagal membaca riwayat job sync");
  assertQuery(alertResult.error, "Gagal membaca alert stale");
  assertQuery(overrideResult.error, "Gagal membaca override manual");
  assertQuery(stateResult.error, "Gagal membaca status sync");

  const jobs = jobsResult.data ?? [];
  const mappedJobs = jobs.map((row) =>
    mapSyncJobRow(row, { now, stuckAfterMs: CATALOG_SYNC_STUCK_JOB_MS })
  );
  const latestJob = mappedJobs[0] ?? null;
  const openAlerts = (alertResult.data ?? []).filter((row) => !row.closed_at);
  const overrides = overrideResult.data ?? [];
  const states = stateResult.data ?? [];
  const period = getSyncPeriod(now);
  const config = readCatalogSyncConfig(env);
  const lastSuccessfulJob =
    mappedJobs.find((job) => job.status === "succeeded") ?? null;
  const latestFinishedJob =
    mappedJobs.find((job) => job.finishedAt !== null) ?? null;
  const stuckJobs = mappedJobs.filter((job) => job.isStuck);
  const failedJobs = mappedJobs.filter((job) => job.status === "failed");

  return {
    scheduler: {
      mode: "external_cron",
      intervalHours: CATALOG_SYNC_INTERVAL_HOURS,
      configured: config.schedulerConfigured,
      secretConfigured: config.secretConfigured,
      enabled: config.schedulerEnabled,
      cronEndpoint: "/api/internal/catalog-sync",
      providerCode: config.providerCode,
      periodStart: period.periodStart.toISOString(),
      periodEnd: period.periodEnd.toISOString(),
      nextRunAt: period.periodEnd.toISOString(),
      lastRunAt: latestJob?.startedAt ?? null,
      lastFinishedAt: latestFinishedJob?.finishedAt ?? null,
      lastSuccessAt: lastSuccessfulJob?.finishedAt ?? null,
      hasStuckJob: stuckJobs.length > 0,
    },
    job: latestJob,
    recentJobs: mappedJobs,
    counts: {
      openAlerts: openAlerts.length,
      criticalAlerts: openAlerts.filter(
        (row) => row.severity === "critical"
      ).length,
      offersTracked: states.length,
      activePriceOverrides: overrides.filter(
        (row) => row.price_override_active
      ).length,
      activeAvailabilityOverrides: overrides.filter(
        (row) => row.availability_override_active
      ).length,
      consecutiveFailures: states.filter(
        (row) => Number(row.consecutive_failures ?? 0) > 0
      ).length,
      failedJobs: failedJobs.length,
      stuckJobs: stuckJobs.length,
    },
  };
}

export { SYNC_OFFER_STATUS, SYNC_OFFER_STATUSES };
