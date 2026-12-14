import {
  Sprint3ServiceError,
  SPRINT3_ERROR,
  assertSprint3NoError,
} from "../sprint3/errors.js";
import {
  isPlainObject,
  requiredString,
  requiredUuid,
} from "../catalog/validation.js";
import {
  diceCoefficient,
  normalizeText,
  tokenSimilarity,
} from "../catalog/import/duplicates.js";
import { pickLatestRecord } from "../catalog/mappers.js";
import { resolvePlatform } from "../catalog/platforms.js";

const SUGGESTION_THRESHOLD = 0.6;

const OFFER_MAPPING_SELECT = [
  "id",
  "product_id",
  "platform_id",
  "external_product_id",
  "product_url",
  "is_active",
  "platforms(id,code,name)",
].join(",");

const OFFER_WITH_HISTORY_SELECT = [
  "id",
  "product_id",
  "platform_id",
  "external_product_id",
  "product_url",
  "is_active",
  "platforms(id,code,name)",
  "platform_offer_prices(id,price,currency,source_type,source_reference,recorded_at)",
  "platform_offer_availability(id,status,source_type,recorded_at)",
].join(",");

function assertClient(supabaseClient) {
  if (!supabaseClient || typeof supabaseClient.from !== "function") {
    throw new Sprint3ServiceError("Supabase client tidak tersedia", {
      code: SPRINT3_ERROR.FETCH_FAILED,
      status: 500,
    });
  }
}

