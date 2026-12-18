import test from "node:test";
import assert from "node:assert/strict";

import {
  AdminStatsServiceError,
  getAdminCoreStats,
} from "../lib/server/catalog/admin-stats.service.js";
import { handleGetAdminCoreStats } from "../lib/server/catalog/admin-stats-route-handler.js";
import { createFakeSupabase } from "./helpers/fake-supabase.mjs";

const NOW = new Date("2026-12-16T07:00:00.000Z");
const ADMIN_USER = { id: "11111111-1111-4111-8111-111111111111" };
const SERVICE_CLIENT = { from() {} };

function adminDependencies(overrides = {}) {
  return {
    createSessionClientImpl: async () => ({ auth: "session" }),
    getCurrentUserImpl: async () => ADMIN_USER,
    getUserRoleImpl: async () => "admin",
    createServiceClientImpl: () => SERVICE_CLIENT,
    ...overrides,
  };
}

test("statistik inti mengembalikan jumlah pengguna, restoran, dan produk", async () => {
  const client = createFakeSupabase({
    tables: {
      profiles: [{ id: "u1" }, { id: "u2" }, { id: "u3" }],
      restaurants: [{ id: "r1" }, { id: "r2" }],
      products: [{ id: "p1" }, { id: "p2" }, { id: "p3" }, { id: "p4" }],
    },
  });

  const result = await getAdminCoreStats(client, { now: NOW });

  assert.deepEqual(result, {
    totalUsers: 3,
    totalRestaurants: 2,
    totalProducts: 4,
    generatedAt: "2026-12-16T07:00:00.000Z",
  });
  assert.deepEqual(
    client.calls.map((call) => call.table),
    ["profiles", "restaurants", "products"]
  );
});

test("statistik inti mengembalikan nol untuk data kosong", async () => {
  const client = createFakeSupabase({
    tables: { profiles: [], restaurants: [], products: [] },
  });

  const result = await getAdminCoreStats(client, { now: NOW });

  assert.equal(result.totalUsers, 0);
  assert.equal(result.totalRestaurants, 0);
  assert.equal(result.totalProducts, 0);
});

test("statistik inti menolak jumlah tidak valid dari database", async () => {
  const client = {
    from() {
      return {
        async select() {
          return { data: null, error: null, count: -1 };
        },
      };
    },
  };

  await assert.rejects(
    getAdminCoreStats(client, { now: NOW }),
    (error) =>
      error instanceof AdminStatsServiceError &&
      error.code === "INVALID_ADMIN_STATS_RESPONSE"
  );
});

test("endpoint statistik inti hanya mengembalikan data untuk Admin", async () => {
  const calls = [];
  const response = await handleGetAdminCoreStats(
    adminDependencies({
      getCurrentUserImpl: async () => {
        calls.push("user");
        return ADMIN_USER;
      },
      getUserRoleImpl: async () => {
        calls.push("role");
        return "admin";
      },
      createServiceClientImpl: () => {
        calls.push("service");
        return SERVICE_CLIENT;
      },
      getAdminCoreStatsImpl: async (client) => {
        calls.push("stats");
        assert.equal(client, SERVICE_CLIENT);
        return {
          totalUsers: 3,
          totalRestaurants: 2,
          totalProducts: 4,
          generatedAt: "2026-12-16T07:00:00.000Z",
        };
      },
    })
  );

  assert.equal(response.status, 200);
  assert.deepEqual(calls, ["user", "role", "service", "stats"]);
  assert.deepEqual(await response.json(), {
    data: {
      totalUsers: 3,
      totalRestaurants: 2,
      totalProducts: 4,
      generatedAt: "2026-12-16T07:00:00.000Z",
    },
  });
});

test("endpoint statistik inti menolak User biasa tanpa membuat service client", async () => {
  let serviceClientCreated = false;
  const response = await handleGetAdminCoreStats(
    adminDependencies({
      getUserRoleImpl: async () => "user",
      createServiceClientImpl: () => {
        serviceClientCreated = true;
        return SERVICE_CLIENT;
      },
      getAdminCoreStatsImpl: async () => {
        throw new Error("should not run");
      },
    })
  );

  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, "FORBIDDEN");
  assert.equal(serviceClientCreated, false);
});

test("endpoint statistik inti menolak tamu tanpa session", async () => {
  let serviceClientCreated = false;
  const response = await handleGetAdminCoreStats(
    adminDependencies({
      getCurrentUserImpl: async () => null,
      createServiceClientImpl: () => {
        serviceClientCreated = true;
        return SERVICE_CLIENT;
      },
    })
  );

  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "UNAUTHENTICATED");
  assert.equal(serviceClientCreated, false);
});

test("endpoint statistik inti memetakan kegagalan menjadi response aman", async () => {
  const response = await handleGetAdminCoreStats(
    adminDependencies({
      getAdminCoreStatsImpl: async () => {
        throw new AdminStatsServiceError("Stats unavailable", {
          code: "ADMIN_STATS_QUERY_FAILED",
          status: 503,
          cause: new Error("private database detail"),
        });
      },
    })
  );

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, "ADMIN_STATS_QUERY_FAILED");
  assert.equal(JSON.stringify(body).includes("private database detail"), false);
});
