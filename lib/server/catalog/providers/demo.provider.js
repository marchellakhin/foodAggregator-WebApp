import {
  PROVIDER_CODE,
  assertProvider,
  normalizeSnapshot,
} from "./provider.js";

export const DEMO_SYNC_INTERVAL_HOURS = 3;

export function getSyncPeriodStart(now = new Date()) {
  return getSyncPeriod(now).periodStart;
}

export function getSyncPeriod(now = new Date()) {
  const current = now instanceof Date ? new Date(now) : new Date(now);

  if (Number.isNaN(current.getTime())) {
    throw new TypeError("now harus berupa tanggal yang valid");
  }

  const intervalMs = DEMO_SYNC_INTERVAL_HOURS * 60 * 60 * 1000;
  const periodStartMs = Math.floor(current.getTime() / intervalMs) * intervalMs;

  return {
    periodStart: new Date(periodStartMs),
    periodEnd: new Date(periodStartMs + intervalMs),
    intervalHours: DEMO_SYNC_INTERVAL_HOURS,
  };
}

function hashString(value) {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

function deterministicAvailability(seed) {
  const bucket = seed % 12;

  if (bucket === 0) {
    return "unavailable";
  }

  if (bucket === 1) {
    return "unknown";
  }

  return "available";
}

function deterministicPrice(seed, offerId) {
  const baseSeed = hashString(String(offerId));
  const basePrice = 15000 + (baseSeed % 50000);
  const deltaPercent = ((seed >>> 8) % 17) - 8;
  const varied = basePrice * (1 + deltaPercent / 100);
  const rounded = Math.round(varied / 100) * 100;

  return Math.max(1000, rounded);
}

export class DemoProvider {
  constructor({ code = PROVIDER_CODE.DEMO } = {}) {
    this.code = code;
    assertProvider(this);
  }

  async fetchOfferSnapshot({
    offer,
    platform,
    now = new Date(),
  } = {}) {
    if (!offer?.id || !platform?.code) {
      return null;
    }

    const { periodStart } = getSyncPeriod(now);
    const seed = hashString(
      `${offer.id}|${platform.code}|${periodStart.toISOString()}`
    );
    const sourceReference = `demo:${periodStart.toISOString()}`;

    return normalizeSnapshot(
      {
        recordedAt: periodStart.toISOString(),
        price: {
          price: deterministicPrice(seed, offer.id),
          currency: "IDR",
          sourceType: PROVIDER_CODE.DEMO,
          sourceReference,
        },
        availability: {
          status: deterministicAvailability(seed >>> 16),
          sourceType: PROVIDER_CODE.DEMO,
        },
      },
      { sourceType: PROVIDER_CODE.DEMO, now }
    );
  }
}
