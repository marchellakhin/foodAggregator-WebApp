import { Suspense } from "react";
import { io } from "next/cache";
import LoadingState from "@/components/ui/loading-state";
import ExploreExperience from "@/features/explore/components/explore-experience";
import { exploreService } from "@/features/explore/services";

type ExplorePageProps = {
  searchParams: Promise<{ q?: string; category?: string }>;
};

export default function ExplorePage({ searchParams }: ExplorePageProps) {
  return (
    <Suspense fallback={<LoadingState label="Loading restaurant..." />}>
      <ExploreContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ExploreContent({ searchParams }: ExplorePageProps) {
  // The catalog query (including Supabase internals) must run after the
  // prerender phase because it depends on request-time data.
  await io();

  const params = await searchParams;
  const content = await exploreService.getExploreContent();

  return (
    <ExploreExperience
      content={content}
      initialQuery={params.q ?? ""}
      initialCategory={params.category ?? "all"}
    />
  );
}
