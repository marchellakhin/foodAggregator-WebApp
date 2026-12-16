import { CatalogServiceError, CATALOG_ERROR } from "../errors.js";
import { pickLatestRecord } from "../mappers.js";
import {
  PRICE_SYNC_DEFAULT_STALE_HOURS,
  PRICE_SYNC_DEFAULT_CRITICAL_HOURS,
  PRICE_SYNC_FIELD,
  buildPriceUpdateStaleEvent,
  buildScheduledJobKey,
  buildSyncFailureState,
  buildSyncSuccessState,
  decideStaleAlertAction,
  evaluateOfferFreshness,
  guardAutomaticUpdate,
} from "../price-sync.service.js";
import {
  PROVIDER_CODE,
  normalizeSnapshot,
} from "../providers/index.js";
import { getSyncPeriod } from "../providers/demo.provider.js";

export const CATALOG_SYNC_JOB_TYPE = Object.freeze({
  SCHEDULED: "scheduled",
  MANUAL: "manual",
});

export const CATALOG_SYNC_JOB_STATUS = Object.freeze({
  RUNNING: "running",
  SUCCEEDED: "succeeded",
  PARTIAL: "partial",
  FAILED: "failed",
});

export const CATALOG_SYNC_DEFAULT_MAX_OFFERS = 500;
export const CATALOG_SYNC_MAX_OFFERS_CAP = 2000;
export const CATALOG_SYNC_STUCK_JOB_MS = 60 * 60 * 1000;

const JOB_COLUMNS = [
  "id",
  "job_key",
  "job_type",
  "provider_code",
  "status",
  "started_at",
  "finished_at",
  "items_total",
  "items_succeeded",
  "items_failed",
  "error_summary",
  "triggered_by",
  "created_at",
].join(",");

const STATE_COLUMNS = [
  "id",
  "offer_id",
  "platform_id",
  "last_attempt_at",
  "last_success_at",
  "last_price_updated_at",
  "last_availability_updated_at",
  "consecutive_failures",
  "last_error",
  "created_at",
  "updated_at",
].join(",");

const ALERT_COLUMNS = [
  "id",
  "offer_id",
  "platform_id",
  "event_key",
  "stale_basis",
  "last_price_updated_at",
  "last_availability_updated_at",
  "hours_stale",
  "severity",
  "opened_at",
  "closed_at",
  "closed_reason",
].join(",");

const OFFER_COLUMNS = "id,product_id,platform_id,is_active,external_product_id,product_url";

function invalidInput(message, details) {
  return new CatalogServiceError(message, {
    code: CATALOG_ERROR.INVALID_INPUT,
    status: 400,
    details,
  });
}

function assertClient(supabaseClient) {
  if (!supabaseClient || typeof supabaseClient.from !== "function") {
    throw new CatalogServiceError("Supabase client tidak tersedia", {
      code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
      status: 500,
    });
  }
}

export function isSchemaOutdatedError(error) {
  const code = error?.code;
  const message = String(error?.message ?? "").toLowerCase();

  return (
    code === CATALOG_ERROR.CATALOG_SCHEMA_OUTDATED ||
    ["42P01", "42703", "PGRST204", "PGRST205"].includes(code) ||
    message.includes("could not find the table") ||
    (message.includes("relation") && message.includes("does not exist")) ||
    (message.includes("column") && message.includes("does not exist"))
  );
}

function schemaOutdatedError(message = "Skema price sync belum diterapkan") {
  return new CatalogServiceError(
    "Skema price sync belum tersedia. Terapkan migration 019 terlebih dahulu.",
    {
      code: CATALOG_ERROR.CATALOG_SCHEMA_OUTDATED,
      status: 503,
      details: { migration: "019_sprint4_p2_price_sync.sql", message },
    }
  );
}

function assertNoError(error, operation) {
  if (!error) {
    return;
  }

  if (isSchemaOutdatedError(error)) {
    throw schemaOutdatedError(operation);
  }

  throw new CatalogServiceError(`Gagal ${operation}`, {
    code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
    status: 500,
    cause: error,
  });
}