function requireBodyObject(body) {
  if (!isPlainObject(body)) {
    throw new Sprint3ServiceError("Body request harus berupa object", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return body;
}

function mapPlatform(row) {
  const platform = Array.isArray(row.platforms)
    ? row.platforms[0] ?? null
    : row.platforms ?? null;

  if (!platform) {
    return null;
  }

  return {
    id: platform.id,
    code: platform.code,
    name: platform.name,
  };
}

function mapCandidateOffer(row) {
  return {
    id: row.id,
    platform: mapPlatform(row),
    externalProductId: row.external_product_id ?? null,
    productUrl: row.product_url ?? null,
  };
}

function collectOffersByProduct(rows) {
  const byProduct = new Map();

  for (const row of rows ?? []) {
    if (!byProduct.has(row.product_id)) {
      byProduct.set(row.product_id, []);
    }

    byProduct.get(row.product_id).push(row);
  }

  return byProduct;
}

async function loadProduct(supabaseClient, productId) {
  const { data, error } = await supabaseClient
    .from("products")
    .select("id,restaurant_id,name,is_active")
    .eq("id", productId)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal membaca produk",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  if (!data) {
    throw new Sprint3ServiceError("Produk tidak ditemukan", {
      code: SPRINT3_ERROR.NOT_FOUND,
      status: 404,
    });
  }

  return data;
}

export async function listMappingSuggestions({
  supabaseClient,
  productId,
  platform,
}) {
  assertClient(supabaseClient);

  const targetId = requiredUuid(productId, "id");
  const target = await loadProduct(supabaseClient, targetId);
  const platformFilter = platform
    ? await resolvePlatform(supabaseClient, platform)
    : null;

  if (platform && !platformFilter) {
    throw new Sprint3ServiceError("Platform tidak ditemukan", {
      code: SPRINT3_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }

  const { data: candidateProducts, error: candidateError } =
    await supabaseClient
      .from("products")
      .select("id,restaurant_id,name,is_active")
      .eq("restaurant_id", target.restaurant_id)
      .neq("id", target.id)
      .eq("is_active", true);

  assertSprint3NoError(candidateError, {
    message: "Gagal membaca kandidat produk",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  const candidates = candidateProducts ?? [];
  const productIds = [
    target.id,
    ...candidates.map((candidate) => candidate.id),
  ];
  const { data: offerRows, error: offerError } = await supabaseClient
    .from("platform_offers")
    .select(OFFER_MAPPING_SELECT)
    .in("product_id", productIds)
    .eq("is_active", true);

  assertSprint3NoError(offerError, {
    message: "Gagal membaca penawaran platform",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  const offersByProduct = collectOffersByProduct(offerRows);
  const targetPlatforms = new Set(
    (offersByProduct.get(target.id) ?? [])
      .map((offer) => mapPlatform(offer)?.code)
      .filter(Boolean)
  );
  const targetName = normalizeText(target.name);
  const suggestions = [];

  for (const candidate of candidates) {
    const offers = (offersByProduct.get(candidate.id) ?? []).filter(
      (offer) => {
        const platformRow = mapPlatform(offer);

        if (!platformRow) {
          return false;
        }

        if (platformFilter && platformRow.code !== platformFilter.code) {
          return false;
        }

        return !targetPlatforms.has(platformRow.code);
      }
    );

    if (offers.length === 0) {
      continue;
    }

    const candidateName = normalizeText(candidate.name);
    const nameScore = Math.max(
      diceCoefficient(targetName, candidateName),
      tokenSimilarity(targetName, candidateName)
    );
    const isExact = targetName === candidateName;
    const score = isExact ? 1 : nameScore;

    if (score < SUGGESTION_THRESHOLD) {
      continue;
    }

    suggestions.push({
      candidateProductId: candidate.id,
      name: candidate.name,
      restaurantId: candidate.restaurant_id,
      score: Math.round(score * 100) / 100,
      reason: isExact
        ? "nama produk identik pada restoran yang sama"
        : "nama produk mirip pada restoran yang sama",
      platformOffers: offers.map(mapCandidateOffer),
    });
  }

  suggestions.sort((left, right) => right.score - left.score);

  return {
    product: {
      id: target.id,
      name: target.name,
      restaurantId: target.restaurant_id,
    },
    platformFilter: platformFilter?.code ?? null,
    threshold: SUGGESTION_THRESHOLD,
    total: suggestions.length,
    candidates: suggestions.slice(0, 5),
  };
}

async function loadMappingProduct(supabaseClient, productId, field) {
  const product = await loadProduct(
    supabaseClient,
    requiredUuid(productId, field)
  );

  if (!product.is_active) {
    throw new Sprint3ServiceError("Produk sumber/tujuan tidak aktif", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return product;
}

async function findOffer(supabaseClient, { productId, platformId, withHistory }) {
  const { data, error } = await supabaseClient
    .from("platform_offers")
    .select(
      withHistory ? OFFER_WITH_HISTORY_SELECT : OFFER_MAPPING_SELECT
    )
    .eq("product_id", productId)
    .eq("platform_id", platformId)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal membaca penawaran platform",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return data ?? null;
}

async function copyLatestOfferState({
  supabaseClient,
  sourceOffer,
  targetOfferId,
}) {
  const latestPrice = pickLatestRecord(sourceOffer.platform_offer_prices);
  const latestAvailability = pickLatestRecord(
    sourceOffer.platform_offer_availability
  );

  if (latestPrice) {
    const { error } = await supabaseClient
      .from("platform_offer_prices")
      .insert({
        offer_id: targetOfferId,
        price: latestPrice.price,
        currency: latestPrice.currency ?? "IDR",
        source_type: latestPrice.source_type ?? "mapping",
        source_reference:
          latestPrice.source_reference ?? `mapping:${sourceOffer.id}`,
        recorded_at: latestPrice.recorded_at ?? new Date().toISOString(),
      });

    assertSprint3NoError(error, {
      message: "Gagal menyalin harga penawaran",
      code: SPRINT3_ERROR.WRITE_FAILED,
    });
  }

  if (latestAvailability) {
    const { error } = await supabaseClient
      .from("platform_offer_availability")
      .insert({
        offer_id: targetOfferId,
        status: latestAvailability.status,
        source_type: latestAvailability.source_type ?? "mapping",
        recorded_at:
          latestAvailability.recorded_at ?? new Date().toISOString(),
      });

    assertSprint3NoError(error, {
      message: "Gagal menyalin ketersediaan penawaran",
      code: SPRINT3_ERROR.WRITE_FAILED,
    });
  }

  return {
    price: Boolean(latestPrice),
    availability: Boolean(latestAvailability),
  };
}

export async function confirmProductMapping({
  supabaseClient,
  productId,
  body,
}) {
  assertClient(supabaseClient);

  const payload = requireBodyObject(body);
  const target = await loadMappingProduct(
    supabaseClient,
    productId,
    "productId"
  );
  const source = await loadMappingProduct(
    supabaseClient,
    payload.sourceProductId,
    "sourceProductId"
  );

  if (source.id === target.id) {
    throw new Sprint3ServiceError(
      "Produk sumber dan tujuan tidak boleh sama",
      {
        code: SPRINT3_ERROR.INVALID_INPUT,
        status: 400,
      }
    );
  }

  if (source.restaurant_id !== target.restaurant_id) {
    throw new Sprint3ServiceError(
      "Mapping hanya diizinkan untuk produk dari restoran yang sama",
      {
        code: SPRINT3_ERROR.INVALID_INPUT,
        status: 400,
      }
    );
  }

  const platformIdentifier =
    payload.platformCode ?? payload.platform;
  const platform = await resolvePlatform(
    supabaseClient,
    requiredString(platformIdentifier, "platformCode", {
      maxLength: 40,
    })
  );

  if (!platform) {
    throw new Sprint3ServiceError("Platform tidak ditemukan", {
      code: SPRINT3_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }

  const sourceOffer = await findOffer(supabaseClient, {
    productId: source.id,
    platformId: platform.id,
    withHistory: true,
  });

  if (!sourceOffer || !sourceOffer.is_active) {
    throw new Sprint3ServiceError(
      "Penawaran platform aktif pada produk sumber tidak ditemukan",
      {
        code: SPRINT3_ERROR.OFFER_NOT_FOUND,
        status: 404,
      }
    );
  }

  const existingTargetOffer = await findOffer(supabaseClient, {
    productId: target.id,
    platformId: platform.id,
    withHistory: false,
  });

  if (existingTargetOffer?.is_active) {
    throw new Sprint3ServiceError(
      "Produk tujuan sudah memiliki penawaran aktif pada platform ini",
      {
        code: "OFFER_EXISTS",
        status: 409,
      }
    );
  }

  const now = new Date().toISOString();
  let targetOffer;

  if (existingTargetOffer) {
    const { data, error } = await supabaseClient
      .from("platform_offers")
      .update({
        external_product_id: sourceOffer.external_product_id ?? null,
        product_url: sourceOffer.product_url ?? null,
        is_active: true,
        updated_at: now,
      })
      .eq("id", existingTargetOffer.id)
      .select(
        "id,product_id,platform_id,external_product_id,product_url,is_active"
      )
      .maybeSingle();

    assertSprint3NoError(error, {
      message: "Gagal mengaktifkan penawaran produk tujuan",
      code: SPRINT3_ERROR.WRITE_FAILED,
    });

    targetOffer = data;
  } else {
    const { data, error } = await supabaseClient
      .from("platform_offers")
      .insert({
        product_id: target.id,
        platform_id: platform.id,
        external_product_id: sourceOffer.external_product_id ?? null,
        product_url: sourceOffer.product_url ?? null,
        is_active: true,
      })
      .select(
        "id,product_id,platform_id,external_product_id,product_url,is_active"
      )
      .maybeSingle();

    assertSprint3NoError(error, {
      message: "Gagal membuat penawaran produk tujuan",
      code: SPRINT3_ERROR.WRITE_FAILED,
    });

    targetOffer = data;
  }

  if (!targetOffer) {
    throw new Sprint3ServiceError(
      "Penawaran produk tujuan tidak dapat dibuat",
      {
        code: SPRINT3_ERROR.WRITE_FAILED,
        status: 500,
      }
    );
  }

  const copied = await copyLatestOfferState({
    supabaseClient,
    sourceOffer,
    targetOfferId: targetOffer.id,
  });

  const { error: deactivateError } = await supabaseClient
    .from("platform_offers")
    .update({ is_active: false, updated_at: now })
    .eq("id", sourceOffer.id);

  assertSprint3NoError(deactivateError, {
    message: "Gagal menonaktifkan penawaran produk sumber",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });

  const { data: remainingOffers, error: remainingError } =
    await supabaseClient
      .from("platform_offers")
      .select("id")
      .eq("product_id", source.id)
      .eq("is_active", true)
      .limit(1);

  assertSprint3NoError(remainingError, {
    message: "Gagal memeriksa penawaran produk sumber",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  let sourceProductDeactivated = false;

  if ((remainingOffers ?? []).length === 0) {
    const { error: productDeactivateError } = await supabaseClient
      .from("products")
      .update({ is_active: false, updated_at: now })
      .eq("id", source.id);

    assertSprint3NoError(productDeactivateError, {
      message: "Gagal menonaktifkan produk sumber",
      code: SPRINT3_ERROR.WRITE_FAILED,
    });

    sourceProductDeactivated = true;
  }

  return {
    targetProductId: target.id,
    sourceProductId: source.id,
    platform,
    targetOffer: {
      id: targetOffer.id,
      externalProductId: targetOffer.external_product_id ?? null,
      productUrl: targetOffer.product_url ?? null,
      isActive: Boolean(targetOffer.is_active),
    },
    sourceOfferDeactivated: true,
    sourceProductDeactivated,
    copied,
    variantDataMoved: false,
    note:
      "Mapping menyalin harga dan ketersediaan terbaru. Data varian platform tidak digabung otomatis.",
  };
}
