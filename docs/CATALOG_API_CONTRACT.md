# Bite N Byte Catalog API Contract (Sprint 2)

> **Catatan integrasi:** Dokumen ini merupakan pembaruan kontrak katalog Sprint 1 untuk implementasi Sprint 2. Struktur response dan endpoint di sini mengikuti implementasi backend terbaru. Seluruh contoh data tetap bersifat DEMO, bukan data restoran atau harga aktual.
Status: **implemented** in `app/api/**` and `lib/server/catalog/**`. Restaurant verification output is supplied by P3 migration `012`.

Scope:

- Public catalog reads for P1.
- Admin catalog CRUD for restaurants, categories, products, variant groups,
  variant options, platform offers, price history, and availability history.
- CSV/XLSX mass import with preview and atomic commit.
- Soft delete for entities that have relations.

Required migrations (apply manually in Supabase SQL Editor, in order):

1. `supabase/migrations/005_catalog_sprint2.sql` - `restaurants.slug` and
   unique index.
2. `supabase/migrations/006_catalog_import_and_soft_delete.sql` - `is_active`
   on categories/variant groups/variant options and the
   `commit_catalog_import` RPC.
3. `supabase/migrations/012_p3_sprint3_integration_completion.sql` - public
   batch RPC `get_restaurant_verification_statuses()` used by restaurant list
   and detail responses. Apply all migrations from `001` through `012` in order.

## 1. Response format

Success:

```json
{ "data": { "items": [] } }
```

Error:

```json
{
  "error": {
    "code": "PRODUCT_NOT_FOUND",
    "message": "Produk tidak ditemukan",
    "details": null
  }
}
```

Conventions:

- IDs are UUID strings, except `platform.id` (bigint).
- `price` is a number in IDR, not a formatted string.
- `currency` is `"IDR"` for catalog data.
- Timestamps are ISO 8601 UTC strings.
- `imageUrl`, `productUrl`, and similar optional fields are `null` when empty.
- All seed rows are fictional DEMO data.
- Public endpoints only return active restaurants/products/categories and
  active variant groups/options.
- Admin endpoints require a logged-in user with role `admin`. Missing auth is
  `401 UNAUTHENTICATED`; wrong role is `403 FORBIDDEN`.

## 2. Pagination and sorting

List endpoints accept:

| Parameter | Default | Rules |
|---|---|---|
| `page` | `1` | integer >= 1 |
| `pageSize` | `20` | integer 1-100 |
| `sort` | varies | see endpoint |

Response pagination:

```json
{
  "pagination": { "page": 1, "pageSize": 20, "total": 40 }
}
```

Invalid pagination returns `INVALID_PAGINATION` (400). Invalid sort returns
`INVALID_SORT` (400).

## 3. Public endpoints

### 3.1 `GET /api/categories`

Returns active categories sorted by name.

```json
{
  "data": {
    "items": [
      {
        "id": "22222222-2222-4222-8222-222222222201",
        "name": "Makanan Utama",
        "description": "Kategori contoh Bite N Byte untuk data DEMO.",
        "isActive": true
      }
    ]
  }
}
```

### 3.2 `GET /api/restaurants`

Query parameters:

| Parameter | Description |
|---|---|
| `keyword`, `q`, `search` | matches name/description/address |
| `categoryId`, `category` | UUID category; restaurants with an active product in that category |
| `platform` | platform code (`gofood`, `grabfood`) or platform id |
| `sort` | `name_asc` (default), `name_desc`, `newest`, `oldest`, `updated` |
| `page`, `pageSize` | pagination |

Response items include `slug`:

```json
{
  "data": {
    "items": [
      {
        "id": "11111111-1111-4111-8111-111111111101",
        "slug": "demo-dapur-pandan-semarang",
        "name": "DEMO Dapur Pandan Semarang",
        "description": "Restoran fiktif untuk data DEMO Bite N Byte.",
        "address": "Jl. Contoh Demo No. 1, Semarang (alamat fiktif)",
        "imageUrl": null,
        "isActive": true,
        "isVerified": true
      }
    ],
    "pagination": { "page": 1, "pageSize": 20, "total": 10 }
  }
}
```

`isVerified` merupakan boolean yang berasal dari approved claim pada domain P3. Nilainya hanya menyatakan apakah restoran sudah terverifikasi; endpoint tidak mengembalikan identitas pemohon atau dokumen klaim. Properti ini tersedia pada daftar dan detail restoran setelah migration `012` diterapkan.

Unknown platform returns `INVALID_REFERENCE` (400).

### 3.3 `GET /api/restaurants/{idOrSlug}`

`idOrSlug` accepts a restaurant UUID or slug. Inactive restaurants are hidden.

