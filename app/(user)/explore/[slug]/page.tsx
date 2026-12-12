import { notFound } from "next/navigation";
import RestaurantMenuExperience from "@/features/explore/components/restaurant-menu-experience";
import { exploreService } from "@/features/explore/services";

interface RestaurantDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const { restaurants } = await exploreService.getExploreContent();
  return restaurants.map((restaurant) => ({ slug: restaurant.slug }));
}

export default async function RestaurantDetailPage({
  params,
}: RestaurantDetailPageProps) {
  const { slug } = await params;
  const restaurant = await exploreService.getRestaurantBySlug(slug);

  if (!restaurant) {
    notFound();
  }

  return <RestaurantMenuExperience restaurant={restaurant} />;
}
