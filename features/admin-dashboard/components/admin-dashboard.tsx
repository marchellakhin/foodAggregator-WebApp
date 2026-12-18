"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type Core = { totalUsers: number; totalRestaurants: number; totalProducts: number; generatedAt: string };
type Operations = { activePromotions: number; totalSubmissions: number; submissionsByStatus: Array<{ status: string; count: number }>; generatedAt: string };
type DashboardResults = {
  core: PromiseSettledResult<Core>;
  operations: PromiseSettledResult<Operations>;
};

const cards = [
  ["Users", "totalUsers"],
  ["Restaurants", "totalRestaurants"],
  ["Menu items", "totalProducts"],
  ["Submissions", "totalSubmissions"],
  ["Active promotions", "activePromotions"],
] as const;

async function fetchDashboardStats(): Promise<DashboardResults> {
  const [core, operations] = await Promise.allSettled([
    apiRequest<Core>("/api/admin/stats"),
    apiRequest<Operations>("/api/admin/operational/stats"),
  ]);
  return { core, operations };
}

function getDashboardError({ core, operations }: DashboardResults) {
  const failures = [core, operations].filter((item) => item.status === "rejected");
  return failures
    .map((item) => item.status === "rejected"
      ? item.reason instanceof Error ? item.reason.message : "Statistics could not be loaded."
      : "")
    .filter(Boolean)
    .join(" · ");
}

export default function AdminDashboard() {
  const [core, setCore] = useState<Core | null>(null);
  const [ops, setOps] = useState<Operations | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  function applyResults(results: DashboardResults) {
    if (results.core.status === "fulfilled") setCore(results.core.value);
    if (results.operations.status === "fulfilled") setOps(results.operations.value);
    setError(getDashboardError(results));
  }

  async function load() {
    setLoading(true);
    setError("");
    try {
      applyResults(await fetchDashboardStats());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetchDashboardStats()
      .then((results) => {
        if (!active) return;
        if (results.core.status === "fulfilled") setCore(results.core.value);
        if (results.operations.status === "fulfilled") setOps(results.operations.value);
        setError(getDashboardError(results));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const values = { ...core, ...ops };

  return (
    <section className="space-y-6">
      <h1 className="text-3xl font-extrabold text-bite-ink">Dashboard</h1>
      {error && (
        <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
          {error}
          <button onClick={() => void load()} className="ml-3 font-bold underline">Retry</button>
        </div>
      )}
      {loading ? (
        <Card className="p-5 text-sm text-bite-muted">Loading dashboard…</Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {cards.filter(([, key]) => typeof values[key] === "number").map(([label, key]) => (
              <Card key={key}>
                <p className="text-sm text-bite-muted">{label}</p>
                <p className="mt-2 text-3xl font-extrabold text-bite-ink">{values[key]}</p>
              </Card>
            ))}
          </div>
          {ops && (
            <Card>
              <h2 className="font-bold">Submission status</h2>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {ops.submissionsByStatus.map((row) => (
                  <div key={row.status} className="rounded-xl bg-bite-surface p-3">
                    <p className="text-xs text-bite-muted">{row.status.replaceAll("_", " ")}</p>
                    <p className="mt-1 text-xl font-bold">{row.count}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-3">
        {[
          ["/admin/submissions", "Submissions"],
          ["/admin/promotions", "Promotion packages"],
          ["/admin/invoices", "Invoices"],
          ["/admin/refunds", "Refunds"],
          ["/admin/catalog/operations", "Catalog operations"],
        ].map(([href, label]) => (
          <Link key={href} href={href} className="rounded-xl border border-bite-border bg-white px-4 py-3 text-sm font-semibold">
            {label}
          </Link>
        ))}
      </div>
    </section>
  );
}
