const SUBMISSION_STATUSES = new Set([
  "pending_approval",
  "revision_requested",
  "approved",
  "rejected",
  "pending_payment",
  "expired",
  "cancelled",
]);

export class OperationalStatsServiceError extends Error {
  constructor(message, { code = "OPERATIONAL_STATS_ERROR", status = 500, cause } = {}) {
    super(message, { cause });
    this.name = "OperationalStatsServiceError";
    this.code = code;
    this.status = status;
  }
}

function fail(message, code, status = 500, cause) {
  throw new OperationalStatsServiceError(message, { code, status, cause });
}

function assertClient(client) {
  if (!client || typeof client.rpc !== "function") {
    fail("Service database client tidak tersedia", "DATABASE_CLIENT_UNAVAILABLE", 503);
  }
}

function nonNegativeInteger(value, fieldName) {
  const normalized = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(normalized) || normalized < 0) {
    fail(
      `Database mengembalikan ${fieldName} yang tidak valid`,
      "INVALID_OPERATIONAL_STATS_RESPONSE",
      503
    );
  }
  return normalized;
}

function requiredIsoDate(value, fieldName) {
  if (typeof value !== "string" || value.trim() === "") {
    fail(
      `Database mengembalikan ${fieldName} yang tidak valid`,
      "INVALID_OPERATIONAL_STATS_RESPONSE",
      503
    );
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    fail(
      `Database mengembalikan ${fieldName} yang tidak valid`,
      "INVALID_OPERATIONAL_STATS_RESPONSE",
      503
    );
  }
  return parsed.toISOString();
}

function mapStats(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    fail("Database mengembalikan statistik operasional yang tidak valid", "INVALID_OPERATIONAL_STATS_RESPONSE", 503);
  }

  if (!Array.isArray(payload.submissionsByStatus)) {
    fail("Database mengembalikan ringkasan status pengajuan yang tidak valid", "INVALID_OPERATIONAL_STATS_RESPONSE", 503);
  }

  const seenStatuses = new Set();
  const submissionsByStatus = payload.submissionsByStatus.map((row) => {
    if (
      !row ||
      typeof row !== "object" ||
      Array.isArray(row) ||
      !SUBMISSION_STATUSES.has(row.status) ||
      seenStatuses.has(row.status)
    ) {
      fail("Database mengembalikan status pengajuan yang tidak valid", "INVALID_OPERATIONAL_STATS_RESPONSE", 503);
    }
    seenStatuses.add(row.status);
    return {
      status: row.status,
      count: nonNegativeInteger(row.count, `count ${row.status}`),
    };
  });

  if (seenStatuses.size !== SUBMISSION_STATUSES.size) {
    fail("Database tidak mengembalikan seluruh status pengajuan", "INVALID_OPERATIONAL_STATS_RESPONSE", 503);
  }

  const totalSubmissions = submissionsByStatus.reduce((sum, row) => sum + row.count, 0);
  const reportedTotal = nonNegativeInteger(payload.totalSubmissions, "totalSubmissions");
  if (reportedTotal !== totalSubmissions) {
    fail("Total pengajuan tidak konsisten dengan ringkasan status", "INVALID_OPERATIONAL_STATS_RESPONSE", 503);
  }

  return {
    activePromotions: nonNegativeInteger(payload.activePromotions, "activePromotions"),
    totalSubmissions,
    submissionsByStatus,
    generatedAt: requiredIsoDate(payload.generatedAt, "generatedAt"),
  };
}

/** Reads only P3-owned operational aggregates; P2 core catalog metrics stay separate. */
export async function getP3OperationalStats(serviceClient) {
  assertClient(serviceClient);

  let response;
  try {
    response = await serviceClient.rpc("get_p3_operational_stats");
  } catch (cause) {
    fail("Gagal mengambil statistik operasional P3", "OPERATIONAL_STATS_QUERY_FAILED", 503, cause);
  }

  if (response?.error) {
    fail("Database gagal mengambil statistik operasional P3", "OPERATIONAL_STATS_QUERY_FAILED", 503, response.error);
  }

  return mapStats(response?.data);
}

export const P3_SUBMISSION_STATUSES = Object.freeze([
  "pending_approval",
  "revision_requested",
  "approved",
  "rejected",
  "pending_payment",
  "expired",
  "cancelled",
]);
