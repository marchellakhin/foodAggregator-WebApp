import test from "node:test";
import assert from "node:assert/strict";

import {
  getP3OperationalStats,
  OperationalStatsServiceError,
  P3_SUBMISSION_STATUSES,
} from "../lib/server/operational/operational-stats.service.js";

const payload = {
  activePromotions: 3,
  totalSubmissions: 28,
  submissionsByStatus: P3_SUBMISSION_STATUSES.map((status, index) => ({
    status,
    count: index + 1,
  })),
  generatedAt: "2026-12-16T07:00:00.000Z",
};

function createClient(response = { data: payload, error: null }) {
  const calls = [];
  return {
    calls,
    async rpc(name, args) {
      calls.push({ name, args });
      return response;
    },
  };
}

test("mengambil statistik operasional P3 melalui RPC agregasi", async () => {
  const client = createClient();
  const result = await getP3OperationalStats(client);

  assert.deepEqual(client.calls, [{ name: "get_p3_operational_stats", args: undefined }]);
  assert.equal(result.activePromotions, 3);
  assert.equal(result.totalSubmissions, 28);
  assert.equal(result.submissionsByStatus.length, 7);
  assert.equal(result.generatedAt, "2026-12-16T07:00:00.000Z");
});

test("menolak client database yang tidak menyediakan RPC", async () => {
  await assert.rejects(
    getP3OperationalStats({}),
    (error) => error instanceof OperationalStatsServiceError
      && error.code === "DATABASE_CLIENT_UNAVAILABLE"
  );
});

test("memetakan error database tanpa membocorkan detail internal", async () => {
  const client = createClient({
    data: null,
    error: { message: "private schema detail" },
  });

  await assert.rejects(
    getP3OperationalStats(client),
    (error) => error instanceof OperationalStatsServiceError
      && error.code === "OPERATIONAL_STATS_QUERY_FAILED"
      && !error.message.includes("private schema detail")
  );
});

test("menolak payload dengan status pengajuan yang tidak lengkap", async () => {
  const client = createClient({
    data: { ...payload, submissionsByStatus: payload.submissionsByStatus.slice(1) },
    error: null,
  });

  await assert.rejects(
    getP3OperationalStats(client),
    (error) => error instanceof OperationalStatsServiceError
      && error.code === "INVALID_OPERATIONAL_STATS_RESPONSE"
  );
});

test("menolak total pengajuan yang tidak konsisten dengan rincian status", async () => {
  const client = createClient({
    data: { ...payload, totalSubmissions: 999 },
    error: null,
  });

  await assert.rejects(
    getP3OperationalStats(client),
    (error) => error instanceof OperationalStatsServiceError
      && error.code === "INVALID_OPERATIONAL_STATS_RESPONSE"
  );
});

test("menolak jumlah negatif atau pecahan", async () => {
  const client = createClient({
    data: { ...payload, activePromotions: -1 },
    error: null,
  });

  await assert.rejects(
    getP3OperationalStats(client),
    (error) => error instanceof OperationalStatsServiceError
      && error.code === "INVALID_OPERATIONAL_STATS_RESPONSE"
  );
});