function normalizeMaxOffers(value = CATALOG_SYNC_DEFAULT_MAX_OFFERS) {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1) {
    throw invalidInput("maxOffers harus bilangan bulat lebih dari 0");
  }

  return Math.min(parsed, CATALOG_SYNC_MAX_OFFERS_CAP);
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error ?? "Unknown error");
}

function nowIso(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw invalidInput("now harus berupa tanggal yang valid");
  }

  return date.toISOString();
}

export function isSyncJobStuck(
  job,
  now = new Date(),
  stuckAfterMs = CATALOG_SYNC_STUCK_JOB_MS
) {
  if (job?.status !== CATALOG_SYNC_JOB_STATUS.RUNNING) {
    return false;
  }

  const startedAt = Date.parse(job.started_at);
  const current = now instanceof Date ? now : new Date(now);
  const threshold = Number(stuckAfterMs);

  if (!Number.isFinite(current.getTime())) {
    throw invalidInput("now harus berupa tanggal yang valid");
  }

  if (!Number.isFinite(threshold) || threshold < 0) {
    throw invalidInput("stuckAfterMs harus berupa angka lebih dari atau sama dengan 0");
  }

  if (!Number.isFinite(startedAt)) {
    return true;
  }

  return current.getTime() - startedAt >= threshold;
}

export function mapSyncJobRow(
  row,
  { now = null, stuckAfterMs = CATALOG_SYNC_STUCK_JOB_MS } = {}
) {
  if (!row) {
    return null;
  }

  const total = Number(row.items_total ?? 0);
  const succeeded = Number(row.items_succeeded ?? 0);
  const failed = Number(row.items_failed ?? 0);
  const stuck =
    now === null ? false : isSyncJobStuck(row, now, stuckAfterMs);

  return {
    id: row.id,
    jobKey: row.job_key ?? null,
    jobType: row.job_type,
    providerCode: row.provider_code ?? null,
    status: row.status,
    startedAt: row.started_at ?? null,
    finishedAt: row.finished_at ?? null,
    itemsTotal: total,
    itemsSucceeded: succeeded,
    itemsFailed: failed,
    itemsSkipped: Math.max(0, total - succeeded - failed),
    errorSummary: row.error_summary ?? null,
    triggeredBy: row.triggered_by ?? null,
    createdAt: row.created_at ?? null,
    isStuck: stuck,
  };
}

async function findJobByKey(supabaseClient, jobKey) {
  if (!jobKey) {
    return null;
  }

  const { data, error } = await supabaseClient
    .from("catalog_price_sync_jobs")
    .select(JOB_COLUMNS)
    .eq("job_key", jobKey)
    .maybeSingle();

  assertNoError(error, "membaca job sync");

  return data ?? null;
}

async function createJobRow({
  supabaseClient,
  jobKey,
  jobType,
  providerCode,
  triggeredBy,
  startedAt,
}) {
  const { data, error } = await supabaseClient
    .from("catalog_price_sync_jobs")
    .insert({
      job_key: jobKey,
      job_type: jobType,
      provider_code: providerCode,
      status: CATALOG_SYNC_JOB_STATUS.RUNNING,
      started_at: startedAt,
      triggered_by: triggeredBy ?? null,
    })
    .select(JOB_COLUMNS)
    .single();

  if (error?.code === "23505" && jobKey) {
    const existing = await findJobByKey(supabaseClient, jobKey);

    if (existing) {
      return { row: existing, duplicate: true };
    }
  }

  assertNoError(error, "membuat job sync");

  return { row: data, duplicate: false };
}

