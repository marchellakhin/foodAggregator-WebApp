import ExploreExperience from "@/features/explore/components/explore-experience";
import { exploreService } from "@/features/explore/services";

export default async function ExplorePage() {
  const content = await exploreService.getExploreContent();

  return <ExploreExperience content={content} />;
}
