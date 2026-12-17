import { AuthError } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api/response";
import { getAdminContext } from "@/lib/server/sprint3/context";
import { CatalogServiceError } from "./errors.js";
import {
  deleteCatalogImage,
  uploadCatalogImage,
} from "./catalog-image.service.js";

function toErrorResponse(error, operation) {
  if (error instanceof AuthError || error instanceof CatalogServiceError) {
    return jsonError(error.code, error.message, error.status, error.details);
  }

  console.error(`P4 catalog image ${operation} failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat memproses gambar katalog",
    500
  );
}

export async function handleUploadCatalogImage(request, entity, id) {
  try {
    const { supabaseClient } = await getAdminContext();
    let formData;
    try {
      formData = await request.formData();
    } catch {
      return jsonError(
        "INVALID_MULTIPART_FORM_DATA",
        "Request harus menggunakan multipart/form-data",
        400
      );
    }

    const file = formData.get("file");
    const result = await uploadCatalogImage({
      supabaseClient,
      entity,
      id,
      file,
    });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "upload");
  }
}

export async function handleDeleteCatalogImage(entity, id) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await deleteCatalogImage({
      supabaseClient,
      entity,
      id,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "delete");
  }
}
