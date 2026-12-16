import ExploreExperience from "@/features/explore/components/explore-experience";
import { exploreService } from "@/features/explore/services";

export default async function ExplorePage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string }> }) {
  const params = await searchParams;
  const content = await exploreService.getExploreContent();

  return <ExploreExperience content={content} initialQuery={params.q ?? ""} initialCategory={params.category ?? "all"} />;
}
