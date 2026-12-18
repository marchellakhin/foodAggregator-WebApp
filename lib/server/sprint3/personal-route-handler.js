import { AuthError } from "@/lib/auth";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api/response";
import { CatalogServiceError } from "@/lib/server/catalog/errors.js";
import {
  getSearchParam,
  optionalEnum,
  parsePagination,
} from "@/lib/server/catalog/validation.js";
import { getUserContext } from "@/lib/server/sprint3/context.js";
import { Sprint3ServiceError } from "@/lib/server/sprint3/errors.js";
import {
  createAddress,
  deleteAddress,
  listAddresses,
  setPrimaryAddress,
  updateAddress,
} from "@/lib/server/sprint3/address.service.js";
import {
  addFavorite,
  deleteFavorite,
  listFavorites,
} from "@/lib/server/sprint3/favorite.service.js";
import {
  getProfile,
  updateProfile,
} from "@/lib/server/sprint3/profile.service.js";
import {
  listActivityHistory,
  recordActivity,
} from "@/lib/server/sprint3/history.service.js";

const HISTORY_TYPES = [
  "search",
  "restaurant_view",
  "product_view",
  "comparison",
];

function toErrorResponse(error, operation) {
  if (
    error instanceof AuthError ||
    error instanceof CatalogServiceError ||
    error instanceof Sprint3ServiceError
  ) {
    return jsonError(
      error.code,
      error.message,
      error.status,
      error.details
    );
  }

  console.error(`Sprint 3 P2 personal ${operation} failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat memproses data pengguna",
    500
  );
}

export async function handleGetProfile(override) {
  try {
    const { supabaseClient, user } = await getUserContext(override);
    const result = await getProfile({ supabaseClient, user });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "get profile");
  }
}

export async function handleUpdateProfile(request, override) {
  try {
    const { supabaseClient, user } = await getUserContext(override);
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await updateProfile({
      supabaseClient,
      user,
      body,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "update profile");
  }
}

export async function handleListAddresses(override) {
  try {
    const { supabaseClient, user } = await getUserContext(override);
    const items = await listAddresses({
      supabaseClient,
      userId: user.id,
    });
    return jsonOk({ items });
  } catch (error) {
    return toErrorResponse(error, "list addresses");
  }
}

export async function handleCreateAddress(request, override) {
  try {
    const { supabaseClient } = await getUserContext(override);
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await createAddress({ supabaseClient, body });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "create address");
  }
}

export async function handleUpdateAddress(request, addressId, override) {
  try {
    const { supabaseClient, user } = await getUserContext(override);
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await updateAddress({
      supabaseClient,
      userId: user.id,
      addressId,
      body,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "update address");
  }
}

export async function handleDeleteAddress(addressId, override) {
  try {
    const { supabaseClient } = await getUserContext(override);
    const result = await deleteAddress({
      supabaseClient,
      addressId,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "delete address");
  }
}

export async function handleSetPrimaryAddress(addressId, override) {
  try {
    const { supabaseClient } = await getUserContext(override);
    const result = await setPrimaryAddress({
      supabaseClient,
      addressId,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "set primary address");
  }
}

export async function handleListFavorites(override) {
  try {
    const { supabaseClient, user } = await getUserContext(override);
    const items = await listFavorites({
      supabaseClient,
      userId: user.id,
    });
    return jsonOk({ items });
  } catch (error) {
    return toErrorResponse(error, "list favorites");
  }
}

export async function handleAddFavorite(request, override) {
  try {
    const { supabaseClient, user } = await getUserContext(override);
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await addFavorite({
      supabaseClient,
      userId: user.id,
      body,
    });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "add favorite");
  }
}

export async function handleDeleteFavorite(favoriteId, override) {
  try {
    const { supabaseClient, user } = await getUserContext(override);
    const result = await deleteFavorite({
      supabaseClient,
      userId: user.id,
      favoriteId,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "delete favorite");
  }
}

export async function handleListHistory(request, override) {
  try {
    const { supabaseClient, user } = await getUserContext(override);
    const searchParams = new URL(request.url).searchParams;
    const pagination = parsePagination(searchParams);
    const activityType = optionalEnum(
      getSearchParam(searchParams, ["activityType", "type"]),
      "activityType",
      HISTORY_TYPES
    );

    const result = await listActivityHistory({
      supabaseClient,
      userId: user.id,
      ...pagination,
      activityType,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list history");
  }
}

export async function handleCreateHistory(request, override) {
  try {
    const { supabaseClient, user } = await getUserContext(override);
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await recordActivity({
      supabaseClient,
      userId: user.id,
      body,
    });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "create history");
  }
}
