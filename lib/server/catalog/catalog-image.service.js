import { randomUUID } from "node:crypto";
import { CatalogServiceError, CATALOG_ERROR } from "./errors.js";
import { requiredUuid } from "./validation.js";

export const CATALOG_IMAGE_BUCKET = "catalog-images";
export const MAX_CATALOG_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_CATALOG_IMAGE_MIME_TYPES = Object.freeze([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const ENTITY_CONFIG = Object.freeze({
  restaurants: { table: "restaurants", label: "restoran" },
  products: { table: "products", label: "produk" },
});

const MIME_BY_EXTENSION = Object.freeze({
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
});

function error(message, code, status = 400, cause, details) {
  return new CatalogServiceError(message, {
    code,
    status,
    cause,
    details,
  });
}

function assertClient(supabaseClient) {
  if (
    !supabaseClient ||
    typeof supabaseClient.from !== "function" ||
    !supabaseClient.storage ||
    typeof supabaseClient.storage.from !== "function"
  ) {
    throw error(
      "Supabase client untuk gambar katalog tidak tersedia",
      CATALOG_ERROR.CATALOG_WRITE_FAILED,
      500
    );
  }
}

function normalizeEntity(entity) {
  const config = ENTITY_CONFIG[entity];
  if (!config) {
    throw error(
      "Entity katalog gambar tidak valid",
      CATALOG_ERROR.INVALID_INPUT,
      400
    );
  }
  return config;
}

function cleanFileName(value) {
  return typeof value === "string"
    ? value
        .trim()
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .replace(/[\\/]/g, "_")
    : "";
}

function detectMimeType(bytes) {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return null;
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

async function validateImageFile(file) {
  if (
    !file ||
    typeof file.name !== "string" ||
    !Number.isInteger(file.size) ||
    typeof file.arrayBuffer !== "function"
  ) {
    throw error(
      "File gambar tidak valid",
      "INVALID_CATALOG_IMAGE_FILE",
      400
    );
  }

  const originalName = cleanFileName(file.name);
  if (!originalName || file.size <= 0) {
    throw error(
      "Nama file gambar wajib diisi dan file tidak boleh kosong",
      "INVALID_CATALOG_IMAGE_FILE",
      400
    );
  }

  if (file.size > MAX_CATALOG_IMAGE_SIZE_BYTES) {
    throw error(
      "Ukuran gambar maksimal 5 MB",
      "CATALOG_IMAGE_TOO_LARGE",
      413
    );
  }

  const extension = originalName.split(".").pop()?.toLowerCase();
  const extensionMimeType = MIME_BY_EXTENSION[extension];
  if (!extensionMimeType) {
    throw error(
      "Format gambar harus JPG/JPEG, PNG, atau WebP",
      "CATALOG_IMAGE_TYPE_NOT_ALLOWED",
      415
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detectedMimeType = detectMimeType(bytes);
  if (
    !detectedMimeType ||
    !ALLOWED_CATALOG_IMAGE_MIME_TYPES.includes(detectedMimeType)
  ) {
    throw error(
      "Isi file tidak sesuai dengan format gambar yang didukung",
      "CATALOG_IMAGE_CONTENT_TYPE_INVALID",
      415
    );
  }

  const suppliedMimeType =
    typeof file.type === "string" ? file.type.trim().toLowerCase() : "";

  if (
    extensionMimeType !== detectedMimeType ||
    (suppliedMimeType && suppliedMimeType !== detectedMimeType)
  ) {
    throw error(
      "Ekstensi atau MIME type gambar tidak sesuai dengan isi file",
      "CATALOG_IMAGE_MIME_MISMATCH",
      415
    );
  }

  return {
    extension,
    mimeType: detectedMimeType,
  };
}

function mapDatabaseError(cause, fallbackMessage) {
  const code = cause?.code;

  if (code === "42501" || code === "28000") {
    return error("Akses khusus Admin", "FORBIDDEN", 403, cause);
  }

  if (code === "22P02") {
    return error("ID katalog tidak valid", CATALOG_ERROR.INVALID_INPUT, 400, cause);
  }

  return error(fallbackMessage, CATALOG_ERROR.CATALOG_WRITE_FAILED, 500, cause);
}

async function getCatalogImageRecord(supabaseClient, config, id) {
  const { data, error: readError } = await supabaseClient
    .from(config.table)
    .select("id,image_url")
    .eq("id", id)
    .maybeSingle();

  if (readError) {
    throw mapDatabaseError(readError, "Gagal membaca gambar katalog");
  }

  if (!data) {
    throw error(
      `${config.label} tidak ditemukan`,
      CATALOG_ERROR.NOT_FOUND,
      404
    );
  }

  return data;
}

async function updateCatalogImage(supabaseClient, config, id, imageUrl) {
  const { data, error: updateError } = await supabaseClient
    .from(config.table)
    .update({ image_url: imageUrl })
    .eq("id", id)
    .select("id,image_url")
    .maybeSingle();

  if (updateError) {
    throw mapDatabaseError(updateError, "Gagal menyimpan referensi gambar");
  }

  if (!data) {
    throw error(
      `${config.label} tidak ditemukan`,
      CATALOG_ERROR.NOT_FOUND,
      404
    );
  }

  return data;
}

function parseCatalogImagePath(imageUrl) {
  if (typeof imageUrl !== "string" || !imageUrl.trim()) {
    return null;
  }

  try {
    const url = new URL(imageUrl);
    const marker = `/storage/v1/object/public/${CATALOG_IMAGE_BUCKET}/`;
    const markerIndex = url.pathname.indexOf(marker);
    if (markerIndex < 0) return null;

    const path = decodeURIComponent(
      url.pathname.slice(markerIndex + marker.length)
    );
    const segments = path.split("/");
    if (
      segments.length !== 3 ||
      !["restaurants", "products"].includes(segments[0]) ||
      !segments[1] ||
      !segments[2]
    ) {
      return null;
    }

    return path;
  } catch {
    return null;
  }
}

async function isImageUrlReferenced(
  supabaseClient,
  imageUrl,
  currentEntity,
  currentId
) {
  const checks = [
    ["restaurants", "restaurants"],
    ["products", "products"],
  ];

  const results = await Promise.all(
    checks.map(async ([entity, table]) => {
      let query = supabaseClient
        .from(table)
        .select("id")
        .eq("image_url", imageUrl)
        .limit(1);

      if (entity === currentEntity) {
        query = query.neq("id", currentId);
      }

      return query;
    })
  );

  for (const result of results) {
    if (result.error) {
      throw mapDatabaseError(
        result.error,
        "Gagal memeriksa penggunaan gambar katalog"
      );
    }
  }

  return results.some((result) => (result.data ?? []).length > 0);
}

async function removeStorageObject(supabaseClient, path) {
  const bucket = supabaseClient.storage.from(CATALOG_IMAGE_BUCKET);
  const { error: removeError } = await bucket.remove([path]);
  if (removeError) {
    throw error(
      "Gagal menghapus file gambar lama",
      "CATALOG_IMAGE_STORAGE_DELETE_FAILED",
      500,
      removeError
    );
  }
}

async function cleanupFailedReplacement(
  supabaseClient,
  config,
  id,
  oldImageUrl,
  newPath
) {
  const details = {};
  let restoreSucceeded = false;
  let newFileRemoved = false;

  try {
    await updateCatalogImage(supabaseClient, config, id, oldImageUrl);
    restoreSucceeded = true;
  } catch (restoreError) {
    details.restoreError = restoreError?.message ?? "unknown";
  }

  try {
    await removeStorageObject(supabaseClient, newPath);
    newFileRemoved = true;
  } catch (removeError) {
    details.newFileRemovalError = removeError?.message ?? "unknown";
  }

  throw error(
    "Gagal mengganti gambar. Referensi katalog dikembalikan bila memungkinkan.",
    "CATALOG_IMAGE_REPLACEMENT_FAILED",
    500,
    undefined,
    {
      restoreSucceeded,
      newFileRemoved,
      ...details,
    }
  );
}

export async function uploadCatalogImage({
  supabaseClient,
  entity,
  id,
  file,
  randomUUIDImpl = randomUUID,
}) {
  assertClient(supabaseClient);
  const config = normalizeEntity(entity);
  const catalogId = requiredUuid(id, "id");
  const { extension, mimeType } = await validateImageFile(file);

  const current = await getCatalogImageRecord(
    supabaseClient,
    config,
    catalogId
  );
  const oldImageUrl = current.image_url ?? null;
  const oldPath = parseCatalogImagePath(oldImageUrl);
  const oldImageReferenced =
    oldImageUrl && oldPath
      ? await isImageUrlReferenced(
          supabaseClient,
          oldImageUrl,
          entity,
          catalogId
        )
      : false;

  const storagePath = `${entity}/${catalogId}/${randomUUIDImpl()}.${extension}`;
  const bucket = supabaseClient.storage.from(CATALOG_IMAGE_BUCKET);
  const { error: uploadError } = await bucket.upload(storagePath, file, {
    contentType: mimeType,
    upsert: false,
  });

  if (uploadError) {
    throw error(
      "Gagal mengunggah gambar katalog",
      "CATALOG_IMAGE_UPLOAD_FAILED",
      500,
      uploadError
    );
  }

  const publicUrl = bucket.getPublicUrl(storagePath)?.data?.publicUrl;
  if (!publicUrl) {
    await removeStorageObject(supabaseClient, storagePath);
    throw error(
      "URL publik gambar katalog tidak tersedia",
      "CATALOG_IMAGE_PUBLIC_URL_FAILED",
      500
    );
  }

  try {
    await updateCatalogImage(
      supabaseClient,
      config,
      catalogId,
      publicUrl
    );
  } catch (updateError) {
    try {
      await removeStorageObject(supabaseClient, storagePath);
    } catch (cleanupError) {
      throw error(
        "Gagal menyimpan referensi gambar dan membersihkan file baru",
        "CATALOG_IMAGE_UPDATE_CLEANUP_FAILED",
        500,
        updateError,
        { cleanupError: cleanupError?.message ?? "unknown" }
      );
    }
    throw updateError;
  }

  let oldImageDeleted = false;
  let oldImageRetained = false;

  if (oldPath && !oldImageReferenced) {
    try {
      await removeStorageObject(supabaseClient, oldPath);
      oldImageDeleted = true;
    } catch {
      await cleanupFailedReplacement(
        supabaseClient,
        config,
        catalogId,
        oldImageUrl,
        storagePath
      );
    }
  } else if (oldPath && oldImageReferenced) {
    oldImageRetained = true;
  }

  return {
    entity,
    id: catalogId,
    imageUrl: publicUrl,
    oldImageDeleted,
    oldImageRetained,
  };
}

export async function deleteCatalogImage({
  supabaseClient,
  entity,
  id,
}) {
  assertClient(supabaseClient);
  const config = normalizeEntity(entity);
  const catalogId = requiredUuid(id, "id");
  const current = await getCatalogImageRecord(
    supabaseClient,
    config,
    catalogId
  );
  const oldImageUrl = current.image_url ?? null;

  if (!oldImageUrl) {
    return {
      entity,
      id: catalogId,
      imageUrl: null,
      storageDeleted: false,
    };
  }

  const oldPath = parseCatalogImagePath(oldImageUrl);
  const oldImageReferenced =
    oldPath
      ? await isImageUrlReferenced(
          supabaseClient,
          oldImageUrl,
          entity,
          catalogId
        )
      : false;

  await updateCatalogImage(supabaseClient, config, catalogId, null);

  if (!oldPath || oldImageReferenced) {
    return {
      entity,
      id: catalogId,
      imageUrl: null,
      storageDeleted: false,
      storageRetained: Boolean(oldPath && oldImageReferenced),
    };
  }

  try {
    await removeStorageObject(supabaseClient, oldPath);
  } catch (removeError) {
    try {
      await updateCatalogImage(
        supabaseClient,
        config,
        catalogId,
        oldImageUrl
      );
    } catch (restoreError) {
      throw error(
        "Gagal menghapus gambar dan mengembalikan referensi lama",
        "CATALOG_IMAGE_DELETE_ROLLBACK_FAILED",
        500,
        removeError,
        {
          restoreError: restoreError?.message ?? "unknown",
        }
      );
    }
    throw removeError;
  }

  return {
    entity,
    id: catalogId,
    imageUrl: null,
    storageDeleted: true,
  };
}