```json
{
  "data": {
    "id": "11111111-1111-4111-8111-111111111101",
    "slug": "demo-dapur-pandan-semarang",
    "name": "DEMO Dapur Pandan Semarang",
    "description": "Restoran fiktif untuk data DEMO Bite N Byte.",
    "address": "Jl. Contoh Demo No. 1, Semarang (alamat fiktif)",
    "imageUrl": null,
    "isActive": true,
    "isVerified": true,
    "products": [
      {
        "id": "33333333-3333-4333-8333-333333333301",
        "name": "DEMO Nasi Ayam Panggang Sambal",
        "categoryId": "22222222-2222-4222-8222-222222222201",
        "category": { "id": "22222222-2222-4222-8222-222222222201", "name": "Makanan Utama" },
        "isActive": true
      }
    ]
  }
}
```

Not found: `404 RESTAURANT_NOT_FOUND`.

### 3.4 `GET /api/restaurants/{idOrSlug}/products`

Query parameters: `keyword`/`q`/`search`, `categoryId`, `platform`, `sort`
(`name_asc`, `name_desc`, `newest`, `oldest`, `updated`), `page`, `pageSize`.

```json
{
  "data": {
    "items": [
      {
        "id": "33333333-3333-4333-8333-333333333301",
        "restaurantId": "11111111-1111-4111-8111-111111111101",
        "categoryId": "22222222-2222-4222-8222-222222222201",
        "name": "DEMO Nasi Ayam Panggang Sambal",
        "description": "Menu fiktif untuk data DEMO Bite N Byte.",
        "imageUrl": null,
        "isActive": true,
        "category": { "id": "22222222-2222-4222-8222-222222222201", "name": "Makanan Utama" },
        "platforms": [
          {
            "code": "gofood",
            "name": "GoFood",
            "price": 28000,
            "currency": "IDR",
            "availability": "available"
          }
        ]
      }
    ],
    "pagination": { "page": 1, "pageSize": 20, "total": 4 }
  }
}
```

Only active offers are included in the summary. Missing price/availability is
returned as `price: null` / `availability: "unknown"`.

### 3.5 `GET /api/products/{uuid}`

Returns one product with variant groups/options and active platform offers with
latest price and availability plus full price/availability history.

```json
{
  "data": {
    "id": "33333333-3333-4333-8333-333333333301",
    "restaurantId": "11111111-1111-4111-8111-111111111101",
    "restaurantName": "DEMO Dapur Pandan Semarang",
    "restaurantSlug": "demo-dapur-pandan-semarang",
    "categoryId": "22222222-2222-4222-8222-222222222201",
    "category": { "id": "22222222-2222-4222-8222-222222222201", "name": "Makanan Utama" },
    "name": "DEMO Nasi Ayam Panggang Sambal",
    "description": "Menu fiktif untuk data DEMO Bite N Byte.",
    "imageUrl": null,
    "isActive": true,
    "variantGroups": [
      {
        "id": "44444444-4444-4444-8444-444444444401",
        "name": "Ukuran Porsi (DEMO)",
        "isRequired": true,
        "minSelect": 1,
        "maxSelect": 1,
        "isActive": true,
        "options": [
          {
            "id": "55555555-5555-4555-8555-555555555501",
            "name": "Regular (DEMO)",
            "additionalPrice": 0,
            "isActive": true
          }
        ]
      }
    ],
    "platformOffers": [
      {
        "id": "66666666-6666-4666-8666-666666666601",
        "platform": { "id": 1, "code": "gofood", "name": "GoFood" },
        "externalProductId": "demo-gofood-nasi-ayam-001",
        "productUrl": null,
        "isActive": true,
        "latestPrice": {
          "price": 28000,
          "currency": "IDR",
          "recordedAt": "2026-12-12T00:00:00.000Z",
          "sourceType": "demo"
        },
        "latestAvailability": {
          "status": "available",
          "recordedAt": "2026-12-12T00:00:00.000Z",
          "sourceType": "demo"
        },
        "priceHistory": [],
        "availabilityHistory": []
      }
    ]
  }
}
```

Not found or inactive: `404 PRODUCT_NOT_FOUND`.

## 4. Admin endpoints

Base paths require an Admin session. All delete operations are **soft deletes**
(`is_active = false`) and preserve related rows and history.

### 4.1 Restaurants

| Method | Path | Body/notes |
|---|---|---|
| GET | `/api/admin/restaurants` | `keyword`, `isActive`, `sort`, `page`, `pageSize` |
| POST | `/api/admin/restaurants` | `name`, `slug?`, `description?`, `address?`, `imageUrl?`, `isActive?` |
| GET | `/api/admin/restaurants/{id}` | includes products |
| PATCH | `/api/admin/restaurants/{id}` | partial update; `slug` can be changed |
| DELETE | `/api/admin/restaurants/{id}` | sets `isActive: false` |