async function finishJob({
  supabaseClient,
  jobId,
  status,
  itemsTotal,
  itemsSucceeded,
  itemsFailed,
  errorSummary,
  finishedAt,
}) {
  const { data, error } = await supabaseClient
    .from("catalog_price_sync_jobs")
    .update({
      status,
      finished_at: finishedAt,
      items_total: itemsTotal,
      items_succeeded: itemsSucceeded,
      items_failed: itemsFailed,
      error_summary: errorSummary ?? null,
    })
    .eq("id", jobId)
    .select(JOB_COLUMNS)
    .single();

  assertNoError(error, "menyelesaikan job sync");

  return data;
}

function isStuckJob(job, now, stuckAfterMs) {
  return isSyncJobStuck(job, now, stuckAfterMs);
}

async function restartStuckJob({
  supabaseClient,
  job,
  now,
  triggeredBy,
}) {
  const { data, error } = await supabaseClient
    .from("catalog_price_sync_jobs")
    .update({
      status: CATALOG_SYNC_JOB_STATUS.RUNNING,
      started_at: nowIso(now),
      finished_at: null,
      items_total: 0,
      items_succeeded: 0,
      items_failed: 0,
      error_summary: null,
      triggered_by: triggeredBy ?? job.triggered_by ?? null,
    })
    .eq("id", job.id)
    .eq("status", CATALOG_SYNC_JOB_STATUS.RUNNING)
    .select(JOB_COLUMNS)
    .single();

  assertNoError(error, "memulihkan job sync yang macet");

  return data;
}

async function loadPlatforms(supabaseClient) {
  const { data, error } = await supabaseClient
    .from("platforms")
    .select("id,code,name")
    .order("id", { ascending: true });

  assertNoError(error, "membaca platform");

  return new Map((data ?? []).map((row) => [String(row.id), row]));
}

async function loadOffers(supabaseClient, maxOffers) {
  const { data, error } = await supabaseClient
    .from("platform_offers")
    .select(OFFER_COLUMNS)
    .eq("is_active", true)
    .order("id", { ascending: true })
    .limit(maxOffers);

  assertNoError(error, "membaca penawaran platform");

  return data ?? [];
}

async function loadLatestPrice(supabaseClient, offerId) {
  const { data, error } = await supabaseClient
    .from("platform_offer_prices")
    .select("id,offer_id,price,currency,source_type,source_reference,recorded_at")
    .eq("offer_id", offerId)
    .order("recorded_at", { ascending: false })
    .limit(20);

  assertNoError(error, "membaca harga terakhir");

  return pickLatestRecord(data ?? []);
}

async function loadLatestAvailability(supabaseClient, offerId) {
  const { data, error } = await supabaseClient
    .from("platform_offer_availability")
    .select("id,offer_id,status,source_type,recorded_at")
    .eq("offer_id", offerId)
    .order("recorded_at", { ascending: false })
    .limit(20);

  assertNoError(error, "membaca ketersediaan terakhir");

  return pickLatestRecord(data ?? []);
}

async function loadOverride(supabaseClient, offerId, platformId) {
  const { data, error } = await supabaseClient
    .from("catalog_offer_overrides")
    .select("*")
    .eq("offer_id", offerId)
    .eq("platform_id", platformId)
    .maybeSingle();

  assertNoError(error, "membaca override manual");

  return data ?? null;
}

async function loadSyncState(supabaseClient, offerId, platformId) {
  const { data, error } = await supabaseClient
    .from("catalog_offer_sync_state")
    .select(STATE_COLUMNS)
    .eq("offer_id", offerId)
    .eq("platform_id", platformId)
    .maybeSingle();

  assertNoError(error, "membaca status sync");

  return data ?? null;
}

async function upsertSyncState({
  supabaseClient,
  offerId,
  platformId,
  previousState,
  values,
}) {
  if (previousState?.id) {
    const { data, error } = await supabaseClient
      .from("catalog_offer_sync_state")
      .update(values)
      .eq("id", previousState.id)
      .select(STATE_COLUMNS)
      .single();

    assertNoError(error, "memperbarui status sync");

    return data;
  }

  const { data, error } = await supabaseClient
    .from("catalog_offer_sync_state")
    .insert({
      offer_id: offerId,
      platform_id: platformId,
      ...values,
    })
    .select(STATE_COLUMNS)
    .single();

  assertNoError(error, "membuat status sync");

  return data;
}

