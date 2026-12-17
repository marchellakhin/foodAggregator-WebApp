import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL(
    "../supabase/migrations/022_catalog_images_storage.sql",
    import.meta.url
  ),
  "utf8"
);

test("catalog image migration creates a public catalog-images bucket", () => {
  assert.match(
    migration,
    /INSERT INTO storage\.buckets\s+\(id,\s*name,\s*public\)[\s\S]*?'catalog-images'[\s\S]*?TRUE/i
  );
  assert.match(
    migration,
    /ON CONFLICT \(id\) DO UPDATE[\s\S]*?SET public = TRUE/i
  );
});

test("catalog image migration grants Admin-only Storage write policies", () => {
  for (const action of ["INSERT", "UPDATE", "DELETE"]) {
    assert.match(
      migration,
      new RegExp(
        `CREATE POLICY[\\s\\S]*?ON storage\\.objects FOR ${action} TO authenticated[\\s\\S]*?bucket_id = 'catalog-images'[\\s\\S]*?public\\.is_admin\\(\\)`,
        "i"
      )
    );
  }
});
