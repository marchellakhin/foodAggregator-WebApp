const ADDRESS_STOPWORDS = new Set([
  "jl",
  "jalan",
  "no",
  "nomor",
  "rt",
  "rw",
  "kel",
  "kelurahan",
  "kec",
  "kecamatan",
  "kota",
  "kabupaten",
  "provinsi",
  "indonesia",
]);

export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(value) {
  const normalized = normalizeText(value);
  return normalized ? normalized.split(" ") : [];
}

function bigrams(value) {
  const normalized = normalizeText(value).replace(/\s+/g, "");
  const result = [];

  for (let index = 0; index < normalized.length - 1; index += 1) {
    result.push(normalized.slice(index, index + 2));
  }

  return result;
}

export function diceCoefficient(a, b) {
  const left = bigrams(a);
  const right = bigrams(b);

  if (left.length === 0 || right.length === 0) {
    return normalizeText(a) === normalizeText(b) && normalizeText(a) !== ""
      ? 1
      : 0;
  }

  const counts = new Map();

  for (const gram of left) {
    counts.set(gram, (counts.get(gram) ?? 0) + 1);
  }

  let overlap = 0;

  for (const gram of right) {
    const count = counts.get(gram) ?? 0;

    if (count > 0) {
      overlap += 1;
      counts.set(gram, count - 1);
    }
  }

  return (2 * overlap) / (left.length + right.length);
}

export function tokenSimilarity(a, b) {
  const left = new Set(tokenize(a));
  const right = new Set(tokenize(b));

  if (left.size === 0 || right.size === 0) {
    return 0;
  }

  let intersection = 0;

  for (const token of left) {
    if (right.has(token)) {
      intersection += 1;
    }
  }

  return intersection / new Set([...left, ...right]).size;
}

export function normalizeAddress(value) {
  return tokenize(value)
    .filter((token) => !ADDRESS_STOPWORDS.has(token))
    .join(" ");
}

export function restaurantMatchKey(name, address) {
  return `${normalizeText(name)}|${normalizeAddress(address)}`;
}

function nameSimilarity(a, b) {
  return Math.max(diceCoefficient(a, b), tokenSimilarity(a, b));
}

function addressSimilarity(a, b) {
  const left = normalizeAddress(a);
  const right = normalizeAddress(b);

  if (!left && !right) {
    return 1;
  }

  if (!left || !right) {
    return 0.5;
  }

  return Math.max(diceCoefficient(left, right), tokenSimilarity(left, right));
}

/**
 * Menghasilkan kandidat duplikat restoran berdasarkan nama dan alamat.
 * Mengembalikan maksimal tiga kandidat dengan skor tertinggi.
 */
export function findDuplicateCandidates(values, existingRestaurants) {
  const name = values?.restaurant_name;
  const address = values?.restaurant_address;
  const normalizedName = normalizeText(name);

  if (!normalizedName) {
    return [];
  }

  const candidates = [];

  for (const restaurant of existingRestaurants ?? []) {
    if (!restaurant?.id) {
      continue;
    }

    const existingName = normalizeText(restaurant.name);
    const existingAddress = normalizeAddress(restaurant.address);
    const rowAddress = normalizeAddress(address);
    const nameScore = nameSimilarity(normalizedName, existingName);
    const addressScore = addressSimilarity(rowAddress, existingAddress);

    let score = 0;
    let reason = null;

    if (normalizedName === existingName && rowAddress === existingAddress) {
      score = 1;
      reason = "nama dan alamat sama";
    } else if (normalizedName === existingName && !rowAddress && !existingAddress) {
      score = 0.98;
      reason = "nama sama dan alamat sama-sama kosong";
    } else if (normalizedName === existingName) {
      score = 0.9 + addressScore * 0.08;
      reason =
        addressScore >= 0.8
          ? "nama sama dan alamat mirip"
          : "nama sama";
    } else if (rowAddress && existingAddress && rowAddress === existingAddress && nameScore >= 0.6) {
      score = 0.82 + nameScore * 0.1;
      reason = "alamat sama dan nama mirip";
    } else if (nameScore >= 0.82) {
      score = 0.65 + nameScore * 0.2 + addressScore * 0.1;
      reason = "nama mirip";
    }

    if (score >= 0.75) {
      candidates.push({
        restaurantId: restaurant.id,
        name: restaurant.name,
        address: restaurant.address ?? null,
        score: Math.round(Math.min(score, 1) * 100) / 100,
        reason,
      });
    }
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

export function findDuplicateProduct(values, existingProducts) {
  const normalizedName = normalizeText(values?.product_name);

  if (!normalizedName) {
    return null;
  }

  const found = (existingProducts ?? []).find(
    (product) => normalizeText(product.name) === normalizedName
  );

  if (!found) {
    return null;
  }

  return {
    productId: found.id,
    name: found.name,
  };
}
