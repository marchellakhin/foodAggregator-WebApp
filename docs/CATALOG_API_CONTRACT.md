# Bite N Byte Catalog API Contract — Contoh Response (Sprint 1)

Status: **contoh kontrak untuk P1/P3**. Endpoint katalog belum diimplementasikan
(scope implementasi ada di Sprint 2). Contoh di bawah memakai data dari
`supabase/seed.sql` dan mengikuti format response P2:

- Sukses: `{ "data": ... }`
- Error: `{ "error": { "code": "...", "message": "...", "details"?: ... } }`

Konvensi:

- `id` adalah UUID string (kecuali `platform.id` yang berupa bigint).
- `price` adalah number (IDR), bukan string berformat.
- `currency` adalah `"IDR"`.
- Timestamp memakai ISO 8601 UTC (`2026-12-12T00:00:00.000Z`).
- Semua data seed adalah **DEMO**, bukan data aktual atau mitra resmi.
- `imageUrl` dan `productUrl` bernilai `null` pada seed (tidak memakai aset
  platform atau foto palsu).

## 1. GET /api/categories

```json
{
  "data": {
    "items": [
      {
        "id": "22222222-2222-4222-8222-222222222201",
        "name": "Makanan Utama",
        "description": "Kategori contoh Bite N Byte untuk data DEMO. Bukan data katalog aktual."
      },
      {
        "id": "22222222-2222-4222-8222-222222222202",
        "name": "Minuman",
        "description": "Kategori contoh Bite N Byte untuk data DEMO. Bukan data katalog aktual."
      },
      {
        "id": "22222222-2222-4222-8222-222222222203",
        "name": "Camilan",
        "description": "Kategori contoh Bite N Byte untuk data DEMO. Bukan data katalog aktual."
      }
    ]
  }
}
```

## 2. GET /api/restaurants?page=1&pageSize=20

```json
{
  "data": {
    "items": [
      {
        "id": "11111111-1111-4111-8111-111111111101",
        "name": "DEMO Dapur Pandan Semarang",
        "description": "Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.",
        "address": "Jl. Contoh Demo No. 1, Semarang (alamat fiktif)",
        "imageUrl": null,
        "isActive": true
      },
      {
        "id": "11111111-1111-4111-8111-111111111102",
        "name": "DEMO Warung Melati Semarang",
        "description": "Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.",
        "address": "Jl. Contoh Demo No. 2, Semarang (alamat fiktif)",
        "imageUrl": null,
        "isActive": true
      }
    ],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "total": 2
    }
  }
}
```

## 3. GET /api/restaurants/{id}

```json
{
  "data": {
    "id": "11111111-1111-4111-8111-111111111101",
    "name": "DEMO Dapur Pandan Semarang",
    "description": "Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.",
    "address": "Jl. Contoh Demo No. 1, Semarang (alamat fiktif)",
    "imageUrl": null,
    "isActive": true,
    "products": [
      {
        "id": "33333333-3333-4333-8333-333333333301",
        "name": "DEMO Nasi Ayam Panggang Sambal",
        "categoryId": "22222222-2222-4222-8222-222222222201",
        "isActive": true
      },
      {
        "id": "33333333-3333-4333-8333-333333333302",
        "name": "DEMO Es Teh Manis",
        "categoryId": "22222222-2222-4222-8222-222222222202",
        "isActive": true
      }
    ]
  }
}
```

## 4. GET /api/restaurants/{id}/products

Daftar menu per restoran. Harga di sini adalah ringkasan offer; detail varian
ada di endpoint produk.

```json
{
  "data": {
    "items": [
      {
        "id": "33333333-3333-4333-8333-333333333301",
        "name": "DEMO Nasi Ayam Panggang Sambal",
        "description": "Menu fiktif untuk data DEMO Bite N Byte. Bukan menu atau harga aktual.",
        "imageUrl": null,
        "category": {
          "id": "22222222-2222-4222-8222-222222222201",
          "name": "Makanan Utama"
        },
        "platforms": [
          {
            "code": "gofood",
            "name": "GoFood",
            "price": 28000,
            "currency": "IDR",
            "availability": "available"
          },
          {
            "code": "grabfood",
            "name": "GrabFood",
            "price": 29500,
            "currency": "IDR",
            "availability": "available"
          }
        ]
      }
    ],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "total": 2
    }
  }
}
```

## 5. GET /api/products/{id}

Contoh produk yang terhubung ke GoFood **dan** GrabFood melalui satu identitas
produk Bite N Byte (bukan dua produk terpisah).

```json
{
  "data": {
    "id": "33333333-3333-4333-8333-333333333301",
    "restaurantId": "11111111-1111-4111-8111-111111111101",
    "restaurantName": "DEMO Dapur Pandan Semarang",
    "categoryId": "22222222-2222-4222-8222-222222222201",
    "name": "DEMO Nasi Ayam Panggang Sambal",
    "description": "Menu fiktif untuk data DEMO Bite N Byte. Bukan menu atau harga aktual.",
    "imageUrl": null,
    "isActive": true,
    "variantGroups": [
      {
        "id": "44444444-4444-4444-8444-444444444401",
        "name": "Ukuran Porsi (DEMO)",
        "isRequired": true,
        "minSelect": 1,
        "maxSelect": 1,
        "options": [
          {
            "id": "55555555-5555-4555-8555-555555555501",
            "name": "Regular (DEMO)",
            "additionalPrice": 0
          },
          {
            "id": "55555555-5555-4555-8555-555555555502",
            "name": "Large (DEMO)",
            "additionalPrice": 5000
          }
        ]
      },
      {
        "id": "44444444-4444-4444-8444-444444444402",
        "name": "Level Pedas (DEMO)",
        "isRequired": true,
        "minSelect": 1,
        "maxSelect": 1,
        "options": [
          {
            "id": "55555555-5555-4555-8555-555555555503",
            "name": "Tidak Pedas (DEMO)",
            "additionalPrice": 0
          },
          {
            "id": "55555555-5555-4555-8555-555555555504",
            "name": "Sedang (DEMO)",
            "additionalPrice": 0
          },
          {
            "id": "55555555-5555-4555-8555-555555555505",
            "name": "Pedas (DEMO)",
            "additionalPrice": 0
          }
        ]
      }
    ],
    "platformOffers": [
      {
        "id": "66666666-6666-4666-8666-666666666601",
        "platform": {
          "id": 1,
          "code": "gofood",
          "name": "GoFood"
        },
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
        }
      },
      {
        "id": "66666666-6666-4666-8666-666666666602",
        "platform": {
          "id": 2,
          "code": "grabfood",
          "name": "GrabFood"
        },
        "externalProductId": "demo-grabfood-nasi-ayam-001",
        "productUrl": null,
        "isActive": true,
        "latestPrice": {
          "price": 29500,
          "currency": "IDR",
          "recordedAt": "2026-12-12T00:00:00.000Z",
          "sourceType": "demo"
        },
        "latestAvailability": {
          "status": "available",
          "recordedAt": "2026-12-12T00:00:00.000Z",
          "sourceType": "demo"
        }
      }
    ]
  }
}
```

## 6. Error contoh

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Produk tidak ditemukan"
  }
}
```

Endpoint katalog final beserta pagination, sorting, dan filter akan ditetapkan
di Sprint 2. Dokumen ini hanya menetapkan **bentuk data** agar P1 dapat memakai
mock dan P3 dapat memakai ID katalog yang sama.
