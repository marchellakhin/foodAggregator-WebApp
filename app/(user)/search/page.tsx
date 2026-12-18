import { Suspense } from "react";
import { io } from "next/cache";
import LoadingState from "@/components/ui/loading-state";
import SearchResults from "@/features/explore/components/search-results";
import { exploreService } from "@/features/explore/services";

type SearchPageProps = {
  searchParams: Promise<{
    q?: string;
    category?: string;
    platform?: string;
    sort?: string;
    page?: string;
  }>;
};

export default function SearchPage({ searchParams }: SearchPageProps) {
  return (
    <Suspense fallback={<LoadingState label="Memuat hasil pencarian..." />}>
      <SearchContent searchParams={searchParams} />
    </Suspense>
  );
}

async function SearchContent({ searchParams }: SearchPageProps) {
  await io();

  const params = await searchParams;
  const { restaurants, categories } = await exploreService.getExploreContent();

  return (
    <SearchResults
      restaurants={restaurants}
      categories={categories}
      initialQuery={params.q ?? ""}
      initialCategory={params.category ?? "all"}
      initialPlatform={params.platform ?? "all"}
      initialSort={params.sort ?? "name"}
      initialPage={Number(params.page) || 1}
    />
  );
}