async function loadOpenAlert(supabaseClient, offerId, platformId) {
  const { data, error } = await supabaseClient
    .from("catalog_stale_alerts")
    .select(ALERT_COLUMNS)
    .eq("offer_id", offerId)
    .eq("platform_id", platformId)
    .order("opened_at", { ascending: false });

  assertNoError(error, "membaca alert stale");

  return (data ?? []).find((row) => !row.closed_at) ?? null;
}

async function updateOpenAlert({
  supabaseClient,
  alert,
  evaluation,
}) {
  const { data, error } = await supabaseClient
    .from("catalog_stale_alerts")
    .update({
      stale_basis: evaluation.staleBasis,
      last_price_updated_at: evaluation.lastPriceUpdatedAt,
      last_availability_updated_at: evaluation.lastAvailabilityUpdatedAt,
      hours_stale: evaluation.hoursStale,
      severity: evaluation.severity,
    })
    .eq("id", alert.id)
    .select(ALERT_COLUMNS)
    .single();

  assertNoError(error, "memperbarui alert stale");

  return data;
}

async function reopenAlert({
  supabaseClient,
  alert,
  evaluation,
  now,
}) {
  const { data, error } = await supabaseClient
    .from("catalog_stale_alerts")
    .update({
      stale_basis: evaluation.staleBasis,
      last_price_updated_at: evaluation.lastPriceUpdatedAt,
      last_availability_updated_at: evaluation.lastAvailabilityUpdatedAt,
      hours_stale: evaluation.hoursStale,
      severity: evaluation.severity,
      opened_at: nowIso(now),
      closed_at: null,
      closed_reason: null,
    })
    .eq("id", alert.id)
    .select(ALERT_COLUMNS)
    .single();

  assertNoError(error, "membuka kembali alert stale");

  return data;
}

async function closeAlert({ supabaseClient, alert, now, reason }) {
  const { data, error } = await supabaseClient
    .from("catalog_stale_alerts")
    .update({
      closed_at: nowIso(now),
      closed_reason: reason,
    })
    .eq("id", alert.id)
    .select(ALERT_COLUMNS)
    .single();

  assertNoError(error, "menutup alert stale");

  return data;
}

async function createAlert({
  supabaseClient,
  offerId,
  platformId,
  evaluation,
  eventKey,
  now,
}) {
  const { data, error } = await supabaseClient
    .from("catalog_stale_alerts")
    .insert({
      offer_id: offerId,
      platform_id: platformId,
      event_key: eventKey,
      stale_basis: evaluation.staleBasis,
      last_price_updated_at: evaluation.lastPriceUpdatedAt,
      last_availability_updated_at: evaluation.lastAvailabilityUpdatedAt,
      hours_stale: evaluation.hoursStale,
      severity: evaluation.severity,
      opened_at: nowIso(now),
    })
    .select(ALERT_COLUMNS)
    .single();

  if (error?.code === "23505") {
    const { data: existing, error: existingError } = await supabaseClient
      .from("catalog_stale_alerts")
      .select(ALERT_COLUMNS)
      .eq("event_key", eventKey)
      .maybeSingle();

    assertNoError(existingError, "membaca alert stale yang sudah ada");

    if (existing) {
      if (existing.closed_at) {
        return {
          row: await reopenAlert({
            supabaseClient,
            alert: existing,
            evaluation,
            now,
          }),
          created: false,
          reopened: true,
        };
      }

      return { row: existing, created: false, reopened: false };
    }

    const openAlert = await loadOpenAlert(
      supabaseClient,
      offerId,
      platformId
    );

    if (openAlert) {
      return {
        row: await updateOpenAlert({
          supabaseClient,
          alert: openAlert,
          evaluation,
        }),
        created: false,
        reopened: false,
      };
    }
  }

  assertNoError(error, "membuat alert stale");

  return { row: data, created: true, reopened: false };
}

