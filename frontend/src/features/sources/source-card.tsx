import { lowVolume } from "./volume";
import { ChevronDown } from "lucide-react";
import { panel } from "../../components/styles";
import { display } from "../vacancies/format";
import { Run, Status, Timeline, Timestamp } from "./run";
import type { SourceHealth } from "./types";

export const grid =
  "grid items-start gap-4 tablet:grid-cols-2 wide:grid-cols-3";

/** Keep the latest attempt visible and disclose older attempts without client JavaScript. */
export function SourceCard({ source }: { source: SourceHealth }) {
  const [latest, ...previous] = source.runs;
  const name = display(source.name);
  return (
    <article className={panel + " p-4 split:p-5"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{name}</h2>
        <Status run={latest} />
      </div>
      <p className="mt-2 mb-4 text-sm text-muted">
        Last success ·{" "}
        {source.lastSuccessAt ? (
          <Timestamp value={source.lastSuccessAt} />
        ) : (
          "Never"
        )}
      </p>
      {lowVolume(source) && (
        <p className="mb-3 text-sm text-amber-200">
          Low volume · Three collections at or below 25% of the previous median.
        </p>
      )}
      {latest ? (
        <>
          <Timeline runs={source.runs} />
          <div className="mt-4">
            <Run run={latest} />
          </div>
          {previous.length > 0 && (
            <details className="group mt-4 border-t border-edge">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between pt-2 text-sm font-medium text-bright [&::-webkit-details-marker]:hidden">
                Earlier runs ({previous.length})
                <ChevronDown className="size-4 group-open:rotate-180" />
              </summary>
              <ol className="divide-y divide-edge">
                {previous.map((run, i) => (
                  <li
                    className="grid justify-items-start gap-2 py-3 [&>div]:w-full"
                    key={i}
                  >
                    <Status run={run} />
                    <Run run={run} />
                  </li>
                ))}
              </ol>
            </details>
          )}
        </>
      ) : (
        <p className="text-sm text-muted">Waiting for the first collection.</p>
      )}
    </article>
  );
}
