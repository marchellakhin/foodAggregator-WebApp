import { getProductById } from "../catalog/catalog.service.js";
import {
  isPlainObject,
  optionalString,
  requiredString,
  requiredUuid,
} from "../catalog/validation.js";
import { toNumber } from "../catalog/mappers.js";
import {
  Sprint3ServiceError,
  SPRINT3_ERROR,
  assertSprint3NoError,
} from "../sprint3/errors.js";
import {
  optionalTextArray,
  toNullableCoordinate,
} from "../sprint3/validation.js";
import {
  ADDRESS_COLUMNS,
  mapAddressRow,
} from "../sprint3/address.service.js";
import {
  calculateVoucher,
  resolveVoucherForEstimate,
} from "../sprint3/voucher.service.js";

const COMPARISON_PLATFORMS = [
  { code: "gofood", name: "GoFood" },
  { code: "grabfood", name: "GrabFood" },
];

const VARIANT_PRICE_COLUMNS = [
  "id",
  "offer_id",
  "variant_option_id",
  "additional_price",
  "currency",
  "source_type",
  "source_reference",
  "recorded_at",
].join(",");

const VARIANT_AVAILABILITY_COLUMNS = [
  "id",
  "offer_id",
  "variant_option_id",
  "status",
  "source_type",
  "recorded_at",
].join(",");

const PLATFORM_FEE_COLUMNS = [
  "id",
  "code",
  "shipping_fee",
  "service_fee",
  "default_voucher_code",
].join(",");

const COMPARISON_BASIS_WITH_FEES = "menu_variant_voucher_and_platform_fees";
const COMPARISON_BASIS_WITHOUT_FEES = "menu_and_voucher_only";
const TOTAL_BASIS_WITH_FEES = "menu_variant_after_voucher_with_fees";
const TOTAL_BASIS_WITHOUT_FEES = "menu_variant_after_voucher_only";

function normalizeOptionalVoucherCode(value) {
  if (typeof value !== "string") {
    return null;
  }

  const code = value.trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9_-]{1,63}$/.test(code) ? code : null;
}

function isUndefinedColumn(error) {
  return error?.code === "42703";
}

