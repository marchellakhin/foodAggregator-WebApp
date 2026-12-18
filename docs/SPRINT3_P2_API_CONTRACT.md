# Bite N Byte Sprint 3 P2 API Contract

> Status: **implemented** in `app/api/**` and `lib/server/sprint3/**` / `lib/server/catalog/**`.
> All example data is DEMO and is not real restaurant, price, or voucher data.

Scope:

- User profile, saved addresses, favorites, and activity history.
- Guest/authenticated GoFood vs GrabFood menu price comparison.
- Admin voucher metadata, guest voucher estimation, and per-platform variant
  price/availability history.
- Admin cross-platform product mapping suggestions and confirmation.

Required migration (apply manually in the Supabase SQL Editor, after 001-007):

1. `supabase/migrations/008_sprint3_p2_features.sql`

Do not add another `008` before coordinating with the P3 backend owner.

## 1. Conventions

- Success response: `{ "data": ... }`.
- Error response:
  `{ "error": { "code": "...", "message": "...", "details": null } }`.
- IDs are UUID strings, except `platform.id` (bigint).
- Timestamps are ISO 8601 UTC strings.
- Money is a JSON number in the voucher/offer currency, normally IDR.
- User endpoints require a logged-in user. Guests receive
  `401 UNAUTHENTICATED`.
- Admin endpoints require role `admin`. Wrong role receives
  `403 FORBIDDEN`.
- Comparison and voucher estimation are available to guests.
- Personal data is owner-scoped by both the API query and RLS.

## 2. Personal endpoints

### 2.1 `GET /api/profile`

Returns the current profile. Database values win; auth metadata is used only as
a fallback for display fields.

```json
{
  "data": {
    "id": "11111111-1111-4111-8111-111111111111",
    "email": "user@example.com",
    "fullName": "Nama Pengguna",
    "phone": "08123456789",
    "avatarUrl": null,
    "emailConfirmed": true,
    "createdAt": "2026-01-01T00:00:00.000Z",
    "updatedAt": "2026-01-02T00:00:00.000Z"
  }
}
```

### 2.2 `PATCH /api/profile`

Partial patch. Accepted fields: `fullName`, `phone`, `avatarUrl`. An empty patch
returns `400 INVALID_INPUT`.

```json
{ "fullName": "Nama Baru", "phone": "08123456789" }
```

### 2.3 `GET /api/profile/addresses`

Returns addresses newest first.

```json
{
  "data": {
    "items": [
      {
        "id": "22222222-2222-4222-8222-222222222222",
        "label": "Rumah",
        "recipientName": "Budi",
        "phone": "08123456789",
        "addressLine": "Jl. Contoh 1",
        "city": "Bandung",
        "district": null,
        "postalCode": "40111",
        "latitude": -6.9,
        "longitude": 107.6,
        "notes": null,
        "isPrimary": true,
        "createdAt": "2026-01-01T00:00:00.000Z",
        "updatedAt": "2026-01-01T00:00:00.000Z"
      }
    ]
  }
}
```

### 2.4 `POST /api/profile/addresses`

Required: `label`, `addressLine`, `city`. Optional: `recipientName`, `phone`,
`district`, `postalCode`, `latitude`, `longitude`, `notes`, `isPrimary`.

The first address for a user always becomes primary. Setting `isPrimary: true`
unsets the previous primary in the same RPC.

Returns `201` with the mapped address. `latitude` is limited to `-90..90` and
`longitude` to `-180..180`.

### 2.5 `PATCH /api/profile/addresses/{id}`

Same fields as create, all optional. An empty patch returns
`400 INVALID_INPUT`. Missing or non-owned addresses return
`404 ADDRESS_NOT_FOUND`.

### 2.6 `DELETE /api/profile/addresses/{id}`

Deletes an owned address. Deleting the primary address selects the newest
remaining address as primary; if none remain, the user has no primary address.

```json
{
  "data": {
    "deletedId": "22222222-2222-4222-8222-222222222222",
    "newPrimaryId": "33333333-3333-4333-8333-333333333333"
  }
}
```

### 2.7 `POST /api/profile/addresses/{id}/primary`

Marks the owned address as the only primary address and returns the address.

### 2.8 `GET /api/favorites`

Returns restaurant and product favorites. Display names come from snapshots when
the target is hidden or inactive.

```json
{
  "data": {
    "items": [
      {
        "id": "44444444-4444-4444-8444-444444444444",
        "type": "product",
        "createdAt": "2026-01-03T00:00:00.000Z",
        "isAvailable": false,
        "unavailableReason": "PRODUCT_UNAVAILABLE",
        "restaurantId": "55555555-5555-4555-8555-555555555555",
        "productId": "66666666-6666-4666-8666-666666666666",
        "restaurantName": "Warung Snapshot",
        "productName": "Menu Snapshot",
        "restaurantSlug": null
      }
    ]
  }
}
```

`unavailableReason` is `null`, `RESTAURANT_UNAVAILABLE`, or
`PRODUCT_UNAVAILABLE`.