function buildStateTimestamps({
  previousState,
  latestPrice,
  latestAvailability,
  priceInserted,
  availabilityInserted,
  now,
}) {
  const current = nowIso(now);
  const state = previousState ?? {};

  return {
    lastPriceUpdatedAt: priceInserted
      ? current
      : state.last_price_updated_at ?? latestPrice?.recorded_at ?? null,
    lastAvailabilityUpdatedAt: availabilityInserted
      ? current
      : state.last_availability_updated_at ??
        latestAvailability?.recorded_at ??
        null,
  };
}

export async function recordManualOfferUpdate({
  supabaseClient,
  offerId,
  platformId,
  field,
  recordedAt = new Date(),
  now = recordedAt,
  sourceType = "manual",
} = {}) {
  assertClient(supabaseClient);

  if (![PRICE_SYNC_FIELD.PRICE, PRICE_SYNC_FIELD.AVAILABILITY].includes(field)) {
    throw invalidInput("field harus 'price' atau 'availability'");
  }

  if (!offerId || !platformId) {
    return null;
  }

  const previousState = await loadSyncState(supabaseClient, offerId, platformId);
  const [latestPrice, latestAvailability, openAlert] = await Promise.all([
    loadLatestPrice(supabaseClient, offerId),
    loadLatestAvailability(supabaseClient, offerId),
    loadOpenAlert(supabaseClient, offerId, platformId),
  ]);

  const priceUpdated = field === PRICE_SYNC_FIELD.PRICE;
  const availabilityUpdated = field === PRICE_SYNC_FIELD.AVAILABILITY;
  const updatedAt = nowIso(recordedAt);
  const stateValues = buildSyncSuccessState({
    previousState,
    attemptedAt: updatedAt,
    priceUpdated,
    availabilityUpdated,
  });
  const syncState = await upsertSyncState({
    supabaseClient,
    offerId,
    platformId,
    previousState,
    values: stateValues,
  });

  const evaluation = evaluateOfferFreshness({
    lastPriceUpdatedAt: priceUpdated
      ? updatedAt
      : syncState.last_price_updated_at ?? latestPrice?.recorded_at ?? null,
    lastAvailabilityUpdatedAt: availabilityUpdated
      ? updatedAt
      : syncState.last_availability_updated_at ??
        latestAvailability?.recorded_at ??
        null,
    priceSourceType: priceUpdated
      ? sourceType
      : latestPrice?.source_type ?? null,
    availabilitySourceType: availabilityUpdated
      ? sourceType
      : latestAvailability?.source_type ?? null,
    now,
  });

  const decision = decideStaleAlertAction({ openAlert, evaluation });
  let alert = openAlert;
  let action = "none";

  if (decision.action === "close") {
    alert = await closeAlert({
      supabaseClient,
      alert: openAlert,
      now,
      reason: "fresh_after_manual_update",
    });
    action = "close";
  } else if (decision.action === "reuse") {
    alert = await updateOpenAlert({
      supabaseClient,
      alert: openAlert,
      evaluation,
    });
    action = "reuse";
  }

  return { syncState, evaluation, alert, action };
}

async function emitEvent({
  event,
  events,
  eventSink,
  warnings,
  offerId,
}) {
  events.push(event);

  if (typeof eventSink !== "function") {
    return;
  }

  try {
    await eventSink(event);
  } catch (sinkError) {
    warnings.push({
      offerId,
      warning: "event_sink_failed",
      message: errorText(sinkError),
    });
  }
}

