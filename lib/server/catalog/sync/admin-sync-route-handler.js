import { AuthError } from "@/lib/auth";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api/response";
import { getAdminContext } from "@/lib/server/sprint3/context";
import { Sprint3ServiceError } from "@/lib/server/sprint3/errors";
import {
  ServiceRoleConfigError,
  createServiceRoleClient,
} from "@/lib/supabase/service";
import { CatalogServiceError, CATALOG_ERROR } from "../errors.js";
import {
  getSearchParam,
  parsePagination,
} from "../validation.js";
import {
  createCatalogProvider,
  normalizeProviderCode,
} from "../providers/index.js";
import { runCatalogSync } from "./sync.service.js";
import { getSyncStatus, listSyncOffers } from "./dashboard.service.js";
import {
  getOfferOverride,
  releaseOfferOverride,
  upsertOfferOverride,
} from "../override.service.js";
import {
  extractCatalogSyncSecret,
  readCatalogSyncConfig,
  verifyCatalogSyncSecret,
} from "./scheduler.js";
import { createCatalogPriceAlertEventSink } from "./catalog-price-alert-event-sink.js";

function toErrorResponse(error, operation) {
  if (
    error instanceof AuthError ||
    error instanceof CatalogServiceError ||
    error instanceof Sprint3ServiceError
  ) {
    return jsonError(error.code, error.message, error.status, error.details);
  }

  if (error instanceof ServiceRoleConfigError) {
    return jsonError(error.code, error.message, 503, {
      missing: error.missing,
    });
  }

  console.error(`P2 catalog sync ${operation} failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat memproses sinkronisasi katalog",
    500
  );
}

async function readOptionalJsonBody(request) {
  const contentLength = request.headers.get("content-length");
  const hasBody =
    contentLength !== null && contentLength !== "" && Number(contentLength) > 0;

  if (!hasBody) {
    return { body: {}, error: null };
  }

  return readJsonBody(request);
}

function parseOptionalProviderCode(value, fallback) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  return normalizeProviderCode(value, fallback);
}

function parseOptionalMaxOffers(value, fallback) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new CatalogServiceError("maxOffers harus bilangan bulat lebih dari 0", {
      code: CATALOG_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return parsed;
}

export async function handleAdminRefreshCatalogSync(request) {
  try {
    const { user } = await getAdminContext();
    const { body, error } = await readOptionalJsonBody(request);

    if (error) {
      return error;
    }

    const config = readCatalogSyncConfig();
    const providerCode = parseOptionalProviderCode(
      body?.providerCode,
      config.providerCode
    );
    const maxOffers = Math.min(
      parseOptionalMaxOffers(body?.maxOffers, config.maxOffers),
      config.maxOffers
    );
    const provider = createCatalogProvider(providerCode);
    const supabaseClient = createServiceRoleClient();
    const result = await runCatalogSync({
      supabaseClient,
      provider,
      jobType: "manual",
      triggeredBy: user.id,
      maxOffers,
      eventSink: createCatalogPriceAlertEventSink(),
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "manual refresh");
  }
}

export async function handleAdminCatalogSyncStatus() {
  try {
    await getAdminContext();
    const supabaseClient = createServiceRoleClient();
    const result = await getSyncStatus({ supabaseClient });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "status");
  }
}

export async function handleAdminListCatalogSyncOffers(request) {
  try {
    await getAdminContext();
    const searchParams = new URL(request.url).searchParams;
    const pagination = parsePagination(searchParams, {
      defaultPageSize: 20,
      maxPageSize: 100,
    });
    const rawPlatformId = getSearchParam(searchParams, ["platformId", "platform"]);
    const platformId =
      rawPlatformId === null || rawPlatformId === ""
        ? null
        : Number(rawPlatformId);

    if (platformId !== null && !Number.isInteger(platformId)) {
      throw new CatalogServiceError("platformId tidak valid", {
        code: CATALOG_ERROR.INVALID_INPUT,
        status: 400,
      });
    }

    const supabaseClient = createServiceRoleClient();
    const result = await listSyncOffers({
      supabaseClient,
      page: pagination.page,
      pageSize: pagination.pageSize,
      platformId,
      status: getSearchParam(searchParams, ["status"]),
      search: getSearchParam(searchParams, ["search", "q"]),
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "offers");
  }
}

export async function handleAdminGetOfferOverride(request, offerId) {
  try {
    await getAdminContext();
    const supabaseClient = createServiceRoleClient();
    const result = await getOfferOverride({ supabaseClient, offerId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "get override");
  }
}

export async function handleAdminPutOfferOverride(request, offerId) {
  try {
    const { user } = await getAdminContext();
    const { body, error } = await readJsonBody(request);

    if (error) {
      return error;
    }

    const supabaseClient = createServiceRoleClient();
    const result = await upsertOfferOverride({
      supabaseClient,
      offerId,
      body,
      userId: user.id,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "put override");
  }
}

export async function handleAdminDeleteOfferOverride(request, offerId) {
  try {
    await getAdminContext();
    const searchParams = new URL(request.url).searchParams;
    const supabaseClient = createServiceRoleClient();
    const result = await releaseOfferOverride({
      supabaseClient,
      offerId,
      field: getSearchParam(searchParams, ["field"]) ?? "all",
      reason: getSearchParam(searchParams, ["reason"]),
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "delete override");
  }
}

export async function handleInternalCatalogSync(request) {
  try {
    const config = readCatalogSyncConfig();

    if (!config.secretConfigured) {
      return jsonError(
        "CATALOG_SYNC_NOT_CONFIGURED",
        "CATALOG_SYNC_SECRET belum dikonfigurasi",
        503
      );
    }

    const provided = extractCatalogSyncSecret(request);

    if (!verifyCatalogSyncSecret(provided, config.secret)) {
      return jsonError("UNAUTHORIZED", "Secret sinkronisasi tidak valid", 401);
    }

    let provider;

    try {
      provider = createCatalogProvider(config.providerCode);
    } catch (providerError) {
      return jsonError(
        "CATALOG_SYNC_CONFIG_INVALID",
        providerError.message,
        503,
        providerError.details
      );
    }

    const supabaseClient = createServiceRoleClient();
    const result = await runCatalogSync({
      supabaseClient,
      provider,
      jobType: "scheduled",
      maxOffers: config.maxOffers,
      eventSink: createCatalogPriceAlertEventSink(),
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "scheduled run");
  }
}