async function fetchPlatformFeeConfigs({ supabaseClient, platformIds }) {
  if (platformIds.length === 0) {
    return new Map();
  }

  let { data, error } = await supabaseClient
    .from("platforms")
    .select(PLATFORM_FEE_COLUMNS)
    .in("id", platformIds);

  if (error && isUndefinedColumn(error)) {
    const fallback = await supabaseClient
      .from("platforms")
      .select("id,code")
      .in("id", platformIds);
    data = fallback.data;
    error = fallback.error;
  }

  assertSprint3NoError(error, {
    message: "Gagal membaca konfigurasi biaya platform",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return new Map(
    (data ?? []).map((row) => {
      const shippingFee = toNumber(row.shipping_fee, null);
      const serviceFee = toNumber(row.service_fee, null);
      const feesValid =
        shippingFee !== null &&
        serviceFee !== null &&
        shippingFee >= 0 &&
        serviceFee >= 0;

      return [
        row.code,
        {
          shippingFee: feesValid ? roundMoney(shippingFee) : null,
          serviceFee: feesValid ? roundMoney(serviceFee) : null,
          defaultVoucherCode: normalizeOptionalVoucherCode(
            row.default_voucher_code
          ),
        },
      ];
    })
  );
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

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

function roundTime(value) {
  return Date.parse(value) || 0;
}

function getVoucherCode(voucherCodes, platformCode) {
  if (!voucherCodes) {
    return null;
  }

  return voucherCodes[platformCode] ?? voucherCodes[platformCode.toLowerCase()] ?? null;
}

function parseVoucherCodes(value) {
  if (value === undefined || value === null) {
    return {};
  }

  if (!isPlainObject(value)) {
    throw new Sprint3ServiceError("voucherCodes harus berupa object", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  const result = {};

  for (const [platformCode, code] of Object.entries(value)) {
    if (code === undefined || code === null || code === "") {
      continue;
    }

    result[platformCode.trim().toLowerCase()] = requiredString(
      code,
      `voucherCodes.${platformCode}`,
      { maxLength: 64 }
    );
  }

  return result;
}

function parseVariantOptionIds(value) {
  const values = optionalTextArray(value, "variantOptionIds", {
    maxItems: 30,
  });

  return [
    ...new Set(
      values.map((item, index) =>
        requiredUuid(item, `variantOptionIds[${index}]`)
      )
    ),
  ];
}

function parseManualAddress(value) {
  if (!isPlainObject(value)) {
    throw new Sprint3ServiceError("address harus berupa object", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return {
    source: "manual",
    stored: false,
    id: null,
    label: optionalString(value.label, "address.label", {
      maxLength: 60,
    }) ?? "Manual",
    recipientName: optionalString(
      value.recipientName,
      "address.recipientName",
      { maxLength: 120 }
    ),
    phone: optionalString(value.phone, "address.phone", {
      maxLength: 30,
    }),
    addressLine: requiredString(
      value.addressLine,
      "address.addressLine",
      { maxLength: 500 }
    ),
    city: requiredString(value.city, "address.city", {
      maxLength: 120,
    }),
    district: optionalString(value.district, "address.district", {
      maxLength: 120,
    }),
    postalCode: optionalString(value.postalCode, "address.postalCode", {
      maxLength: 12,
    }),
    latitude: toNullableCoordinate(
      value.latitude,
      "address.latitude",
      -90,
      90
    ),
    longitude: toNullableCoordinate(
      value.longitude,
      "address.longitude",
      -180,
      180
    ),
    notes: optionalString(value.notes, "address.notes", {
      maxLength: 500,
    }),
  };
}

async function resolveComparisonAddress({
  supabaseClient,
  user,
  body,
}) {
  if (
    body.addressId !== undefined &&
    body.addressId !== null &&
    body.address !== undefined &&
    body.address !== null
  ) {
    throw new Sprint3ServiceError(
      "Kirim addressId atau address, bukan keduanya",
      {
        code: SPRINT3_ERROR.INVALID_INPUT,
        status: 400,
      }
    );
  }

  if (body.addressId !== undefined && body.addressId !== null) {
    if (!user) {
      throw new Sprint3ServiceError("Autentikasi diperlukan untuk alamat tersimpan", {
        code: "UNAUTHENTICATED",
        status: 401,
      });
    }

    const addressId = requiredUuid(body.addressId, "addressId");
    const { data, error } = await supabaseClient
      .from("user_addresses")
      .select(ADDRESS_COLUMNS)
      .eq("id", addressId)
      .eq("user_id", user.id)
      .maybeSingle();

    assertSprint3NoError(error, {
      message: "Gagal membaca alamat",
      code: SPRINT3_ERROR.FETCH_FAILED,
    });

    if (!data) {
      throw new Sprint3ServiceError("Alamat tidak ditemukan", {
        code: SPRINT3_ERROR.ADDRESS_NOT_FOUND,
        status: 404,
      });
    }

    return {
      ...mapAddressRow(data),
      source: "saved",
      stored: true,
    };
  }

  if (body.address !== undefined && body.address !== null) {
    return parseManualAddress(body.address);
  }

  if (!user) {
    return null;
  }

  const { data, error } = await supabaseClient
    .from("user_addresses")
    .select(ADDRESS_COLUMNS)
    .eq("user_id", user.id)
    .eq("is_primary", true)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal membaca alamat utama",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  if (!data) {
    return null;
  }

  return {
    ...mapAddressRow(data),
    source: "saved_primary",
    stored: true,
  };
}

function validateVariantSelection(product, selectedIds) {
  const groups = product.variantGroups ?? [];
  const options = groups.flatMap((group) =>
    group.options.map((option) => ({
      ...option,
      groupId: group.id,
      groupName: group.name,
      minSelect: group.minSelect,
      maxSelect: group.maxSelect,
      groupRequired: group.isRequired,
    }))
  );
  const optionsById = new Map(options.map((option) => [option.id, option]));
  const unknown = selectedIds.filter((id) => !optionsById.has(id));

  if (unknown.length > 0) {
    throw new Sprint3ServiceError(
      "Terdapat opsi varian yang tidak valid",
      {
        code: SPRINT3_ERROR.INVALID_INPUT,
        status: 400,
        details: { variantOptionIds: unknown },
      }
    );
  }

  const selectedSet = new Set(selectedIds);
  const selected = selectedIds.map((id) => optionsById.get(id));

  for (const group of groups) {
    const selectedInGroup = group.options.filter((option) =>
      selectedSet.has(option.id)
    ).length;
    const minimum = group.isRequired ? Math.max(group.minSelect ?? 0, 1) : group.minSelect ?? 0;
    const maximum = group.maxSelect ?? 1;

    if (
      (group.isRequired && selectedInGroup === 0) ||
      (selectedInGroup > 0 &&
        (selectedInGroup < minimum || selectedInGroup > maximum))
    ) {
      throw new Sprint3ServiceError(
        `Pilihan varian ${group.name} tidak sesuai (${minimum}-${maximum})`,
        {
          code: SPRINT3_ERROR.INVALID_INPUT,
          status: 400,
          details: {
            variantGroupId: group.id,
            selected: selectedInGroup,
            minSelect: minimum,
            maxSelect: maximum,
          },
        }
      );
    }
  }

  return { options, selected };
}

async function fetchLatestVariantRecords({
  supabaseClient,
  table,
  columns,
  offerIds,
  optionIds,
}) {
  if (offerIds.length === 0 || optionIds.length === 0) {
    return new Map();
  }

  const { data, error } = await supabaseClient
    .from(table)
    .select(columns)
    .in("offer_id", offerIds)
    .in("variant_option_id", optionIds)
    .order("recorded_at", { ascending: false });

  assertSprint3NoError(error, {
    message:
      table === "platform_variant_prices"
        ? "Gagal membaca harga varian platform"
        : "Gagal membaca ketersediaan varian platform",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  const latest = new Map();

  for (const row of data ?? []) {
    const key = `${row.offer_id}:${row.variant_option_id}`;
    const current = latest.get(key);

    if (!current || roundTime(row.recorded_at) >= roundTime(current.recorded_at)) {
      latest.set(key, row);
    }
  }

  return latest;
}

function mapVariantAdjustments({
  selected,
  priceRecords,
  availabilityRecords,
  offerId,
}) {
  const adjustments = [];
  let adjustmentTotal = 0;

  for (const option of selected) {
    const availability =
      availabilityRecords.get(`${offerId}:${option.id}`) ?? null;

    if (availability && availability.status !== "available") {
      return {
        available: false,
        reason: "VARIANT_UNAVAILABLE",
        message: `Varian ${option.name} tidak tersedia di platform ini`,
        details: {
          variantOptionId: option.id,
          variantOptionName: option.name,
          status: availability.status,
        },
      };
    }

    const priceRecord =
      priceRecords.get(`${offerId}:${option.id}`) ?? null;
    const additionalPrice = priceRecord
      ? toNumber(priceRecord.additional_price, 0)
      : toNumber(option.additionalPrice, 0);

    adjustmentTotal += additionalPrice;
    adjustments.push({
      variantOptionId: option.id,
      variantOptionName: option.name,
      variantGroupId: option.groupId,
      variantGroupName: option.groupName,
      additionalPrice,
      source: priceRecord ? "platform_variant" : "product_variant",
      sourceType: priceRecord?.source_type ?? "product_default",
      recordedAt: priceRecord?.recorded_at ?? null,
    });
  }

  return {
    available: true,
    adjustments,
    adjustmentTotal: roundMoney(adjustmentTotal),
  };
}

export async function comparePlatformPrices({
  supabaseClient,
  user,
  body,
}) {
  const payload = requireBodyObject(body);
  const productId = requiredUuid(payload.productId, "productId");
  const selectedIds = parseVariantOptionIds(payload.variantOptionIds);
  const voucherCodes = parseVoucherCodes(payload.voucherCodes);
  const product = await getProductById({ supabaseClient, productId });
  const selection = validateVariantSelection(product, selectedIds);
  const address = await resolveComparisonAddress({
    supabaseClient,
    user,
    body: payload,
  });
  const offersByCode = new Map(
    (product.platformOffers ?? [])
      .filter((offer) => offer.platform?.code)
      .map((offer) => [offer.platform.code, offer])
  );
  const offerIds = [...offersByCode.values()].map((offer) => offer.id);
  const optionIds = selection.selected.map((option) => option.id);
  const platformIds = [
    ...new Set(
      [...offersByCode.values()]
        .map((offer) => offer.platform?.id)
        .filter((id) => id !== null && id !== undefined)
    ),
  ];

  const [variantPrices, variantAvailability, platformFeeConfigs] =
    await Promise.all([
      fetchLatestVariantRecords({
        supabaseClient,
        table: "platform_variant_prices",
        columns: VARIANT_PRICE_COLUMNS,
        offerIds,
        optionIds,
      }),
      fetchLatestVariantRecords({
        supabaseClient,
        table: "platform_variant_availability",
        columns: VARIANT_AVAILABILITY_COLUMNS,
        offerIds,
        optionIds,
      }),
      fetchPlatformFeeConfigs({ supabaseClient, platformIds }),
    ]);

  const now = new Date();
  const availablePlatforms = [];
  const unavailablePlatforms = [];

  for (const platform of COMPARISON_PLATFORMS) {
    const offer = offersByCode.get(platform.code);
    const platformMeta = offer?.platform
      ? { code: offer.platform.code, name: offer.platform.name }
      : platform;
    const feeConfig = platformFeeConfigs.get(platform.code) ?? null;

    if (!offer) {
      unavailablePlatforms.push({
        platform: platformMeta,
        availability: "unknown",
        reason: "OFFER_NOT_AVAILABLE",
        message: `Produk tidak tersedia di ${platformMeta.name}`,
        isEstimate: false,
      });
      continue;
    }

    const latestPrice = offer.latestPrice;
    const latestAvailability = offer.latestAvailability;

    if (!latestPrice || latestPrice.price === null) {
      unavailablePlatforms.push({
        platform: platformMeta,
        offerId: offer.id,
        availability: latestAvailability?.status ?? "unknown",
        availabilityUpdatedAt: latestAvailability?.recordedAt ?? null,
        priceUpdatedAt: null,
        reason: "PRICE_UNAVAILABLE",
        message: `Harga belum tersedia di ${platformMeta.name}`,
        isEstimate: false,
      });
      continue;
    }

    if (latestAvailability?.status !== "available") {
      unavailablePlatforms.push({
        platform: platformMeta,
        offerId: offer.id,
        availability: latestAvailability?.status ?? "unknown",
        availabilityUpdatedAt: latestAvailability?.recordedAt ?? null,
        priceUpdatedAt: latestPrice.recordedAt ?? null,
        reason:
          latestAvailability?.status === "unavailable"
            ? "UNAVAILABLE"
            : "AVAILABILITY_UNKNOWN",
        message: `Ketersediaan produk di ${platformMeta.name} belum dapat dipastikan`,
        isEstimate: false,
      });
      continue;
    }

    const variant = mapVariantAdjustments({
      selected: selection.selected,
      priceRecords: variantPrices,
      availabilityRecords: variantAvailability,
      offerId: offer.id,
    });

    if (!variant.available) {
      unavailablePlatforms.push({
        platform: platformMeta,
        offerId: offer.id,
        availability: "unavailable",
        availabilityUpdatedAt: latestAvailability?.recordedAt ?? null,
        priceUpdatedAt: latestPrice.recordedAt ?? null,
        reason: variant.reason,
        message: variant.message,
        details: variant.details,
        isEstimate: false,
      });
      continue;
    }

    const basePrice = toNumber(latestPrice.price, 0);
    const beforeDiscount = roundMoney(
      basePrice + variant.adjustmentTotal
    );
    const voucherCode =
      getVoucherCode(voucherCodes, platform.code) ??
      feeConfig?.defaultVoucherCode ??
      null;
    let voucherResult = null;

    if (voucherCode) {
      const voucher = await resolveVoucherForEstimate({
        supabaseClient,
        platformCode: platform.code,
        code: voucherCode,
      });

      voucherResult = calculateVoucher({
        voucher,
        subtotal: beforeDiscount,
        now,
      });
    }

    const discountAmount = voucherResult?.applied
      ? voucherResult.discountAmount
      : 0;
    const afterDiscount = roundMoney(beforeDiscount - discountAmount);
    const shippingFee = feeConfig?.shippingFee ?? null;
    const serviceFee = feeConfig?.serviceFee ?? null;
    const feesIncluded = shippingFee !== null && serviceFee !== null;
    const totalEstimate = feesIncluded
      ? roundMoney(afterDiscount + shippingFee + serviceFee)
      : afterDiscount;

    availablePlatforms.push({
      platform: platformMeta,
      offerId: offer.id,
      externalProductId: offer.externalProductId ?? null,
      productUrl: offer.productUrl ?? null,
      availability: "available",
      availabilityUpdatedAt: latestAvailability?.recordedAt ?? null,
      priceUpdatedAt: latestPrice.recordedAt ?? null,
      basePrice: roundMoney(basePrice),
      currency: latestPrice.currency ?? "IDR",
      variantAdjustments: variant.adjustments,
      variantAdjustment: variant.adjustmentTotal,
      priceBeforeDiscount: beforeDiscount,
      discountAmount,
      priceAfterDiscount: afterDiscount,
      voucher: voucherResult,
      shippingFee,
      serviceFee,
      totalEstimate,
      totalBasis: feesIncluded
        ? TOTAL_BASIS_WITH_FEES
        : TOTAL_BASIS_WITHOUT_FEES,
      feesIncluded,
      isEstimate: Boolean(voucherResult?.isEstimate) || feesIncluded,
    });
  }

  const cheapest =
    availablePlatforms.length === 0
      ? null
      : Math.min(
          ...availablePlatforms.map((platform) => platform.totalEstimate)
        );
  const cheapestPlatforms = [];

  for (const platform of availablePlatforms) {
    platform.isCheapest =
      cheapest !== null && platform.totalEstimate === cheapest;

    if (platform.isCheapest) {
      cheapestPlatforms.push(platform.platform.code);
    }
  }

  const feesAvailable =
    availablePlatforms.length > 0 &&
    availablePlatforms.every((platform) => platform.feesIncluded);
  const hasUnavailableFees = availablePlatforms.some(
    (platform) => !platform.feesIncluded
  );

  return {
    product: {
      id: product.id,
      name: product.name,
      restaurantId: product.restaurantId,
      restaurantName: product.restaurantName,
      restaurantSlug: product.restaurantSlug,
      imageUrl: product.imageUrl,
    },
    selection: {
      variantOptionIds: optionIds,
      options: selection.selected.map((option) => ({
        id: option.id,
        name: option.name,
        groupId: option.groupId,
        groupName: option.groupName,
        additionalPrice: toNumber(option.additionalPrice, 0),
      })),
    },
    address,
    platforms: availablePlatforms,
    unavailablePlatforms,
    cheapestPlatforms,
    comparisonBasis: feesAvailable
      ? COMPARISON_BASIS_WITH_FEES
      : COMPARISON_BASIS_WITHOUT_FEES,
    feesAvailable,
    comparedAt: now.toISOString(),
    message:
      availablePlatforms.length === 0
        ? "Produk dengan kombinasi varian terpilih tidak tersedia di GoFood maupun GrabFood."
        : hasUnavailableFees
          ? "Perbandingan mencakup harga menu, varian, dan estimasi voucher. Ongkir dan biaya layanan belum tersedia untuk sebagian platform."
          : "Perbandingan mencakup harga menu, varian, estimasi voucher, serta ongkir dan biaya layanan dummy.",
  };
}
