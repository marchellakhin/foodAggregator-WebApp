import { Suspense } from "react";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import LoadingState from "@/components/ui/loading-state";
import RestaurantMenuExperience from "@/features/explore/components/restaurant-menu-experience";
import { exploreService } from "@/features/explore/services";
import { getCurrentUser } from "@/lib/auth";

interface RestaurantDetailPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default function RestaurantDetailPage(props: RestaurantDetailPageProps) {
  return (
    <Suspense fallback={<LoadingState label="Loading restaurant..." />}>
      <RestaurantDetailContent {...props} />
    </Suspense>
  );
}

async function RestaurantDetailContent({
  params,
  searchParams,
}: RestaurantDetailPageProps) {
  // Restaurant data uses request-time Supabase access. Keep it outside the
  // prerender phase, inside this Suspense boundary.
  await io();

  const { slug } = await params;
  const rawState = await searchParams;
  const navigationState = Object.fromEntries(
    Object.entries(rawState).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  const [restaurant, user] = await Promise.all([
    exploreService.getRestaurantBySlug(slug),
    getCurrentUser(),
  ]);

  if (!restaurant) {
    notFound();
  }

  return (
    <RestaurantMenuExperience
      restaurant={restaurant}
      navigationState={navigationState}
      isAuthenticated={Boolean(user)}
    />
  );
}
