import { Clock3 } from "lucide-react";
import type { WeeklyOpeningHours } from "@/features/explore/services/explore-service";
import { summarizeOpeningHours } from "@/features/explore/utils/restaurant-display";

export default function OpeningHours({
  openingHours,
}: {
  openingHours?: WeeklyOpeningHours | null;
}) {
  return (
    <div className="w-full border-t border-bite-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-semibold text-bite-ink">
          <Clock3 aria-hidden="true" className="shrink-0" size={15} />
          Jam operasional
        </p>
        <p className="text-sm text-bite-muted">
          {summarizeOpeningHours(openingHours)}
        </p>
      </div>
    </div>
  );
}
