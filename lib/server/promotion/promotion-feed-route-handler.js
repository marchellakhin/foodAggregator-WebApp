import {
  getActivePromotionFeed,
  PromotionFeedServiceError,
  PROMOTION_FEED_DEFAULTS,
} from "./promotion-feed.service.js";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function parseLimit(request) {
  const rawValue = new URL(request.url).searchParams.get("limit");
  if (rawValue === null) return undefined;
  if (!/^\d+$/.test(rawValue)) return Number.NaN;
  return Number(rawValue);
}

/**
 * GET /api/promotions?limit=20
 * Public endpoint for the Explore promotion section.
 */
export async function handleGetPromotionFeed(
  request,
  {
    createClientImpl = null,
    getActivePromotionFeedImpl = getActivePromotionFeed,
  } = {}
) {
  try {
    const limit = parseLimit(request);
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1 || limit > PROMOTION_FEED_DEFAULTS.maxLimit)) {
      throw new PromotionFeedServiceError(
        `Parameter limit harus berupa integer 1-${PROMOTION_FEED_DEFAULTS.maxLimit}`,
        { code: "INVALID_PROMOTION_FEED_LIMIT", status: 400 }
      );
    }

    let supabaseClient;

    if (createClientImpl) {
      supabaseClient = await createClientImpl();
    } else {
      const { createClient } = await import("../../supabase/server.js");
      supabaseClient = await createClient();
    }

    const items = await getActivePromotionFeedImpl(supabaseClient, { limit });
    const normalizedLimit = limit ?? PROMOTION_FEED_DEFAULTS.limit;

    return jsonResponse({
      data: {
        items,
        count: items.length,
        limit: normalizedLimit,
      },
    });
  } catch (error) {
    if (error instanceof PromotionFeedServiceError) {
      return jsonResponse({
        error: {
          code: error.code,
          message: error.message,
        },
      }, error.status);
    }

    console.error("P3 promotion feed request failed", error);
    return jsonResponse({
      error: {
        code: "INTERNAL_ERROR",
        message: "Terjadi kesalahan saat mengambil promosi aktif",
      },
    }, 500);
  }
}
