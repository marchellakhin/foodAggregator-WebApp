const CORE_STAT_TABLES = Object.freeze([
  Object.freeze({ table: "profiles", field: "totalUsers" }),
  Object.freeze({ table: "restaurants", field: "totalRestaurants" }),
  Object.freeze({ table: "products", field: "totalProducts" }),
]);

export class AdminStatsServiceError extends Error {
  constructor(
    message,
    { code = "ADMIN_STATS_ERROR", status = 500, cause } = {}
  ) {
    super(message, { cause });
    this.name = "AdminStatsServiceError";
    this.code = code;
    this.status = status;

    if (cause) {
      this.cause = cause;
    }
  }
}

function assertClient(serviceClient) {
  if (!serviceClient || typeof serviceClient.from !== "function") {
    throw new AdminStatsServiceError("Service database client tidak tersedia", {
      code: "DATABASE_CLIENT_UNAVAILABLE",
      status: 503,
    });
  }
}

function nonNegativeCount(value, field) {
  const normalized = typeof value === "number" ? value : Number(value);

  if (!Number.isSafeInteger(normalized) || normalized < 0) {
    throw new AdminStatsServiceError(
      `Database mengembalikan ${field} yang tidak valid`,
      {
        code: "INVALID_ADMIN_STATS_RESPONSE",
        status: 503,
      }
    );
  }

  return normalized;
}

async function countTableRows(serviceClient, { table, field }) {
  let response;

  try {
    response = await serviceClient
      .from(table)
      .select("id", { count: "exact", head: true });
  } catch (cause) {
    throw new AdminStatsServiceError("Gagal mengambil statistik inti", {
      code: "ADMIN_STATS_QUERY_FAILED",
      status: 503,
      cause,
    });
  }

  if (response?.error) {
    throw new AdminStatsServiceError("Gagal mengambil statistik inti", {
      code: "ADMIN_STATS_QUERY_FAILED",
      status: 503,
      cause: response.error,
    });
  }

  return nonNegativeCount(response?.count, field);
}

/** Reads P2-owned core dashboard aggregates only; P3 operational metrics stay separate. */
export async function getAdminCoreStats(
  serviceClient,
  { now = new Date() } = {}
) {
  assertClient(serviceClient);

  const counts = await Promise.all(
    CORE_STAT_TABLES.map((stat) => countTableRows(serviceClient, stat))
  );

  return {
    totalUsers: counts[0],
    totalRestaurants: counts[1],
    totalProducts: counts[2],
    generatedAt: now.toISOString(),
  };
}
