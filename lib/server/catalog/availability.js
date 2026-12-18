import { pickLatestRecord } from "./mappers.js";
import { AVAILABILITY_STATUSES } from "./price-sync.service.js";

export const AVAILABILITY_VISIBILITY = Object.freeze({
  VISIBLE: "visible",
  HIDDEN: "hidden",
  UNKNOWN: "unknown",
});

export function normalizeAvailabilityStatus(value) {
  if (typeof value !== "string") {
    return "unknown";
  }

  const normalized = value.trim().toLowerCase();
  return AVAILABILITY_STATUSES.includes(normalized) ? normalized : "unknown";
}

function latestStatus(offer) {
  const latest =
    offer?.latestAvailability?.status !== undefined
      ? offer.latestAvailability
      : pickLatestRecord(offer?.platform_offer_availability);

  return normalizeAvailabilityStatus(latest?.status);
}

export function summarizeOfferAvailability(offers = []) {
  const activeOffers = (offers ?? []).filter(
    (offer) => offer?.is_active !== false && offer?.isActive !== false
  );
  const platforms = activeOffers.map((offer) => ({
    platformId:
      offer?.platform_id ?? offer?.platformId ?? offer?.platforms?.id ?? null,
    platformCode:
      offer?.platforms?.code ?? offer?.platformCode ?? offer?.code ?? null,
    platformName:
      offer?.platforms?.name ?? offer?.platformName ?? offer?.name ?? null,
    status: latestStatus(offer),
  }));
  const available = platforms.filter((item) => item.status === "available");
  const unavailable = platforms.filter((item) => item.status === "unavailable");
  const unknown = platforms.filter((item) => item.status === "unknown");
  const isVisible = platforms.length === 0 || available.length > 0 || unknown.length > 0;

  return {
    isVisible,
    visibility:
      platforms.length === 0
        ? AVAILABILITY_VISIBILITY.UNKNOWN
        : isVisible
          ? AVAILABILITY_VISIBILITY.VISIBLE
          : AVAILABILITY_VISIBILITY.HIDDEN,
    platformCount: platforms.length,
    availableCount: available.length,
    unavailableCount: unavailable.length,
    unknownCount: unknown.length,
    platforms,
  };
}

export function shouldHideProduct(offers = []) {
  return summarizeOfferAvailability(offers).isVisible === false;
}