### 2.9 `POST /api/favorites`

```json
{ "type": "restaurant", "restaurantId": "..." }
```

or

```json
{ "type": "product", "productId": "..." }
```

Only active targets can be added. Re-adding an existing favorite returns the
existing item. Missing target returns `404 TARGET_NOT_FOUND`.

### 2.10 `DELETE /api/favorites/{id}`

Deletes an owned favorite. Missing or non-owned rows return
`404 FAVORITE_NOT_FOUND`.

### 2.11 `GET /api/history`

Query: `page`, `pageSize`, `activityType` (`search`, `restaurant_view`,
`product_view`, `comparison`).

```json
{
  "data": {
    "items": [
      {
        "id": "77777777-7777-4777-8777-777777777777",
        "activityType": "search",
        "queryText": "nasi goreng",
        "restaurantId": null,
        "productId": null,
        "restaurantName": null,
        "productName": null,
        "createdAt": "2026-01-04T00:00:00.000Z"
      }
    ],
    "pagination": { "page": 1, "pageSize": 20, "total": 1 }
  }
}
```

### 2.12 `POST /api/history`

Search:

```json
{ "activityType": "search", "query": "nasi goreng" }
```

Restaurant view:

```json
{ "activityType": "restaurant_view", "restaurantId": "..." }
```

Product view or comparison:

```json
{ "activityType": "product_view", "productId": "..." }
```

Names are snapshotted when the activity is created. Comparison history contains
only names, not prices or discounts.

## 3. Price comparison

### 3.1 `POST /api/comparison`

Guest or authenticated. Request:

```json
{
  "productId": "66666666-6666-4666-8666-666666666666",
  "variantOptionIds": ["88888888-8888-4888-8888-888888888888"],
  "voucherCodes": { "gofood": "SAVE10", "grabfood": null },
  "addressId": "22222222-2222-4222-8222-222222222222"
}
```

Address precedence:

1. `addressId` for an owned saved address.
2. Manual `address` object.
3. Saved primary address for an authenticated user.
4. `null` for a guest without an address.

`addressId` and `address` cannot be sent together. A manual address requires
`addressLine` and `city`; it is used for the estimate but is not stored.

Platform availability is conservative:

- Only explicit `available` status qualifies.
- Missing/`unknown` availability returns `AVAILABILITY_UNKNOWN`.
- `unavailable` returns `UNAVAILABLE`.
- A selected variant that is not available returns `VARIANT_UNAVAILABLE`.

Response:

```json
{
  "data": {
    "product": {
      "id": "...",
      "name": "Nasi Goreng",
      "restaurantId": "...",
      "restaurantName": "Warung Nusantara",
      "restaurantSlug": "warung-nusantara",
      "imageUrl": null
    },
    "selection": {
      "variantOptionIds": ["..."],
      "options": [{ "id": "...", "name": "Jumbo", "additionalPrice": 3000 }]
    },
    "address": {
      "id": null,
      "label": "Manual",
      "addressLine": "Jl. Contoh 1",
      "city": "Bandung",
      "source": "manual",
      "stored": false
    },
    "platforms": [
      {
        "platform": { "code": "gofood", "name": "GoFood" },
        "offerId": "...",
        "availability": "available",
        "availabilityUpdatedAt": "2026-01-02T00:00:00.000Z",
        "priceUpdatedAt": "2026-01-02T00:00:00.000Z",
        "basePrice": 20000,
        "currency": "IDR",
        "variantAdjustment": 3000,
        "priceBeforeDiscount": 23000,
        "discountAmount": 2300,
        "priceAfterDiscount": 20700,
        "shippingFee": 10000,
        "serviceFee": 2000,
        "totalEstimate": 32700,
        "totalBasis": "menu_variant_after_voucher_with_fees",
        "feesIncluded": true,
        "isEstimate": true,
        "isCheapest": true
      }
    ],
    "unavailablePlatforms": [],
    "cheapestPlatforms": ["gofood"],
    "comparisonBasis": "menu_variant_voucher_and_platform_fees",
    "feesAvailable": true,
    "comparedAt": "2026-01-05T00:00:00.000Z",
    "message": "..."
  }
}
```

Platforms are ordered GoFood first, then GrabFood. `totalEstimate` includes menu
price, variant adjustments, applied voucher estimate, and backend-provided
shipping/service fees. Demo fee values come from `platforms.shipping_fee` and
`platforms.service_fee` (GoFood 10000/2000; GrabFood 12000/3000). When the
request omits `voucherCodes[platform]`, the backend resolves
`platforms.default_voucher_code` through the voucher RPC; explicit request codes
take precedence. If backend fee configuration is unavailable, fee fields remain
`null`, `feesIncluded`/`feesAvailable` are false, and `totalEstimate` falls back
to menu plus variant minus voucher only.

## 4. Voucher endpoints

### 4.1 `POST /api/vouchers/estimate`

Guest or authenticated.

```json
{ "platformCode": "gofood", "code": "SAVE10", "subtotal": 50000 }
```

