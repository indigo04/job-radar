import { Sparkles } from "lucide-react";
import { display } from "../format";
import type { Assessment } from "../types";
import { Gauge } from "./score-gauge";
import { Metrics } from "./metrics";
import { Evidence } from "./skill-evidence";
const locations: Record<string, string> = {
  relocation: "Relocation is mentioned in the listing.",
  remote: "Remote work is available.",
  "remote-region-to-confirm":
    "Remote role with regional restrictions. Check eligible countries.",
  "location-to-confirm":
    "Confirm whether remote work or relocation is possible.",
  "local-only-or-relocation-unavailable":
    "Local candidates only or relocation unavailable.",
};

/** Render the best track using the backend's stored evidence. */
export function Breakdown({
  match,
  score,
}: {
  match: Assessment;
  score: number;
}) {
  return (
    <section
      aria-label="Match breakdown"
      className="rounded-xl border border-[#522532] bg-linear-to-br from-[#261319] via-[#19141b] to-[#18161e] p-4 @min-[33rem]:p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="text-bright" />
        <h3>Match breakdown</h3>
        <span className="font-mono text-xs tracking-wider text-[#ff8593] uppercase @min-[20rem]:ml-auto">
          {display(match.role)}
        </span>
      </div>
      <div className="mx-1 my-6 flex flex-col items-center gap-6 @min-[28rem]:flex-row @min-[33rem]:gap-[7%]">
        <Gauge score={score} />
        <Metrics criteria={match.criteria} />
      </div>
      <div className="space-y-1 text-[.81rem] text-muted">
        {Object.values(match.criteria).some((c) => !c.assessed) && (
          <p>* Insufficient information. Half points assigned.</p>
        )}
        {match.locationReason && <p>{locations[match.locationReason]}</p>}
      </div>
      <Evidence skills={match.skills} />
    </section>
  );
}
