import LoadingState from "@/components/ui/loading-state";

export default function ExploreLoading() {
  return (
    <div className="mx-auto max-w-7xl py-20">
      <LoadingState label="Loading restaurants…" />
    </div>
  );
}
