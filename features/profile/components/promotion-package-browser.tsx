
"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type Package = {
  id: string;
  name: string;
  description: string | null;
  priceAmount: number;
  currency: string;
  durationDays: number;
  terms: string;
};

type Restaurant = { id: string; name: string; slug: string | null };

type PackageBrowserData = {
  packages: Package[];
  restaurants: Restaurant[];
};

const NO_DESCRIPTION = "No description provided.";

async function fetchPackageBrowserData(
  packageId?: string
): Promise<Package | PackageBrowserData> {
  if (packageId) {
    const [selectedPackage, restaurantResponse] = await Promise.all([
      apiRequest<Package>(`/api/umkm/promotion-packages/${packageId}`),
      apiRequest<{ items: Restaurant[] }>(
        "/api/restaurants?page=1&pageSize=100"
      ),
    ]);

    return {
      ...selectedPackage,
      restaurants: restaurantResponse.items,
    } as Package & { restaurants: Restaurant[] };
  }

  const [packages, restaurants] = await Promise.all([
    apiRequest<Package[]>("/api/umkm/promotion-packages"),
    apiRequest<{ items: Restaurant[] }>(
      "/api/restaurants?page=1&pageSize=100"
    ),
  ]);

  return { packages, restaurants: restaurants.items };
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function PromotionPackageBrowser({
  packageId,
}: {
  packageId?: string;
}) {
  const router = useRouter();
  const [items, setItems] = useState<Package[]>([]);
  const [selected, setSelected] = useState<Package | null>(null);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [restaurantId, setRestaurantId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  function applyData(data: Package | PackageBrowserData) {
    if (packageId) {
      const detail = data as Package & {
        restaurants: Restaurant[];
      };

      setSelected(detail);
      setRestaurants(detail.restaurants);
      return;
    }

    const catalog = data as PackageBrowserData;
    setItems(catalog.packages);
    setRestaurants(catalog.restaurants);
  }

  async function load() {
    setBusy(true);
    setError("");

    try {
      applyData(await fetchPackageBrowserData(packageId));
    } catch (caught) {
      setError(
        errorMessage(caught, "Promotion packages could not be loaded.")
      );
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;

    fetchPackageBrowserData(packageId)
      .then((data) => {
        if (!active) return;

        if (packageId) {
          const detail = data as Package & {
            restaurants: Restaurant[];
          };

          setSelected(detail);
          setRestaurants(detail.restaurants);
        } else {
          const catalog = data as PackageBrowserData;
          setItems(catalog.packages);
          setRestaurants(catalog.restaurants);
        }
      })
      .catch((caught: unknown) => {
        if (active) {
          setError(
            errorMessage(caught, "Promotion packages could not be loaded.")
          );
        }
      })
      .finally(() => {
        if (active) setBusy(false);
      });

    return () => {
      active = false;
    };
  }, [packageId]);

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!selected || !restaurantId || !title.trim() || !startsAt) {
      setError(
        "Complete the restaurant, promotion title, and start date fields."
      );
      return;
    }

    setBusy(true);
    setError("");

    try {
      const submission = await apiRequest<{ id: string }>(
        "/api/umkm/submissions/promotion",
        {
          method: "POST",
          body: JSON.stringify({
            restaurantId,
            packageId: selected.id,
            promotionTitle: title.trim(),
            promotionDescription: description.trim() || null,
            startsAt: new Date(startsAt).toISOString(),
          }),
        }
      );

      router.push(`/umkm/submissions/${submission.id}`);
    } catch (caught) {
      setError(errorMessage(caught, "The submission could not be sent."));
    } finally {
      setBusy(false);
    }
  }

  if (packageId) {
    return (
      <section className="mx-auto max-w-4xl space-y-5">
        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 p-4 text-sm text-red-800"
          >
            {error}
            <button
              onClick={() => void load()}
              className="ml-3 font-bold underline"
              type="button"
            >
              Try again
            </button>
          </div>
        )}

        {selected && (
          <>
            <Card>
              <p className="text-sm font-semibold text-bite-tomato">
                Promotion package
              </p>
              <h1 className="mt-1 text-3xl font-extrabold">
                {selected.name}
              </h1>
              <p className="mt-3 text-bite-muted">
                {selected.description || NO_DESCRIPTION}
              </p>
              <p className="mt-4 text-2xl font-extrabold">
                {selected.currency}{" "}
                {selected.priceAmount.toLocaleString("en-US")}
              </p>
              <p className="mt-1 text-sm">
                Duration: {selected.durationDays} days
              </p>
              {selected.terms && (
                <p className="mt-4 whitespace-pre-wrap text-sm text-bite-muted">
                  {selected.terms}
                </p>
              )}
            </Card>

            <Card>
              <h2 className="text-xl font-bold">Submit promotion</h2>
              <p className="mt-1 text-sm text-bite-muted">
                Submissions require review. Invoices and payments are only
                available after an Admin issues the invoice.
              </p>

              <form onSubmit={submit} className="mt-4 grid gap-4">
                <label className="text-sm font-semibold">
                  Restaurant
                  <select
                    required
                    value={restaurantId}
                    onChange={(event) => setRestaurantId(event.target.value)}
                    className="mt-1 min-h-11 w-full rounded-xl border px-3"
                  >
                    <option value="">Select a restaurant</option>
                    {restaurants.map((restaurant) => (
                      <option key={restaurant.id} value={restaurant.id}>
                        {restaurant.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-sm font-semibold">
                  Promotion title
                  <input
                    required
                    maxLength={200}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    className="mt-1 min-h-11 w-full rounded-xl border px-3"
                  />
                </label>

                <label className="text-sm font-semibold">
                  Description
                  <textarea
                    maxLength={5000}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    className="mt-1 min-h-24 w-full rounded-xl border p-3"
                  />
                </label>

                <label className="text-sm font-semibold">
                  Promotion start
                  <input
                    required
                    type="datetime-local"
                    value={startsAt}
                    onChange={(event) => setStartsAt(event.target.value)}
                    className="mt-1 min-h-11 w-full rounded-xl border px-3"
                  />
                </label>

                {error && (
                  <p role="alert" className="text-sm text-red-700">
                    {error}
                  </p>
                )}

                <button
                  disabled={busy}
                  className="min-h-10 rounded-xl bg-bite-tomato px-5 font-bold text-white disabled:opacity-50"
                >
                  {busy ? "Submitting…" : "Submit promotion"}
                </button>
              </form>
            </Card>
          </>
        )}

        {busy && !selected && (
          <Card className="p-5 text-sm text-bite-muted">
            Loading package…
          </Card>
        )}
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Promotion packages</h1>
        <p className="mt-2 text-sm text-bite-muted">
          Choose the promotion package that fits your needs.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
          <button
            onClick={() => void load()}
            className="ml-3 font-bold underline"
            type="button"
          >
            Try again
          </button>
        </div>
      )}

      {busy && items.length === 0 ? (
        <Card className="p-5 text-sm text-bite-muted">
          Loading packages…
        </Card>
      ) : items.length === 0 ? (
        <Card className="p-8 text-center text-sm text-bite-muted">
          No active packages yet.
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <Card key={item.id} className="flex flex-col">
              <h2 className="text-xl font-bold">{item.name}</h2>
              <p className="mt-2 flex-1 text-sm text-bite-muted">
                {item.description || NO_DESCRIPTION}
              </p>
              <p className="mt-4 text-xl font-extrabold">
                {item.currency} {item.priceAmount.toLocaleString("en-US")}
              </p>
              <p className="mt-1 text-xs text-bite-muted">
                {item.durationDays} days
              </p>
              <Link
                href={`/umkm/packages/${item.id}`}
                className="mt-4 inline-flex min-h-9 items-center justify-center rounded-xl bg-bite-tomato px-4 text-sm font-bold text-white"
              >
                View details &amp; submit
              </Link>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
