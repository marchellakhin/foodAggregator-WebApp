export function toNumber(value, fallback = null) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function compareRecordedAtDesc(a, b) {
  const timeA = Date.parse(a?.recorded_at ?? "") || 0;
  const timeB = Date.parse(b?.recorded_at ?? "") || 0;

  if (timeA !== timeB) {
    return timeB - timeA;
  }

  return String(b?.id ?? "").localeCompare(String(a?.id ?? ""));
}

export function pickLatestRecord(records) {
  if (!Array.isArray(records) || records.length === 0) {
    return null;
  }

  return [...records].sort(compareRecordedAtDesc)[0];
}

export function mapCategoryRow(row) {
  const item = {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
  };

  if (row.is_active !== undefined) {
    item.isActive = Boolean(row.is_active);
  }

  return item;
}

export function mapRestaurantRow(row, { includeTimestamps = false } = {}) {
  const item = {
    id: row.id,
    slug: row.slug ?? null,
    name: row.name,
    description: row.description ?? null,
    address: row.address ?? null,
    imageUrl: row.image_url ?? null,
    isActive: Boolean(row.is_active),
  };

  if (row.is_verified !== undefined) {
    item.isVerified = Boolean(row.is_verified);
  }

  if (includeTimestamps) {
    item.createdAt = row.created_at ?? null;
    item.updatedAt = row.updated_at ?? null;
  }

  return item;
}

export function mapProductRow(row, { includeTimestamps = false } = {}) {
  const item = {
    id: row.id,
    restaurantId: row.restaurant_id,
    categoryId: row.category_id ?? null,
    name: row.name,
    description: row.description ?? null,
    imageUrl: row.image_url ?? null,
    isActive: Boolean(row.is_active),
  };

  if (includeTimestamps) {
    item.createdAt = row.created_at ?? null;
    item.updatedAt = row.updated_at ?? null;
  }

  return item;
}

export function mapPriceRow(row) {
  if (!row) {
    return null;
  }

  return {
    price: toNumber(row.price, null),
    currency: row.currency ?? "IDR",
    recordedAt: row.recorded_at ?? null,
    sourceType: row.source_type ?? "manual",
  };
}

export function mapAvailabilityRow(row) {
  if (!row) {
    return null;
  }

  return {
    status: row.status ?? "unknown",
    recordedAt: row.recorded_at ?? null,
    sourceType: row.source_type ?? "manual",
  };
}

export function mapPlatform(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    code: row.code,
    name: row.name,
  };
}

export function mapOfferRow(row, { includeHistory = false } = {}) {
  const latestPrice = pickLatestRecord(row.platform_offer_prices);
  const latestAvailability = pickLatestRecord(row.platform_offer_availability);

  const item = {
    id: row.id,
    platform: mapPlatform(row.platforms),
    externalProductId: row.external_product_id ?? null,
    productUrl: row.product_url ?? null,
    isActive: Boolean(row.is_active),
    latestPrice: mapPriceRow(latestPrice),
    latestAvailability: mapAvailabilityRow(latestAvailability),
  };

  if (includeHistory) {
    item.priceHistory = (row.platform_offer_prices ?? [])
      .slice()
      .sort(compareRecordedAtDesc)
      .map((priceRow) => ({
        id: priceRow.id,
        price: toNumber(priceRow.price, null),
        currency: priceRow.currency ?? "IDR",
        sourceType: priceRow.source_type ?? "manual",
        sourceReference: priceRow.source_reference ?? null,
        recordedAt: priceRow.recorded_at ?? null,
      }));

    item.availabilityHistory = (row.platform_offer_availability ?? [])
      .slice()
      .sort(compareRecordedAtDesc)
      .map((availabilityRow) => ({
        id: availabilityRow.id,
        status: availabilityRow.status ?? "unknown",
        sourceType: availabilityRow.source_type ?? "manual",
        recordedAt: availabilityRow.recorded_at ?? null,
      }));
  }

  return item;
}

export function mapVariantGroup(row, options = []) {
  const item = {
    id: row.id,
    name: row.name,
    isRequired: Boolean(row.is_required),
    minSelect: row.min_select,
    maxSelect: row.max_select,
    options: options.map((option) => ({
      id: option.id,
      name: option.name,
      additionalPrice: toNumber(option.additional_price, 0),
      isActive:
        option.is_active === undefined ? true : Boolean(option.is_active),
    })),
  };

  if (row.is_active !== undefined) {
    item.isActive = Boolean(row.is_active);
  }

  return item;
}

export function buildProductPlatformSummary(offers) {
  return (offers ?? [])
    .filter((offer) => offer.is_active !== false)
    .map((offer) => {
      const latestPrice = pickLatestRecord(offer.platform_offer_prices);
      const latestAvailability = pickLatestRecord(offer.platform_offer_availability);

      return {
        code: offer.platforms?.code ?? null,
        name: offer.platforms?.name ?? null,
        price: toNumber(latestPrice?.price, null),
        currency: latestPrice?.currency ?? "IDR",
        availability: latestAvailability?.status ?? "unknown",
      };
    })
    .sort((a, b) => String(a.code ?? "").localeCompare(String(b.code ?? "")));
}