async function processOffer({
  supabaseClient,
  offer,
  platform,
  provider,
  now,
  staleHours,
  criticalHours,
  eventSink,
  events,
  warnings,
}) {
  const [latestPrice, latestAvailability, override, previousState] =
    await Promise.all([
      loadLatestPrice(supabaseClient, offer.id),
      loadLatestAvailability(supabaseClient, offer.id),
      loadOverride(supabaseClient, offer.id, platform.id),
      loadSyncState(supabaseClient, offer.id, platform.id),
    ]);

  const rawSnapshot = await provider.fetchOfferSnapshot({
    offer,
    platform,
    latestPrice,
    latestAvailability,
    now,
  });
  const snapshot = normalizeSnapshot(rawSnapshot, {
    sourceType: provider.code,
    now,
  });

  if (!snapshot) {
    return { status: "skipped", reason: "provider_has_no_data" };
  }

  const priceGuard = guardAutomaticUpdate({
    override,
    field: PRICE_SYNC_FIELD.PRICE,
  });
  const availabilityGuard = guardAutomaticUpdate({
    override,
    field: PRICE_SYNC_FIELD.AVAILABILITY,
  });

  let priceInserted = false;
  let availabilityInserted = false;

  if (snapshot.price && priceGuard.allowed) {
    const { error } = await supabaseClient
      .from("platform_offer_prices")
      .insert({
        offer_id: offer.id,
        price: snapshot.price.price,
        currency: snapshot.price.currency,
        source_type: snapshot.price.sourceType,
        source_reference: snapshot.price.sourceReference,
        recorded_at: snapshot.price.recordedAt,
      })
      .select("id")
      .single();

    assertNoError(error, "menyimpan harga hasil sync");
    priceInserted = true;
  }

  if (snapshot.availability && availabilityGuard.allowed) {
    const { error } = await supabaseClient
      .from("platform_offer_availability")
      .insert({
        offer_id: offer.id,
        status: snapshot.availability.status,
        source_type: snapshot.availability.sourceType,
        recorded_at: snapshot.availability.recordedAt,
      })
      .select("id")
      .single();

    assertNoError(error, "menyimpan ketersediaan hasil sync");
    availabilityInserted = true;
  }

  const stateValues = buildSyncSuccessState({
    previousState,
    attemptedAt: now,
    priceUpdated: priceInserted,
    availabilityUpdated: availabilityInserted,
  });
  const syncState = await upsertSyncState({
    supabaseClient,
    offerId: offer.id,
    platformId: platform.id,
    previousState,
    values: stateValues,
  });

  const timestamps = buildStateTimestamps({
    previousState: syncState,
    latestPrice,
    latestAvailability,
    priceInserted,
    availabilityInserted,
    now,
  });

  const evaluation = evaluateOfferFreshness({
    lastPriceUpdatedAt: timestamps.lastPriceUpdatedAt,
    lastAvailabilityUpdatedAt: timestamps.lastAvailabilityUpdatedAt,
    priceSourceType: priceInserted
      ? snapshot.price?.sourceType
      : latestPrice?.source_type ?? null,
    availabilitySourceType: availabilityInserted
      ? snapshot.availability?.sourceType
      : latestAvailability?.source_type ?? null,
    now,
    staleHours,
    criticalHours,
  });

  const openAlert = await loadOpenAlert(
    supabaseClient,
    offer.id,
    platform.id
  );
  const decision = decideStaleAlertAction({ openAlert, evaluation });
  let event = null;

  if (decision.action === "close") {
    await closeAlert({
      supabaseClient,
      alert: openAlert,
      now,
      reason: "fresh_after_sync",
    });
  } else if (decision.action === "reuse") {
    await updateOpenAlert({
      supabaseClient,
      alert: openAlert,
      evaluation,
    });

    if (decision.escalate) {
      event = buildPriceUpdateStaleEvent({
        offerId: offer.id,
        platformCode: platform.code,
        evaluation,
        eventKey: openAlert.event_key,
        occurredAt: now,
      });
      await emitEvent({
        event,
        events,
        eventSink,
        warnings,
        offerId: offer.id,
      });
    }
  } else if (decision.action === "create") {
    event = buildPriceUpdateStaleEvent({
      offerId: offer.id,
      platformCode: platform.code,
      evaluation,
      occurredAt: now,
    });
    const created = await createAlert({
      supabaseClient,
      offerId: offer.id,
      platformId: platform.id,
      evaluation,
      eventKey: event.eventKey,
      now,
    });

    if (created.created) {
      await emitEvent({
        event,
        events,
        eventSink,
        warnings,
        offerId: offer.id,
      });
    }
  }

  return {
    status: "succeeded",
    priceUpdated: priceInserted,
    availabilityUpdated: availabilityInserted,
    priceOverridden: snapshot.price !== null && !priceGuard.allowed,
    availabilityOverridden:
      snapshot.availability !== null && !availabilityGuard.allowed,
    evaluation,
    event,
  };
}

