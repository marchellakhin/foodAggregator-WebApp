const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export class PromotionFeedServiceError extends Error {
  constructor(message, {
    code = "PROMOTION_FEED_ERROR",
    status = 500,
    cause,
  } = {}) {
    super(message, { cause });
    this.name = "PromotionFeedServiceError";
    this.code = code;
    this.status = status;
  }
}

function fail(message, code, status = 500, cause) {
  throw new PromotionFeedServiceError(message, { code, status, cause });
}

function assertClient(client) {
  if (!client || typeof client.rpc !== "function") {
    fail(
      "Supabase server client tidak tersedia",
      "DATABASE_CLIENT_UNAVAILABLE",
      500
    );
  }
}

function validateLimit(limit) {
  const normalized = limit ?? DEFAULT_LIMIT;
  if (!Number.isSafeInteger(normalized) || normalized < 1 || normalized > MAX_LIMIT) {
    fail(
      `Parameter limit harus berupa integer 1-${MAX_LIMIT}`,
      "INVALID_PROMOTION_FEED_LIMIT",
      400
    );
  }
  return normalized;
}

function requiredString(value, fieldName) {
  if (typeof value !== "string" || value.trim() === "") {
    fail(
      `Data promotion feed tidak memiliki ${fieldName} yang valid`,
      "INVALID_PROMOTION_FEED_RESPONSE",
      500
    );
  }
  return value.trim();
}

function nullableString(value) {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : null;
}

function requiredIsoDate(value, fieldName) {
  const normalized = requiredString(value, fieldName);
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    fail(
      `Data promotion feed memiliki ${fieldName} yang tidak valid`,
      "INVALID_PROMOTION_FEED_RESPONSE",
      500
    );
  }
  return parsed.toISOString();
}

function mapPromotionFeedRow(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    fail(
      "Database mengembalikan baris promotion feed yang tidak valid",
      "INVALID_PROMOTION_FEED_RESPONSE",
      500
    );
  }

  const startsAt = requiredIsoDate(row.starts_at, "starts_at");
  const endsAt = requiredIsoDate(row.ends_at, "ends_at");
  if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
    fail(
      "Data promotion feed memiliki periode yang tidak valid",
      "INVALID_PROMOTION_FEED_RESPONSE",
      500
    );
  }

  return {
    id: requiredString(row.promotion_id, "promotion ID"),
    title: requiredString(row.promotion_title, "promotion title"),
    description: nullableString(row.promotion_description),
    startsAt,
    endsAt,
    restaurant: {
      id: requiredString(row.restaurant_id, "restaurant ID"),
      slug: requiredString(row.restaurant_slug, "restaurant slug"),
      name: requiredString(row.restaurant_name, "restaurant name"),
      description: nullableString(row.restaurant_description),
      address: nullableString(row.restaurant_address),
      imageUrl: nullableString(row.restaurant_image_url),
    },
  };
}

/**
 * Returns only currently active, on-time-paid promotions from the public-safe
 * database RPC. The database owns the payment/date filtering and row limit.
 */
export async function getActivePromotionFeed(
  supabaseClient,
  { limit } = {}
) {
  assertClient(supabaseClient);
  const normalizedLimit = validateLimit(limit);

  let response;
  try {
    response = await supabaseClient.rpc("get_active_promotion_feed", {
      p_limit: normalizedLimit,
    });
  } catch (cause) {
    fail(
      "Gagal mengambil promotion feed",
      "PROMOTION_FEED_QUERY_FAILED",
      503,
      cause
    );
  }

  if (response?.error) {
    fail(
      "Database gagal mengambil promotion feed",
      "PROMOTION_FEED_QUERY_FAILED",
      503,
      response.error
    );
  }

  if (!Array.isArray(response?.data)) {
    fail(
      "Database mengembalikan promotion feed yang tidak valid",
      "INVALID_PROMOTION_FEED_RESPONSE",
      503
    );
  }

  return response.data.map(mapPromotionFeedRow);
}

export const PROMOTION_FEED_DEFAULTS = Object.freeze({
  limit: DEFAULT_LIMIT,
  maxLimit: MAX_LIMIT,
});
