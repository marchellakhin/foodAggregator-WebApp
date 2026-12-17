export const IMPORT_COLUMNS = [
  {
    key: "restaurant_name",
    header: "restaurant_name",
    label: "Nama restoran",
    type: "text",
    required: true,
    maxLength: 200,
    description: "Nama restoran. Wajib diisi.",
    example: "Nasi Liwet Bu Sekar",
  },
  {
    key: "restaurant_description",
    header: "restaurant_description",
    label: "Deskripsi restoran",
    type: "text",
    maxLength: 4000,
    description: "Deskripsi restoran (opsional).",
    example: "Kedai nasi liwet rumahan dengan ayam kampung suwir, sambal terasi, dan lalapan segar.",
  },
  {
    key: "restaurant_address",
    header: "restaurant_address",
    label: "Alamat restoran",
    type: "text",
    maxLength: 1000,
    description:
      "Alamat restoran (opsional). Dipakai bersama nama untuk deteksi duplikat.",
    example: "Jl. Prof. Sudarto No. 12, Banyumanik, Semarang",
  },
  {
    key: "restaurant_image_url",
    header: "restaurant_image_url",
    label: "URL gambar restoran",
    type: "url",
    description: "URL http/https gambar restoran (opsional).",
    example: "https://images.pexels.com/photos/37065217/pexels-photo-37065217.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800",
  },
  {
    key: "restaurant_is_active",
    header: "restaurant_is_active",
    label: "Restoran aktif",
    type: "boolean",
    description: "true/false. Default true jika kosong.",
    example: "true",
  },
  {
    key: "category_name",
    header: "category_name",
    label: "Nama kategori",
    type: "text",
    maxLength: 120,
    description:
      "Nama kategori produk (opsional). Kategori baru dibuat saat commit.",
    example: "Makanan Utama",
  },
  {
    key: "category_description",
    header: "category_description",
    label: "Deskripsi kategori",
    type: "text",
    maxLength: 4000,
    description: "Deskripsi kategori bila kategori baru dibuat (opsional).",
    example: "Aneka nasi, mie, sate, gado-gado, tahu gimbal, dan lauk pilihan yang mengenyangkan.",
  },
  {
    key: "product_name",
    header: "product_name",
    label: "Nama produk",
    type: "text",
    required: true,
    maxLength: 200,
    description: "Nama produk/menu. Wajib diisi.",
    example: "Nasi Liwet Ayam Kampung",
  },
  {
    key: "product_description",
    header: "product_description",
    label: "Deskripsi produk",
    type: "text",
    maxLength: 4000,
    description: "Deskripsi produk (opsional).",
    example: "Nasi liwet gurih dengan ayam kampung suwir, sambal terasi, dan lalapan segar.",
  },
  {
    key: "product_image_url",
    header: "product_image_url",
    label: "URL gambar produk",
    type: "url",
    description: "URL http/https gambar produk (opsional).",
    example: "https://images.pexels.com/photos/37124132/pexels-photo-37124132.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800",
  },
  {
    key: "product_is_active",
    header: "product_is_active",
    label: "Produk aktif",
    type: "boolean",
    description: "true/false. Default true jika kosong.",
    example: "true",
  },
  {
    key: "gofood_external_product_id",
    header: "gofood_external_product_id",
    label: "ID produk GoFood",
    type: "text",
    maxLength: 200,
    description: "ID produk eksternal GoFood (opsional).",
    example: "demo-gofood-import-001",
  },
  {
    key: "gofood_product_url",
    header: "gofood_product_url",
    label: "URL produk GoFood",
    type: "url",
    description: "URL produk GoFood (opsional).",
    example: "",
  },
  {
    key: "gofood_price",
    header: "gofood_price",
    label: "Harga GoFood",
    type: "price",
    description: "Harga GoFood >= 0. Menambah riwayat harga baru.",
    example: "25000",
  },
  {
    key: "gofood_availability",
    header: "gofood_availability",
    label: "Ketersediaan GoFood",
    type: "availability",
    description: "available/unavailable/unknown (opsional).",
    example: "available",
  },
  {
    key: "gofood_is_active",
    header: "gofood_is_active",
    label: "Penawaran GoFood aktif",
    type: "boolean",
    description: "true/false. Default true jika kosong.",
    example: "true",
  },
  {
    key: "grabfood_external_product_id",
    header: "grabfood_external_product_id",
    label: "ID produk GrabFood",
    type: "text",
    maxLength: 200,
    description: "ID produk eksternal GrabFood (opsional).",
    example: "demo-grabfood-import-001",
  },
  {
    key: "grabfood_product_url",
    header: "grabfood_product_url",
    label: "URL produk GrabFood",
    type: "url",
    description: "URL produk GrabFood (opsional).",
    example: "",
  },
  {
    key: "grabfood_price",
    header: "grabfood_price",
    label: "Harga GrabFood",
    type: "price",
    description: "Harga GrabFood >= 0. Menambah riwayat harga baru.",
    example: "26500",
  },
  {
    key: "grabfood_availability",
    header: "grabfood_availability",
    label: "Ketersediaan GrabFood",
    type: "availability",
    description: "available/unavailable/unknown (opsional).",
    example: "available",
  },
  {
    key: "grabfood_is_active",
    header: "grabfood_is_active",
    label: "Penawaran GrabFood aktif",
    type: "boolean",
    description: "true/false. Default true jika kosong.",
    example: "true",
  },
];

