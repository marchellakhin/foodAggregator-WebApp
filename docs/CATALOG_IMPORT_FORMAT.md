# Bite N Byte Catalog Import Format (CSV / XLSX)

Admin mass import creates or updates restaurants, categories, products,
platform offers, price history, and availability history.

## 1. Workflow

1. `GET /api/admin/catalog/import/template?format=csv` or `format=xlsx`.
2. Fill the file, one product row per line.
3. `POST /api/admin/catalog/import/preview` with `multipart/form-data` and a
   `file` field.
4. Review `rows`, `summary`, duplicate candidates, and warnings.
5. Decide `update` or `skip` for each duplicate candidate row.
6. `POST /api/admin/catalog/import/commit` with preview `rows`, `mode`, and
   `duplicateActions`.
7. Download `POST /api/admin/catalog/import/error-report` for invalid/skipped
   rows.

Required migrations before commit:

- `supabase/migrations/005_catalog_sprint2.sql`
- `supabase/migrations/006_catalog_import_and_soft_delete.sql`

## 2. Limits

| Limit | Value |
|---|---|
| Max file size | 5 MB |
| Max data rows | 5000 |
| File types | `.csv`, `.xlsx` |
| Commit modes | `valid_only`, `all_or_nothing` |
| Duplicate actions | `update`, `skip` |

CSV detects `,`, `;`, or tab delimiters. UTF-8 BOM, CRLF, quoted commas, and
newlines inside quotes are supported. XLSX reads the first worksheet.

## 3. Columns

Required columns:

| Column | Type | Notes |
|---|---|---|
| `restaurant_name` | text | restaurant identity |
| `product_name` | text | product identity inside the restaurant |

Optional columns:

| Column | Type | Notes |
|---|---|---|
| `restaurant_description` | text | |
| `restaurant_address` | text | used with name for duplicate detection |
| `restaurant_image_url` | URL | http/https |
| `restaurant_is_active` | boolean | default `true` |
| `category_name` | text | existing or created on commit |
| `category_description` | text | used when creating a category |
| `product_description` | text | |
| `product_image_url` | URL | http/https |
| `product_is_active` | boolean | default `true` |
| `gofood_external_product_id` | text | |
| `gofood_product_url` | URL | http/https |
| `gofood_price` | number | >= 0; appends price history |
| `gofood_availability` | enum | `available`, `unavailable`, `unknown` |
| `gofood_is_active` | boolean | default `true` |
| `grabfood_external_product_id` | text | |
| `grabfood_product_url` | URL | http/https |
| `grabfood_price` | number | >= 0; appends price history |
| `grabfood_availability` | enum | `available`, `unavailable`, `unknown` |
| `grabfood_is_active` | boolean | default `true` |

Header aliases are accepted for common Indonesian names, for example:

- `restaurant_name`: `nama_restoran`, `nama_resto`, `restoran`
- `restaurant_address`: `alamat_restoran`, `alamat`, `address`
- `category_name`: `nama_kategori`, `kategori`
- `product_name`: `nama_produk`, `nama_menu`, `menu`
- `gofood_price`: `harga_gofood`
- `grabfood_availability`: `ketersediaan_grabfood`

Unknown columns are ignored with a warning. Duplicate columns and missing
required columns reject the file.

## 4. Example CSV

```csv
restaurant_name,restaurant_address,category_name,product_name,product_description,gofood_price,grabfood_price
DEMO Dapur Pandan Semarang,"Jl. Contoh Demo No. 1, Semarang",Makanan Utama,DEMO Nasi Ayam Panggang Sambal,Menu fiktif,28000,29500
```

Boolean values accepted: `true/false`, `1/0`, `ya/tidak`, `yes/no`, `y/n`,
`aktif/nonaktif`. Prices allow `.` or `,` as decimal separator and are rounded
to two decimals.

## 5. Duplicate detection

Restaurant candidates are scored using normalized name and address:

