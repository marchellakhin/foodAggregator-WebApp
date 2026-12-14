import {
  Sprint3ServiceError,
  SPRINT3_ERROR,
  assertSprint3NoError,
} from "../sprint3/errors.js";
import {
  isPlainObject,
  optionalBoolean,
  optionalString,
  requiredString,
  requiredUuid,
} from "../catalog/validation.js";
import {
  hasOwnProperty,
  toNullableCoordinate,
} from "./validation.js";

export const ADDRESS_COLUMNS = [
  "id",
  "user_id",
  "label",
  "recipient_name",
  "phone",
  "address_line",
  "city",
  "district",
  "postal_code",
  "latitude",
  "longitude",
  "notes",
  "is_primary",
  "created_at",
  "updated_at",
].join(",");

function toNumber(value, fallback = null) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function mapAddressRow(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    label: row.label,
    recipientName: row.recipient_name ?? null,
    phone: row.phone ?? null,
    addressLine: row.address_line,
    city: row.city,
    district: row.district ?? null,
    postalCode: row.postal_code ?? null,
    latitude: toNumber(row.latitude),
    longitude: toNumber(row.longitude),
    notes: row.notes ?? null,
    isPrimary: Boolean(row.is_primary),
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

function requireBodyObject(value) {
  if (!isPlainObject(value)) {
    throw new Sprint3ServiceError("Body request harus berupa object", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return value;
}

function addressRpcError(error) {
  if (error?.code === "P0002") {
    throw new Sprint3ServiceError("Alamat tidak ditemukan", {
      code: SPRINT3_ERROR.ADDRESS_NOT_FOUND,
      status: 404,
      cause: error,
    });
  }

  assertSprint3NoError(error, {
    message: "Gagal memproses alamat",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });
}

function buildAddressInput(body, { partial = false } = {}) {
  const payload = requireBodyObject(body);
  const values = {};

  const assignRequired = (key, column, field, maxLength) => {
    if (!partial || hasOwnProperty(payload, key)) {
      values[column] = requiredString(payload[key], field, { maxLength });
    }
  };

  const assignOptional = (key, column, field, maxLength) => {
    if (hasOwnProperty(payload, key)) {
      values[column] = optionalString(payload[key], field, { maxLength });
    }
  };

  assignRequired("label", "label", "label", 60);
  assignRequired("addressLine", "address_line", "addressLine", 500);
  assignRequired("city", "city", "city", 120);
  assignOptional("recipientName", "recipient_name", "recipientName", 120);
  assignOptional("phone", "phone", "phone", 30);
  assignOptional("district", "district", "district", 120);
  assignOptional("postalCode", "postal_code", "postalCode", 12);
  assignOptional("notes", "notes", "notes", 500);

  if (hasOwnProperty(payload, "latitude")) {
    values.latitude = toNullableCoordinate(
      payload.latitude,
      "latitude",
      -90,
      90
    );
  }

  if (hasOwnProperty(payload, "longitude")) {
    values.longitude = toNullableCoordinate(
      payload.longitude,
      "longitude",
      -180,
      180
    );
  }

  return { payload, values };
}

export async function listAddresses({ supabaseClient, userId }) {
  const { data, error } = await supabaseClient
    .from("user_addresses")
    .select(ADDRESS_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  assertSprint3NoError(error, {
    message: "Gagal membaca daftar alamat",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return (data ?? []).map(mapAddressRow);
}

export async function createAddress({ supabaseClient, body }) {
  const { payload, values } = buildAddressInput(body);
  const isPrimary =
    hasOwnProperty(payload, "isPrimary")
      ? optionalBoolean(payload.isPrimary, "isPrimary")
      : false;

  const { data, error } = await supabaseClient.rpc("create_user_address", {
    p_label: values.label,
    p_address_line: values.address_line,
    p_city: values.city,
    p_recipient_name: values.recipient_name ?? null,
    p_phone: values.phone ?? null,
    p_district: values.district ?? null,
    p_postal_code: values.postal_code ?? null,
    p_latitude: values.latitude ?? null,
    p_longitude: values.longitude ?? null,
    p_notes: values.notes ?? null,
    p_is_primary: Boolean(isPrimary),
  });

  addressRpcError(error);

  return mapAddressRow(data);
}

export async function updateAddress({
  supabaseClient,
  userId,
  addressId,
  body,
}) {
  const { values } = buildAddressInput(body, { partial: true });

  if (Object.keys(values).length === 0) {
    throw new Sprint3ServiceError("Tidak ada perubahan alamat yang dikirim", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  values.updated_at = new Date().toISOString();

  const { data, error } = await supabaseClient
    .from("user_addresses")
    .update(values)
    .eq("id", requiredUuid(addressId, "id"))
    .eq("user_id", userId)
    .select(ADDRESS_COLUMNS)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal memperbarui alamat",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });

  if (!data) {
    throw new Sprint3ServiceError("Alamat tidak ditemukan", {
      code: SPRINT3_ERROR.ADDRESS_NOT_FOUND,
      status: 404,
    });
  }

  return mapAddressRow(data);
}

export async function deleteAddress({ supabaseClient, addressId }) {
  const { data, error } = await supabaseClient.rpc("delete_user_address", {
    p_address_id: requiredUuid(addressId, "id"),
  });

  addressRpcError(error);

  return {
    deletedId: data?.deletedId ?? addressId,
    newPrimaryId: data?.newPrimaryId ?? null,
  };
}

export async function setPrimaryAddress({ supabaseClient, addressId }) {
  const { data, error } = await supabaseClient.rpc(
    "set_primary_user_address",
    {
      p_address_id: requiredUuid(addressId, "id"),
    }
  );

  addressRpcError(error);

  return mapAddressRow(data);
}
