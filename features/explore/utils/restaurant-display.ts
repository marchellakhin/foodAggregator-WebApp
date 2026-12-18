import type {
  OpeningHoursDayKey,
  OpeningHoursInterval,
  WeeklyOpeningHours,
} from "../services/explore-service";

export const RATING_UNAVAILABLE = "Unavailable";

const CATEGORY_LABELS: Record<string, string> = {
  "Makanan Utama": "Main dishes",
  "Minuman & Kopi": "Drinks & coffee",
  "Camilan & Gorengan": "Snacks & fritters",
  "Roti & Dessert": "Bakery & desserts",
  "Burger & Pasta": "Burgers & pasta",
  "Sup & Berkuah": "Soups & broths",
};

export function displayCategory(category: string | null | undefined): string {
  if (!category) return "Main dishes";
  return CATEGORY_LABELS[category] ?? category;
}

const OPENING_DAY_KEYS: readonly OpeningHoursDayKey[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const OPENING_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function displayRating(rating: string | null | undefined): string {
  const trimmed = rating?.trim();
  return trimmed ? trimmed : RATING_UNAVAILABLE;
}

function parseOpeningHoursDay(value: unknown): OpeningHoursInterval[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const intervals: OpeningHoursInterval[] = [];

  for (const interval of value) {
    if (!interval || typeof interval !== "object") {
      return null;
    }

    const { open, close } = interval as Partial<OpeningHoursInterval>;
    if (
      typeof open !== "string" ||
      typeof close !== "string" ||
      !OPENING_TIME_PATTERN.test(open) ||
      !OPENING_TIME_PATTERN.test(close)
    ) {
      return null;
    }

    intervals.push({ open, close });
  }

  return intervals;
}

function formatOpeningHoursIntervals(
  intervals: OpeningHoursInterval[]
): string {
  return intervals
    .map(
      (interval) =>
        `${interval.open.replace(":", ".")} - ${interval.close.replace(":", ".")}`
    )
    .join(", ");
}

export function summarizeOpeningHours(
  openingHours: WeeklyOpeningHours | null | undefined
): string {
  if (
    !openingHours ||
    typeof openingHours !== "object" ||
    Array.isArray(openingHours)
  ) {
    return RATING_UNAVAILABLE;
  }

  let validDays = 0;
  const scheduleCounts = new Map<
    string,
    { intervals: OpeningHoursInterval[]; count: number }
  >();

  for (const day of OPENING_DAY_KEYS) {
    const intervals = parseOpeningHoursDay(openingHours[day]);
    if (intervals === null) {
      continue;
    }

    validDays += 1;
    if (intervals.length === 0) {
      continue;
    }

    const key = intervals
      .map((interval) => `${interval.open}-${interval.close}`)
      .join("|");
    const existing = scheduleCounts.get(key);

    if (existing) {
      existing.count += 1;
    } else {
      scheduleCounts.set(key, { intervals, count: 1 });
    }
  }

  if (validDays === 0) {
    return RATING_UNAVAILABLE;
  }

  let mostCommon: { intervals: OpeningHoursInterval[]; count: number } | null =
    null;

  for (const schedule of scheduleCounts.values()) {
    if (!mostCommon || schedule.count > mostCommon.count) {
      mostCommon = schedule;
    }
  }

  if (!mostCommon) {
    return "Closed";
  }

  return formatOpeningHoursIntervals(mostCommon.intervals);
}