Creating without `slug` generates a unique slug from the restaurant name.
Duplicate slugs return `409 DUPLICATE_SLUG`.

### 4.2 Categories

| Method | Path | Body/notes |
|---|---|---|
| GET | `/api/admin/categories` | includes inactive categories |
| POST | `/api/admin/categories` | `name`, `description?`, `isActive?` |
| GET | `/api/admin/categories/{id}` | single category |
| PATCH | `/api/admin/categories/{id}` | partial update |
| DELETE | `/api/admin/categories/{id}` | sets `isActive: false` |

Duplicate category names return `409 CATEGORY_EXISTS`.

### 4.3 Products

| Method | Path | Body/notes |
|---|---|---|
| GET | `/api/admin/products` | `keyword`, `restaurantId`, `categoryId`, `isActive`, `sort`, `page`, `pageSize` |
| POST | `/api/admin/products` | `restaurantId`, `name`, `categoryId?`, `description?`, `imageUrl?`, `isActive?` |
| GET | `/api/admin/products/{id}` | includes variants and offers |
| PATCH | `/api/admin/products/{id}` | partial update; `categoryId: null` clears category |
| DELETE | `/api/admin/products/{id}` | sets `isActive: false` |

`restaurantId` and `categoryId` must exist or the API returns
`400 INVALID_REFERENCE`.

### 4.4 Variant groups and options

| Method | Path | Body/notes |
|---|---|---|
| GET | `/api/admin/products/{productId}/variant-groups` | includes inactive rows |
| POST | `/api/admin/products/{productId}/variant-groups` | `name`, `isRequired?`, `minSelect?`, `maxSelect?`, `isActive?` |
| PATCH | `/api/admin/variant-groups/{id}` | partial update |
| DELETE | `/api/admin/variant-groups/{id}` | sets `isActive: false` |
| GET | `/api/admin/variant-groups/{groupId}/options` | includes inactive rows |
| POST | `/api/admin/variant-groups/{groupId}/options` | `name`, `additionalPrice?`, `isActive?` |
| PATCH | `/api/admin/variant-options/{id}` | partial update |
| DELETE | `/api/admin/variant-options/{id}` | sets `isActive: false` |

`maxSelect` must be >= `minSelect`; required groups force `minSelect >= 1`.

### 4.5 Platform offers

| Method | Path | Body/notes |
|---|---|---|
| GET | `/api/admin/products/{productId}/offers` | offers with history |
| POST | `/api/admin/products/{productId}/offers` | `platformCode` or `platformId`, `externalProductId?`, `productUrl?`, `isActive?`, `price?`, `currency?`, `availability?`, `sourceType?`, `sourceReference?`, `recordedAt?` |
| GET | `/api/admin/offers/{id}` | offer with history |
| PATCH | `/api/admin/offers/{id}` | `externalProductId`, `productUrl`, `isActive` |
| DELETE | `/api/admin/offers/{id}` | sets `isActive: false` |

One offer per product+platform. Duplicate returns `409 OFFER_EXISTS`.

### 4.6 Price and availability history

| Method | Path | Body/notes |
|---|---|---|
| GET | `/api/admin/offers/{id}/prices` | newest first; `page`, `pageSize` (max 200) |
| POST | `/api/admin/offers/{id}/prices` | `price`, `currency?`, `sourceType?`, `sourceReference?`, `recordedAt?` |
| GET | `/api/admin/offers/{id}/availability` | newest first; `page`, `pageSize` (max 200) |
| POST | `/api/admin/offers/{id}/availability` | `status` (`available`, `unavailable`, `unknown`), `sourceType?`, `recordedAt?` |

Price and availability rows are **append-only**. The API never updates or
deletes history.

### 4.7 Platforms

`GET /api/admin/platforms` returns:

```json
{
  "data": {
    "items": [
      { "id": 1, "code": "gofood", "name": "GoFood" },
      { "id": 2, "code": "grabfood", "name": "GrabFood" }
    ]
  }
}
```

## 5. Admin import endpoints

