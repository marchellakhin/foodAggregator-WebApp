import test from "node:test";
import assert from "node:assert/strict";
import {
  deleteCatalogImage,
  uploadCatalogImage,
} from "../lib/server/catalog/catalog-image.service.js";

const RESTAURANT_ID = "11111111-1111-4111-8111-111111111111";
const OLD_URL =
  "https://storage.example.test/storage/v1/object/public/catalog-images/restaurants/11111111-1111-4111-8111-111111111111/old.jpg";

function makeFile({
  name = "cover.jpg",
  type = "image/jpeg",
  size = 128,
  bytes = [0xff, 0xd8, 0xff],
} = {}) {
  return {
    name,
    type,
    size,
    async arrayBuffer() {
      const buffer = new ArrayBuffer(size);
      new Uint8Array(buffer).set(bytes.slice(0, size));
      return buffer;
    },
  };
}

function makeSupabase({
  currentImageUrl = null,
  removeError = null,
} = {}) {
  const state = {
    currentImageUrl,
    updateHistory: [],
    uploaded: [],
    removed: [],
  };

  function queryBuilder(table, mode = "select") {
    let selectColumns = "";
    let isReferenceCheck = false;
    const builder = {
      select(columns) {
        selectColumns = columns;
        isReferenceCheck = columns === "id";
        return builder;
      },
      eq() {
        return builder;
      },
      neq() {
        return builder;
      },
      limit() {
        return builder;
      },
      update(value) {
        mode = "update";
        state.updateHistory.push(value.image_url);
        state.currentImageUrl = value.image_url;
        return builder;
      },
      async maybeSingle() {
        if (mode === "update") {
          return {
            data: { id: RESTAURANT_ID, image_url: state.currentImageUrl },
            error: null,
          };
        }
        return {
          data: { id: RESTAURANT_ID, image_url: state.currentImageUrl },
          error: null,
        };
      },
      then(resolve, reject) {
        const result = isReferenceCheck
          ? { data: [], error: null }
          : { data: [], error: null };
        return Promise.resolve(result).then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    state,
    from(table) {
      return queryBuilder(table);
    },
    storage: {
      from(bucket) {
        return {
          async upload(path, file, options) {
            state.uploaded.push({ bucket, path, file, options });
            return { data: { path }, error: null };
          },
          async remove(paths) {
            state.removed.push({ bucket, paths });
            return { data: [], error: removeError };
          },
          getPublicUrl(path) {
            return {
              data: {
                publicUrl:
                  `https://storage.example.test/storage/v1/object/public/${bucket}/${path}`,
              },
            };
          },
        };
      },
    },
  };
}

test("uploadCatalogImage uploads to the public catalog bucket and updates image_url", async () => {
  const supabaseClient = makeSupabase();

  const result = await uploadCatalogImage({
    supabaseClient,
    entity: "restaurants",
    id: RESTAURANT_ID,
    file: makeFile(),
    randomUUIDImpl: () => "generated",
  });

  assert.equal(result.imageUrl, `https://storage.example.test/storage/v1/object/public/catalog-images/restaurants/${RESTAURANT_ID}/generated.jpg`);
  assert.equal(supabaseClient.state.uploaded.length, 1);
  assert.equal(
    supabaseClient.state.uploaded[0].path,
    `restaurants/${RESTAURANT_ID}/generated.jpg`
  );
  assert.equal(supabaseClient.state.uploaded[0].options.upsert, false);
  assert.equal(supabaseClient.state.updateHistory.at(-1), result.imageUrl);
});

test("uploadCatalogImage removes a safe old catalog object after replacement", async () => {
  const supabaseClient = makeSupabase({ currentImageUrl: OLD_URL });

  const result = await uploadCatalogImage({
    supabaseClient,
    entity: "restaurants",
    id: RESTAURANT_ID,
    file: makeFile(),
    randomUUIDImpl: () => "replacement",
  });

  assert.equal(result.oldImageDeleted, true);
  assert.deepEqual(supabaseClient.state.removed[0].paths, [
    `restaurants/${RESTAURANT_ID}/old.jpg`,
  ]);
});

test("deleteCatalogImage clears image_url and removes the old catalog object", async () => {
  const supabaseClient = makeSupabase({ currentImageUrl: OLD_URL });

  const result = await deleteCatalogImage({
    supabaseClient,
    entity: "restaurants",
    id: RESTAURANT_ID,
  });

  assert.equal(result.storageDeleted, true);
  assert.equal(supabaseClient.state.currentImageUrl, null);
  assert.deepEqual(supabaseClient.state.removed[0].paths, [
    `restaurants/${RESTAURANT_ID}/old.jpg`,
  ]);
});

test("deleteCatalogImage restores the old reference when storage deletion fails", async () => {
  const supabaseClient = makeSupabase({
    currentImageUrl: OLD_URL,
    removeError: { message: "storage unavailable" },
  });

  await assert.rejects(
    deleteCatalogImage({
      supabaseClient,
      entity: "restaurants",
      id: RESTAURANT_ID,
    }),
    (error) =>
      error.code === "CATALOG_IMAGE_STORAGE_DELETE_FAILED"
  );

  assert.equal(supabaseClient.state.currentImageUrl, OLD_URL);
  assert.deepEqual(supabaseClient.state.updateHistory, [null, OLD_URL]);
});

test("uploadCatalogImage rejects unsupported file content before Storage upload", async () => {
  const supabaseClient = makeSupabase();

  await assert.rejects(
    uploadCatalogImage({
      supabaseClient,
      entity: "restaurants",
      id: RESTAURANT_ID,
      file: makeFile({
        name: "cover.txt",
        type: "text/plain",
        bytes: [0x74, 0x65, 0x78, 0x74],
      }),
    }),
    (error) => error.code === "CATALOG_IMAGE_TYPE_NOT_ALLOWED"
  );

  assert.equal(supabaseClient.state.uploaded.length, 0);
});
