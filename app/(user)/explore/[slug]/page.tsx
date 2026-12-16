import { notFound } from "next/navigation";
import RestaurantMenuExperience from "@/features/explore/components/restaurant-menu-experience";
import { exploreService } from "@/features/explore/services";

interface RestaurantDetailPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateStaticParams() {
  const { restaurants } = await exploreService.getExploreContent();
  return restaurants.map((restaurant) => ({ slug: restaurant.slug }));
}

export default async function RestaurantDetailPage({
  params,
  searchParams,
}: RestaurantDetailPageProps) {
  const { slug } = await params;
  const rawState = await searchParams;
  const navigationState = Object.fromEntries(Object.entries(rawState).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const restaurant = await exploreService.getRestaurantBySlug(slug);

  if (!restaurant) {
    notFound();
  }

  return <RestaurantMenuExperience restaurant={restaurant} navigationState={navigationState} />;
}