export const TEMPLATE_HEADERS = IMPORT_COLUMNS.map((column) => column.header);

export const REQUIRED_COLUMN_KEYS = IMPORT_COLUMNS.filter(
  (column) => column.required
).map((column) => column.key);

export const REPORT_META_COLUMNS = [
  "row_number",
  "status",
  "errors",
  "warnings",
];

export const IGNORED_IMPORT_COLUMNS = new Set([
  ...REPORT_META_COLUMNS,
  "error_messages",
]);

export const AVAILABILITY_VALUES = [
  "available",
  "unavailable",
  "unknown",
];

const HEADER_ALIASES = {
  restaurant_name: [
    "restaurant_name",
    "nama_restoran",
    "nama_resto",
    "restoran",
    "restaurant",
  ],
  restaurant_description: [
    "restaurant_description",
    "deskripsi_restoran",
    "deskripsi_resto",
    "restaurant_desc",
  ],
  restaurant_address: [
    "restaurant_address",
    "alamat_restoran",
    "alamat_resto",
    "alamat",
    "address",
  ],
  restaurant_image_url: [
    "restaurant_image_url",
    "url_gambar_restoran",
    "gambar_restoran",
    "restaurant_image",
  ],
  restaurant_is_active: [
    "restaurant_is_active",
    "restoran_aktif",
    "restaurant_active",
  ],
  category_name: [
    "category_name",
    "nama_kategori",
    "kategori",
    "category",
  ],
  category_description: [
    "category_description",
    "deskripsi_kategori",
    "category_desc",
  ],
  product_name: [
    "product_name",
    "nama_produk",
    "nama_menu",
    "produk",
    "product",
    "menu",
  ],
  product_description: [
    "product_description",
    "deskripsi_produk",
    "deskripsi_menu",
    "product_desc",
  ],
  product_image_url: [
    "product_image_url",
    "url_gambar_produk",
    "gambar_produk",
    "product_image",
  ],
  product_is_active: [
    "product_is_active",
    "produk_aktif",
    "product_active",
    "menu_aktif",
  ],
  gofood_external_product_id: [
    "gofood_external_product_id",
    "gofood_id_produk",
    "id_produk_gofood",
  ],
  gofood_product_url: [
    "gofood_product_url",
    "url_produk_gofood",
    "gofood_url",
  ],
  gofood_price: ["gofood_price", "harga_gofood", "harga_gofood_idr"],
  gofood_availability: [
    "gofood_availability",
    "ketersediaan_gofood",
    "gofood_status",
  ],
  gofood_is_active: [
    "gofood_is_active",
    "gofood_aktif",
    "gofood_active",
  ],
  grabfood_external_product_id: [
    "grabfood_external_product_id",
    "grabfood_id_produk",
    "id_produk_grabfood",
  ],
  grabfood_product_url: [
    "grabfood_product_url",
    "url_produk_grabfood",
    "grabfood_url",
  ],
  grabfood_price: [
    "grabfood_price",
    "harga_grabfood",
    "harga_grabfood_idr",
  ],
  grabfood_availability: [
    "grabfood_availability",
    "ketersediaan_grabfood",
    "grabfood_status",
  ],
  grabfood_is_active: [
    "grabfood_is_active",
    "grabfood_aktif",
    "grabfood_active",
  ],
  row_number: ["row_number", "baris", "no_baris"],
  status: ["status", "status_baris"],
  errors: ["errors", "error", "kesalahan"],
  warnings: ["warnings", "warning", "peringatan"],
  error_messages: ["error_messages", "pesan_error", "pesan_kesalahan"],
};

export function normalizeHeader(header) {
  return String(header ?? "")
    .replace(/^\uFEFF/, "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const ALIAS_LOOKUP = new Map();

for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
  for (const alias of aliases) {
    ALIAS_LOOKUP.set(normalizeHeader(alias), key);
  }
}

export function canonicalizeHeader(header) {
  const normalized = normalizeHeader(header);
  return ALIAS_LOOKUP.get(normalized) ?? normalized;
}

export function buildTemplateRow() {
  return IMPORT_COLUMNS.map((column) => column.example ?? "");
}