export async function runCatalogSync({
  supabaseClient,
  provider,
  jobType = CATALOG_SYNC_JOB_TYPE.SCHEDULED,
  triggeredBy = null,
  now = new Date(),
  maxOffers = CATALOG_SYNC_DEFAULT_MAX_OFFERS,
  jobKey = null,
  eventSink = null,
  staleHours = PRICE_SYNC_DEFAULT_STALE_HOURS,
  criticalHours = PRICE_SYNC_DEFAULT_CRITICAL_HOURS,
  stuckAfterMs = CATALOG_SYNC_STUCK_JOB_MS,
} = {}) {
  assertClient(supabaseClient);

  if (!provider || typeof provider.fetchOfferSnapshot !== "function") {
    throw invalidInput("provider wajib diisi");
  }

  if (!Object.values(CATALOG_SYNC_JOB_TYPE).includes(jobType)) {
    throw invalidInput("jobType harus 'scheduled' atau 'manual'");
  }

  const current = now instanceof Date ? now : new Date(now);
  const startedAt = nowIso(current);
  const period = getSyncPeriod(current);
  const effectiveJobKey =
    jobType === CATALOG_SYNC_JOB_TYPE.SCHEDULED && !jobKey
      ? buildScheduledJobKey({
          providerCode: provider.code ?? PROVIDER_CODE.DEMO,
          periodStart: period.periodStart,
        })
      : jobKey ?? null;
  const limit = normalizeMaxOffers(maxOffers);

  let recovered = false;
  let created = null;
  const existingJob = await findJobByKey(supabaseClient, effectiveJobKey);

  if (existingJob) {
    if (isStuckJob(existingJob, current, stuckAfterMs)) {
      created = {
        row: await restartStuckJob({
          supabaseClient,
          job: existingJob,
          now: current,
          triggeredBy,
        }),
        duplicate: false,
      };
      recovered = true;
    } else {
      return {
        job: mapSyncJobRow(existingJob),
        duplicate: true,
        recovered: false,
        itemsSkipped: mapSyncJobRow(existingJob).itemsSkipped,
        events: [],
        warnings: [],
        errors: [],
        periodStart: period.periodStart.toISOString(),
        periodEnd: period.periodEnd.toISOString(),
        nextRunAt: period.periodEnd.toISOString(),
      };
    }
  } else {
    created = await createJobRow({
      supabaseClient,
      jobKey: effectiveJobKey,
      jobType,
      providerCode: provider.code ?? PROVIDER_CODE.DEMO,
      triggeredBy,
      startedAt,
    });
  }

  if (created.duplicate) {
    if (isStuckJob(created.row, current, stuckAfterMs)) {
      created = {
        row: await restartStuckJob({
          supabaseClient,
          job: created.row,
          now: current,
          triggeredBy,
        }),
        duplicate: false,
      };
      recovered = true;
    } else {
      return {
        job: mapSyncJobRow(created.row),
        duplicate: true,
        recovered: false,
        itemsSkipped: mapSyncJobRow(created.row).itemsSkipped,
        events: [],
        warnings: [],
        errors: [],
        periodStart: period.periodStart.toISOString(),
        periodEnd: period.periodEnd.toISOString(),
        nextRunAt: period.periodEnd.toISOString(),
      };
    }
  }

  const jobId = created.row.id;
  const events = [];
  const warnings = [];
  const errors = [];
  let successful = 0;
  let failed = 0;
  let skipped = 0;
  let offers = [];

  try {
    const [offerRows, platformsById] = await Promise.all([
      loadOffers(supabaseClient, limit),
      loadPlatforms(supabaseClient),
    ]);
    offers = offerRows;

    for (const offer of offers) {
      const platform = platformsById.get(String(offer.platform_id));

      if (!platform?.code) {
        skipped += 1;
        warnings.push({
          offerId: offer.id,
          warning: "missing_platform",
          message: "Penawaran tidak memiliki platform yang valid",
        });
        continue;
      }

      try {
        const result = await processOffer({
          supabaseClient,
          offer,
          platform,
          provider,
          now: current,
          staleHours,
          criticalHours,
          eventSink,
          events,
          warnings,
        });

        if (result.status === "skipped") {
          skipped += 1;
        } else {
          successful += 1;
        }
      } catch (offerError) {
        failed += 1;
        errors.push({
          offerId: offer.id,
          platformCode: platform.code,
          message: errorText(offerError),
        });

        try {
          const previousState = await loadSyncState(
            supabaseClient,
            offer.id,
            platform.id
          );
          await upsertSyncState({
            supabaseClient,
            offerId: offer.id,
            platformId: platform.id,
            previousState,
            values: buildSyncFailureState({
              previousState,
              attemptedAt: current,
              error: offerError,
            }),
          });
        } catch (stateError) {
          warnings.push({
            offerId: offer.id,
            warning: "sync_state_update_failed",
            message: errorText(stateError),
          });
        }
      }
    }
  } catch (fatalError) {
    const finishedAt = nowIso(new Date());
    const errorSummary = errorText(fatalError).slice(0, 2000);

    try {
      await finishJob({
        supabaseClient,
        jobId,
        status: CATALOG_SYNC_JOB_STATUS.FAILED,
        itemsTotal: offers.length,
        itemsSucceeded: successful,
        itemsFailed: Math.max(failed, offers.length - successful),
        errorSummary,
        finishedAt,
      });
    } catch {
      // The original schema/config error is more useful than a cleanup error.
    }

    throw fatalError;
  }

  const total = offers.length;
  const hasWarnings = warnings.length > 0;
  const status =
    failed > 0
      ? successful > 0 || skipped > 0
        ? CATALOG_SYNC_JOB_STATUS.PARTIAL
        : CATALOG_SYNC_JOB_STATUS.FAILED
      : skipped > 0 || hasWarnings
        ? CATALOG_SYNC_JOB_STATUS.PARTIAL
        : CATALOG_SYNC_JOB_STATUS.SUCCEEDED;
  const errorSummary =
    errors.length > 0
      ? errors
          .slice(0, 10)
          .map((item) => `${item.offerId}: ${item.message}`)
          .join(" | ")
          .slice(0, 2000)
      : hasWarnings
        ? warnings
            .slice(0, 10)
            .map((item) => {
              const prefix = item.offerId ?? "job";
              const message = item.message ? `: ${item.message}` : "";
              return `${prefix}: ${item.warning}${message}`;
            })
            .join(" | ")
            .slice(0, 2000)
        : null;
  const finishedAt = nowIso(new Date());

  const finished = await finishJob({
    supabaseClient,
    jobId,
    status,
    itemsTotal: total,
    itemsSucceeded: successful,
    itemsFailed: failed,
    errorSummary,
    finishedAt,
  });

  return {
    job: mapSyncJobRow(finished, { now: current, stuckAfterMs }),
    duplicate: false,
    recovered,
    itemsSkipped: skipped,
    events,
    warnings,
    errors,
    periodStart: period.periodStart.toISOString(),
    periodEnd: period.periodEnd.toISOString(),
    nextRunAt: period.periodEnd.toISOString(),
  };
}
