import type { SourceHealth } from "./types";

/** Compare three successful scheduled snapshots with the preceding five.
 * Incremental feeds may legitimately return no detail pages during their cache window.
 */
export function lowVolume({ name, runs }: SourceHealth) {
  if (name === "WEB3_CAREER" || name === "ROBOTA_UA") return false;
  const samples = runs
    .filter((run) => run.trigger !== "MANUAL" && run.status !== "RUNNING")
    .slice(0, 8);
  if (samples.length < 8 || samples.some((run) => run.status !== "SUCCESS"))
    return false;
  const median = samples
    .slice(3)
    .map((run) => run.jobsNormalized)
    .sort((a, b) => a - b)[2];
  return (
    median >= 4 &&
    samples.slice(0, 3).every((run) => run.jobsNormalized * 4 <= median)
  );
}