Full format and workflow: `docs/CATALOG_IMPORT_FORMAT.md`.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/catalog/import/template?format=csv\|xlsx` | template download |
| POST | `/api/admin/catalog/import/preview` | `multipart/form-data` with `file` |
| POST | `/api/admin/catalog/import/commit` | JSON preview rows + mode + duplicate actions |
| POST | `/api/admin/catalog/import/error-report` | JSON `{ rows, format: "csv"\|"xlsx" }` |

Preview response summary:

```json
{
  "data": {
    "summary": {
      "totalRows": 10,
      "validRows": 8,
      "invalidRows": 1,
      "duplicateRows": 1,
      "warningRows": 2
    },
    "columns": {
      "required": ["restaurant_name", "product_name"],
      "optional": ["restaurant_description"],
      "definitions": []
    },
    "warnings": [],
    "rows": [
      {
        "rowNumber": 2,
        "status": "duplicate",
        "values": {},
        "provided": [],
        "errors": [],
        "warnings": [],
        "candidates": [
          {
            "restaurantId": "11111111-1111-4111-8111-111111111101",
            "name": "DEMO Dapur Pandan Semarang",
            "address": "Jl. Contoh Demo No. 1, Semarang",
            "score": 1,
            "reason": "nama dan alamat sama"
          }
        ],
        "suggestedAction": "skip",
        "productDuplicate": {
          "productId": "33333333-3333-4333-8333-333333333301",
          "name": "DEMO Nasi Ayam Panggang Sambal"
        },
        "category": {
          "id": "22222222-2222-4222-8222-222222222201",
          "name": "Makanan Utama"
        },
        "restaurantKey": "existing:11111111-1111-4111-8111-111111111101"
      }
    ]
  }
}
```

Commit request:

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
        "product_name": "DEMO Nasi Ayam Panggang Sambal",
        "gofood_price": "30000"
      }
    }
  ]
}
```

Modes:

- `valid_only` - commit valid rows; invalid/unresolved rows are skipped and
  reported in `results`.
- `all_or_nothing` - cancel the whole import if any row is invalid or any
  duplicate candidate is unresolved.

Duplicate actions:

- `update` - update the matched restaurant (and matched product in that
  restaurant when the product name already exists).
- `skip` - do not import the row.

Commit success:

```json
{
  "data": {
    "summary": {
      "createdRestaurants": 1,
      "updatedRestaurants": 1,
      "createdCategories": 0,
      "createdProducts": 1,
      "updatedProducts": 1,
      "createdOffers": 2,
      "updatedOffers": 0,
      "priceRecords": 2,
      "availabilityRecords": 1,
      "processedRows": 2
    },
    "results": [
      { "rowNumber": 2, "status": "updated", "restaurantAction": "update", "productAction": "update" }
    ]
  }
}
```

Commit is executed by the `commit_catalog_import` RPC inside one PostgreSQL
transaction. If any database statement fails, all changes are rolled back.
Price and availability are appended as new history rows.

## 6. Error codes

| Code | HTTP | Meaning |
|---|---|---|
| `UNAUTHENTICATED` | 401 | no session |
| `FORBIDDEN` | 403 | session is not Admin |
| `INVALID_INPUT` | 400 | invalid body/query |
| `INVALID_PAGINATION` | 400 | invalid `page`/`pageSize` |
| `INVALID_SORT` | 400 | unsupported sort |
| `INVALID_REFERENCE` | 400 | referenced row does not exist |
| `RESTAURANT_NOT_FOUND` | 404 | restaurant missing/inactive |
| `PRODUCT_NOT_FOUND` | 404 | product missing/inactive |
| `CATEGORY_NOT_FOUND` | 404 | category missing |
| `VARIANT_GROUP_NOT_FOUND` | 404 | variant group missing |
| `VARIANT_OPTION_NOT_FOUND` | 404 | variant option missing |
| `OFFER_NOT_FOUND` | 404 | offer missing |
| `DUPLICATE_SLUG` | 409 | restaurant slug already used |
| `CATEGORY_EXISTS` | 409 | category name already used |
| `OFFER_EXISTS` | 409 | product already has an offer on that platform |
| `IMPORT_HEADER_INVALID` | 400 | import header invalid |
| `IMPORT_FILE_TOO_LARGE` | 400 | file over 5 MB |
| `IMPORT_TOO_MANY_ROWS` | 400 | more than 5000 rows |
| `IMPORT_VALIDATION_FAILED` | 400 | all-or-nothing import has invalid rows |
| `IMPORT_DUPLICATE_UNRESOLVED` | 400 | duplicate action missing |
| `CATALOG_SCHEMA_OUTDATED` | 503 | required migration not applied |
| `INTERNAL_ERROR` | 500 | unexpected failure |

## 7. Migration notes

- Migration 005 must be applied before public restaurant slug lookups work.
- Migration 006 must be applied before Admin category/variant soft delete and
  mass-import commit work.
- The repository does not run migrations automatically. Apply them manually in
  the Supabase SQL Editor and run `supabase/seed.sql` afterward.
