import { CatalogServiceError, CATALOG_ERROR } from "./errors.js";
import { pickLatestRecord } from "./mappers.js";
import { resolveEffectiveOffer } from "./price-sync.service.js";
import {
  isPlainObject,
  optionalBoolean,
  optionalNumber,
  optionalString,
  requiredEnum,
} from "./validation.js";

const OVERRIDE_FIELD = Object.freeze({
  PRICE: "price",
  AVAILABILITY: "availability",
  ALL: "all",
});

const AVAILABILITY_VALUES = ["available", "unavailable", "unknown"];
const OVERRIDE_COLUMNS = "*";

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

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object ?? {}, key);
}

function nowIso(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw invalidInput("now harus berupa tanggal yang valid");
  }

  return date.toISOString();
}

export function mapOfferOverride(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    offerId: row.offer_id,
    platformId: row.platform_id,
    priceOverrideActive: Boolean(row.price_override_active),
    overridePrice:
      row.override_price === null || row.override_price === undefined
        ? null
        : Number(row.override_price),
    priceOverrideSetAt: row.price_override_set_at ?? null,
    priceOverrideSetBy: row.price_override_set_by ?? null,
    priceOverrideReason: row.price_override_reason ?? null,
    availabilityOverrideActive: Boolean(row.availability_override_active),
    overrideAvailability: row.override_availability ?? null,
    availabilityOverrideSetAt: row.availability_override_set_at ?? null,
    availabilityOverrideSetBy: row.availability_override_set_by ?? null,
    availabilityOverrideReason: row.availability_override_reason ?? null,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

async function resolveOfferPlatform(supabaseClient, offerId) {
  const { data, error } = await supabaseClient
    .from("platform_offers")
    .select("id,platform_id")
    .eq("id", offerId)
    .maybeSingle();

  if (error) {
    throw new CatalogServiceError("Gagal membaca penawaran platform", {
      code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
      status: 500,
      cause: error,
    });
  }

  if (!data) {
    throw new CatalogServiceError("Penawaran platform tidak ditemukan", {
      code: CATALOG_ERROR.OFFER_NOT_FOUND,
      status: 404,
    });
  }

  if (data.platform_id === null || data.platform_id === undefined) {
    throw new CatalogServiceError("Platform penawaran tidak valid", {
      code: CATALOG_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }

  return { offerId: data.id, platformId: data.platform_id };
}

async function loadOverrideRow(supabaseClient, offerId, platformId) {
  const { data, error } = await supabaseClient
    .from("catalog_offer_overrides")
    .select(OVERRIDE_COLUMNS)
    .eq("offer_id", offerId)
    .eq("platform_id", platformId)
    .maybeSingle();

  if (error) {
    throw new CatalogServiceError("Gagal membaca override manual", {
      code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
      status: 500,
      cause: error,
    });
  }

  return data ?? null;
}

async function loadLatestPrice(supabaseClient, offerId) {
  const { data, error } = await supabaseClient
    .from("platform_offer_prices")
    .select("id,offer_id,price,currency,source_type,recorded_at")
    .eq("offer_id", offerId)
    .order("recorded_at", { ascending: false })
    .limit(20);

  if (error) {
    throw new CatalogServiceError("Gagal membaca harga terakhir", {
      code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
      status: 500,
      cause: error,
    });
  }

  return pickLatestRecord(data ?? []);
}

async function loadLatestAvailability(supabaseClient, offerId) {
  const { data, error } = await supabaseClient
    .from("platform_offer_availability")
    .select("id,offer_id,status,source_type,recorded_at")
    .eq("offer_id", offerId)
    .order("recorded_at", { ascending: false })
    .limit(20);

  if (error) {
    throw new CatalogServiceError("Gagal membaca ketersediaan terakhir", {
      code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
      status: 500,
      cause: error,
    });
  }

  return pickLatestRecord(data ?? []);
}

function normalizeOverrideInput(body) {
  if (!isPlainObject(body)) {
    throw invalidInput("Body request harus berupa objek");
  }

  return {
    priceOverrideActive: hasOwn(body, "priceOverrideActive")
      ? optionalBoolean(body.priceOverrideActive, "priceOverrideActive")
      : undefined,
    overridePrice: hasOwn(body, "overridePrice")
      ? optionalNumber(body.overridePrice, "overridePrice", {
          min: 0,
          max: 1_000_000_000_000,
        })
      : undefined,
    priceOverrideReason: hasOwn(body, "priceOverrideReason")
      ? optionalString(body.priceOverrideReason, "priceOverrideReason", {
          maxLength: 500,
        })
      : undefined,
    availabilityOverrideActive: hasOwn(body, "availabilityOverrideActive")
      ? optionalBoolean(
          body.availabilityOverrideActive,
          "availabilityOverrideActive"
        )
      : undefined,
    overrideAvailability: hasOwn(body, "overrideAvailability")
      ? body.overrideAvailability === null ||
        body.overrideAvailability === undefined ||
        body.overrideAvailability === ""
        ? null
        : requiredEnum(
            body.overrideAvailability,
            "overrideAvailability",
            AVAILABILITY_VALUES
          )
      : undefined,
    availabilityOverrideReason: hasOwn(body, "availabilityOverrideReason")
      ? optionalString(
          body.availabilityOverrideReason,
          "availabilityOverrideReason",
          { maxLength: 500 }
        )
      : undefined,
  };
}

function buildOverrideValues({
  existing,
  input,
  userId,
  now,
}) {
  const values = {};
  const currentPriceActive = Boolean(existing?.price_override_active);
  const currentAvailabilityActive = Boolean(
    existing?.availability_override_active
  );
  const nextPriceActive =
    input.priceOverrideActive === undefined
      ? currentPriceActive
      : input.priceOverrideActive;
  const nextAvailabilityActive =
    input.availabilityOverrideActive === undefined
      ? currentAvailabilityActive
      : input.availabilityOverrideActive;
  const nextPrice =
    input.overridePrice === undefined
      ? existing?.override_price ?? null
      : input.overridePrice;
  const nextAvailability =
    input.overrideAvailability === undefined
      ? existing?.override_availability ?? null
      : input.overrideAvailability;

  if (nextPriceActive && (nextPrice === null || nextPrice === undefined)) {
    throw invalidInput("overridePrice wajib diisi saat priceOverrideActive true");
  }

  if (nextAvailabilityActive && !nextAvailability) {
    throw invalidInput(
      "overrideAvailability wajib diisi saat availabilityOverrideActive true"
    );
  }

  values.price_override_active = nextPriceActive;
  values.availability_override_active = nextAvailabilityActive;

  if (input.overridePrice !== undefined || (nextPriceActive && !currentPriceActive)) {
    values.override_price = nextPrice;
  }

  if (input.overrideAvailability !== undefined) {
    values.override_availability = nextAvailability;
  }

  if (input.priceOverrideReason !== undefined) {
    values.price_override_reason = input.priceOverrideReason;
  }

  if (input.availabilityOverrideReason !== undefined) {
    values.availability_override_reason = input.availabilityOverrideReason;
  }

  if (nextPriceActive) {
    values.price_override_set_at =
      currentPriceActive && input.overridePrice === undefined
        ? existing?.price_override_set_at ?? nowIso(now)
        : nowIso(now);
    values.price_override_set_by =
      currentPriceActive && input.overridePrice === undefined
        ? existing?.price_override_set_by ?? userId ?? null
        : userId ?? null;
  }

  if (nextAvailabilityActive) {
    values.availability_override_set_at =
      currentAvailabilityActive && input.overrideAvailability === undefined
        ? existing?.availability_override_set_at ?? nowIso(now)
        : nowIso(now);
    values.availability_override_set_by =
      currentAvailabilityActive && input.overrideAvailability === undefined
        ? existing?.availability_override_set_by ?? userId ?? null
        : userId ?? null;
  }

  return values;
}

export async function getOfferOverride({ supabaseClient, offerId } = {}) {
  assertClient(supabaseClient);
  const resolved = await resolveOfferPlatform(supabaseClient, offerId);
  const [override, latestPrice, latestAvailability] = await Promise.all([
    loadOverrideRow(supabaseClient, resolved.offerId, resolved.platformId),
    loadLatestPrice(supabaseClient, resolved.offerId),
    loadLatestAvailability(supabaseClient, resolved.offerId),
  ]);
  const effective = resolveEffectiveOffer({
    override,
    latestPrice,
    latestAvailability,
  });

  return {
    offerId: resolved.offerId,
    platformId: resolved.platformId,
    override: mapOfferOverride(override),
    effective,
  };
}

export async function upsertOfferOverride({
  supabaseClient,
  offerId,
  body,
  userId = null,
  now = new Date(),
} = {}) {
  assertClient(supabaseClient);
  const resolved = await resolveOfferPlatform(supabaseClient, offerId);
  const existing = await loadOverrideRow(
    supabaseClient,
    resolved.offerId,
    resolved.platformId
  );
  const input = normalizeOverrideInput(body);
  const values = buildOverrideValues({
    existing,
    input,
    userId,
    now,
  });
  if (existing?.id) {
    const { error } = await supabaseClient
      .from("catalog_offer_overrides")
      .update(values)
      .eq("id", existing.id)
      .select(OVERRIDE_COLUMNS)
      .single();

    if (error) {
      throw new CatalogServiceError("Gagal memperbarui override manual", {
        code: CATALOG_ERROR.CATALOG_WRITE_FAILED,
        status: 500,
        cause: error,
      });
    }
  } else {
    const { error } = await supabaseClient
      .from("catalog_offer_overrides")
      .insert({
        offer_id: resolved.offerId,
        platform_id: resolved.platformId,
        ...values,
      })
      .select(OVERRIDE_COLUMNS)
      .single();

    if (error) {
      throw new CatalogServiceError("Gagal membuat override manual", {
        code: CATALOG_ERROR.CATALOG_WRITE_FAILED,
        status: 500,
        cause: error,
      });
    }
  }

  return getOfferOverride({ supabaseClient, offerId });
}

export async function releaseOfferOverride({
  supabaseClient,
  offerId,
  field = OVERRIDE_FIELD.ALL,
  reason = null,
  now = new Date(),
} = {}) {
  assertClient(supabaseClient);

  if (!Object.values(OVERRIDE_FIELD).includes(field)) {
    throw invalidInput("field harus 'price', 'availability', atau 'all'");
  }

  const resolved = await resolveOfferPlatform(supabaseClient, offerId);
  const existing = await loadOverrideRow(
    supabaseClient,
    resolved.offerId,
    resolved.platformId
  );

  if (!existing?.id) {
    return {
      released: false,
      offerId: resolved.offerId,
      platformId: resolved.platformId,
      override: null,
    };
  }

  const values = {};

  if (field === OVERRIDE_FIELD.PRICE || field === OVERRIDE_FIELD.ALL) {
    values.price_override_active = false;
    values.price_override_reason =
      optionalString(reason, "reason", { maxLength: 500 }) ??
      existing.price_override_reason ??
      "released_by_admin";
  }

  if (field === OVERRIDE_FIELD.AVAILABILITY || field === OVERRIDE_FIELD.ALL) {
    values.availability_override_active = false;
    values.availability_override_reason =
      optionalString(reason, "reason", { maxLength: 500 }) ??
      existing.availability_override_reason ??
      "released_by_admin";
  }

  values.updated_at = nowIso(now);

  const { error } = await supabaseClient
    .from("catalog_offer_overrides")
    .update(values)
    .eq("id", existing.id)
    .select(OVERRIDE_COLUMNS)
    .single();

  if (error) {
    throw new CatalogServiceError("Gagal melepas override manual", {
      code: CATALOG_ERROR.CATALOG_WRITE_FAILED,
      status: 500,
      cause: error,
    });
  }

  return {
    released: true,
    field,
    offerId: resolved.offerId,
    platformId: resolved.platformId,
    override: mapOfferOverride({
      ...existing,
      ...values,
    }),
  };
}

export { OVERRIDE_FIELD };

