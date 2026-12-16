import SearchResults from "@/features/explore/components/search-results";
import { exploreService } from "@/features/explore/services";

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; platform?: string; sort?: string; page?: string }> }) {
  const params = await searchParams;
  const { restaurants, categories } = await exploreService.getExploreContent();
  return <SearchResults restaurants={restaurants} categories={categories} initialQuery={params.q ?? ""} initialCategory={params.category ?? "all"} initialPlatform={params.platform ?? "all"} initialSort={params.sort ?? "name"} initialPage={Number(params.page) || 1} />;
}
