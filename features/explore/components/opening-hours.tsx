import { Clock3 } from "lucide-react";
import type { WeeklyOpeningHours } from "@/features/explore/services/explore-service";
import { summarizeOpeningHours } from "@/features/explore/utils/restaurant-display";

export default function OpeningHours({
  openingHours,
}: {
  openingHours?: WeeklyOpeningHours | null;
}) {
  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-1.5 text-sm text-bite-muted">
        <p className="flex items-center gap-1.5">
          <Clock3 aria-hidden="true" className="shrink-0" size={15} />
          Opening hours
        </p>
        <p>
          {summarizeOpeningHours(openingHours)}
        </p>
      </div>
    </div>
  );
}