- exact name + exact address: score `1`
- exact name + similar address: score around `0.9`
- similar name: score from similarity threshold `0.75`

Up to three candidates are returned. For every candidate row the Admin must
send `update` or `skip` in `duplicateActions` (unless `valid_only` should skip
unresolved rows).

Product duplicates are matched by normalized product name inside the matched
restaurant. If the Admin chooses `update`, the existing product is updated
instead of creating a duplicate.

Rows with the same `restaurantKey` + normalized product name inside the same
file are treated as duplicate products; only the first valid row is committed.
An invalid first row does not block a later valid duplicate.

## 6. Preview response

Each row contains:

- `rowNumber`
- `status`: `valid`, `invalid`, or `duplicate`
- `values`: canonical parsed values
- `provided`: fields actually present in the file
- `errors`: `{ field, code, message }[]`
- `warnings`: e.g. duplicate product in file
- `candidates`: restaurant duplicate candidates
- `suggestedAction`: `skip` when candidates exist
- `productDuplicate`: matched existing product, if any
- `category`: matched existing category, if any
- `restaurantKey`: `existing:<uuid>` or `new:<match-key>`

## 7. Commit request

```json
{
  "mode": "valid_only",
  "duplicateActions": { "2": "update", "5": "skip" },
  "rows": [
    {
      "rowNumber": 2,
      "values": {
        "restaurant_name": "DEMO Dapur Pandan Semarang",
        "restaurant_address": "Jl. Contoh Demo No. 1, Semarang",
        "category_name": "Makanan Utama",
        "product_name": "DEMO Nasi Ayam Panggang Sambal",
        "gofood_price": "30000"
      }
    }
  ]
}
```

`rows` must be the preview rows (at minimum `rowNumber` and `values`). Sending
blank/missing values is treated as "not provided", so partial updates do not
clear unrelated fields.

Modes:

- `valid_only`: commit valid rows; skip invalid rows and unresolved duplicate
  rows. Skipped rows appear in `results`.
- `all_or_nothing`: reject the request if any row is invalid or any duplicate
  candidate is unresolved.

## 8. Commit result

```json
{
  "data": {
    "summary": {
      "createdRestaurants": 1,
      "updatedRestaurants": 0,
      "createdCategories": 1,
      "createdProducts": 1,
      "updatedProducts": 0,
      "createdOffers": 2,
      "updatedOffers": 0,
      "priceRecords": 2,
      "availabilityRecords": 0,
      "processedRows": 1
    },
    "results": [
      {
        "rowNumber": 2,
        "status": "created",
        "restaurantAction": "create",
        "productAction": "create"
      }
    ]
  }
}
```

Commit is atomic through the `commit_catalog_import` RPC. If one database
statement fails, the whole import is rolled back. Existing price and
availability history is never overwritten; import appends new history rows with
`source_type = "import"`.

## 9. Error report

`POST /api/admin/catalog/import/error-report`

```json
{
  "format": "csv",
  "rows": []
}
```

The report contains all original template columns plus:

- `row_number`
- `status`
- `errors`
- `warnings`

Only invalid, warning, or skipped rows are included.

## 10. Common errors

| Code | Meaning |
|---|---|
| `IMPORT_HEADER_INVALID` | missing/duplicate required headers |
| `INVALID_IMPORT_FILE_TYPE` | extension or MIME mismatch |
| `IMPORT_FILE_TOO_LARGE` | over 5 MB |
| `IMPORT_TOO_MANY_ROWS` | over 5000 rows |
| `IMPORT_VALIDATION_FAILED` | invalid rows in `all_or_nothing` |
| `IMPORT_DUPLICATE_UNRESOLVED` | duplicate action not provided |
| `INVALID_DUPLICATE_ACTION` | action is not `update`/`skip` |
| `CATALOG_SCHEMA_OUTDATED` | migration 006 not applied |
| `IMPORT_COMMIT_FAILED` | database rejected the commit; rolled back |
