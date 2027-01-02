import type { SourceRun } from "./types";

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Kyiv",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** Use the same time zone as the owner's incident alerts. */
export function Timestamp({ value }: { value: string }) {
  return (
    <time dateTime={value} title={value}>
      {clock.format(new Date(value))}
    </time>
  );
}

const runners = {
  LOCAL: "Mac",
  GITHUB_ACTIONS: "GitHub Actions",
  MANUAL: "Manual",
};
const states = {
  SUCCESS: ["Success", "text-emerald-300", "bg-emerald-400"],
  FAILED: ["Failed", "text-bright", "bg-accent"],
  PARTIAL: ["Partial", "text-amber-300", "bg-amber-400"],
  RUNNING: ["Running", "text-sky-300", "bg-sky-400"],
  SKIPPED: ["Skipped", "text-muted", "bg-edge"],
  WAITING: ["No runs", "text-muted", "bg-edge"],
} as const;

/** Present text alongside color so that a partial collection is distinguishable at a glance. */
export function Status({ run }: { run?: SourceRun }) {
  const [label, color] = states[run?.status ?? "WAITING"];
  return (
    <span
      className={
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold " +
        color +
        " bg-current/10"
      }
    >
      <span className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

/** The oldest segment is on the left. Text equivalents are in the history below. */
export function Timeline({ runs }: { runs: SourceRun[] }) {
  return (
    <div aria-hidden="true" className="flex flex-row-reverse gap-1">
      {runs.map((run, i) => (
        <span
          key={i}
          className={"h-1.5 flex-1 rounded-full " + states[run.status][2]}
        />
      ))}
    </div>
  );
}

/** Show the provider's safe classification without exposing raw error messages. */
export function Run({ run }: { run: SourceRun }) {
  return (
    <div className="grid gap-1 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="font-medium">{runners[run.trigger]}</span>
        <Timestamp value={run.startedAt} />
      </div>
      <p className="text-muted tabular-nums">
        {run.finishedAt ? (
          <>
            {run.jobsNormalized} processed · {run.jobsCreated} new ·{" "}
            {run.jobsRejected} rejected
          </>
        ) : (
          "Awaiting completion"
        )}
      </p>
      {run.code && (
        <p className="font-mono text-xs text-bright">
          {run.code}
          {run.httpStatus && " · HTTP " + run.httpStatus}
        </p>
      )}
    </div>
  );
}