Codes are normalized to uppercase before lookup. The response returns
`applied`, `discountAmount`, `afterDiscount`, and a `reason` when not applied:

- `NOT_FOUND`
- `INACTIVE`
- `NOT_STARTED`
- `EXPIRED`
- `MIN_TRANSACTION_NOT_MET`
- `INVALID_VOUCHER`

`isEstimate` is true when the voucher is unverified or start/end dates are
missing. A voucher estimate is never proof of an official platform promotion.

### 4.2 Admin vouchers

`GET /api/admin/vouchers` supports `page`, `pageSize`, `platform`,
`isActive`, `verificationStatus`, and `keyword`/`q`/`search`.

`POST /api/admin/vouchers` opens a voucher. Required: `platformCode`, `code`,
`title`, `discountType` (`nominal`/`percentage`), `discountValue`.

Rules:

- `code` matches `^[A-Z0-9][A-Z0-9_-]{1,63}$` after trimming/uppercasing.
- Percentage `discountValue` is at most 100.
- `maxDiscount` is allowed only for percentage vouchers.
- `minTransaction` defaults to 0.
- `startsAt` and `endsAt` must be valid ISO dates; end must be after start.
- `verificationStatus` is `unverified`, `verified`, or `incomplete`.

`GET`, `PATCH`, and `DELETE /api/admin/vouchers/{id}` read, partially update, or
soft-delete (`isActive: false`) a voucher.

## 5. Admin variant history

### 5.1 `GET /api/admin/offers/{id}/variant-prices`

Query: `page`, `pageSize`, `variantOptionId`.

### 5.2 `POST /api/admin/offers/{id}/variant-prices`

```json
{
  "variantOptionId": "88888888-8888-4888-8888-888888888888",
  "additionalPrice": 3000,
  "currency": "IDR",
  "sourceType": "manual",
  "sourceReference": "admin-input",
  "recordedAt": "2026-01-02T00:00:00.000Z"
}
```

The variant option must belong to the product of the offer. History is
append-only; the latest `recordedAt` wins for comparison.

### 5.3 `GET /api/admin/offers/{id}/variant-availability`

Query: `page`, `pageSize`, `variantOptionId`.

### 5.4 `POST /api/admin/offers/{id}/variant-availability`

```json
{
  "variantOptionId": "88888888-8888-4888-8888-888888888888",
  "status": "available",
  "sourceType": "manual",
  "recordedAt": "2026-01-02T00:00:00.000Z"
}
```

`status` is `available`, `unavailable`, or `unknown`.

## 6. Admin cross-platform mapping

### 6.1 `GET /api/admin/products/{id}/mapping-suggestions`

Optional query: `platform` (platform code or id).

Returns same-restaurant active candidate products that have an active offer on a
platform the target product does not already use. Candidates are ordered by name
score, minimum `0.6`, maximum 5.

```json
{
  "data": {
    "product": { "id": "...", "name": "Nasi Goreng", "restaurantId": "..." },
    "platformFilter": null,
    "threshold": 0.6,
    "total": 1,
    "candidates": [
      {
        "candidateProductId": "...",
        "name": "Nasi Goreng",
        "restaurantId": "...",
        "score": 1,
        "reason": "nama produk identik pada restoran yang sama",
        "platformOffers": [
          {
            "id": "...",
            "platform": { "id": 2, "code": "grabfood", "name": "GrabFood" },
            "externalProductId": "grab-1",
            "productUrl": "https://example.com/grab-1"
          }
        ]
      }
    ]
  }
}
```

### 6.2 `POST /api/admin/products/{id}/mapping/confirm`

```json
{ "sourceProductId": "...", "platformCode": "gofood" }
```

`{id}` is the target product. Both products must be active and belong to the
same restaurant. The source offer must be active; the target must not already
have an active offer for that platform.

Confirmation:

- Copies the latest source price and availability to the target offer.
- Deactivates the source offer.
- Deactivates the source product if it has no remaining active offers.
- Does not automatically move platform variant history
  (`variantDataMoved: false`).

Optional `platform` is accepted as an alias for `platformCode`.

## 7. Main error codes

| Code | Status | Meaning |
|---|---:|---|
| `UNAUTHENTICATED` | 401 | User login required |
| `FORBIDDEN` | 403 | Admin role or database access denied |
| `INVALID_INPUT` | 400 | Invalid request body or field |
| `INVALID_REFERENCE` | 400 | Unknown platform, variant, or reference |
| `ADDRESS_NOT_FOUND` | 404 | Address missing or not owned |
| `FAVORITE_NOT_FOUND` | 404 | Favorite missing or not owned |
| `VOUCHER_NOT_FOUND` | 404 | Voucher missing |
| `OFFER_NOT_FOUND` | 404 | Platform offer missing |
| `OFFER_EXISTS` | 409 | Target offer already active |
| `DUPLICATE_DATA` | 409 | Unique constraint conflict |
| `SPRINT3_SCHEMA_OUTDATED` | 503 | Migration 008 is not applied |
