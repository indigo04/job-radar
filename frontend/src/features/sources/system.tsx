import { panel } from "../../components/styles";
import type { SystemHealth } from "./types";
import { Timestamp } from "./run";

/** Compare server timestamps to avoid skew from the device clock. */
export function System({ data }: { data: SystemHealth }) {
  const age =
    data.lastAutomaticAt === null
      ? null
      : Math.floor(
          (Date.parse(data.measuredAt) - Date.parse(data.lastAutomaticAt)) /
            60000,
        );
  return (
    <section
      aria-label="System snapshot"
      className={
        panel +
        " mb-5 grid grid-cols-2 gap-4 p-4 text-sm tabular-nums split:grid-cols-4 split:p-5"
      }
    >
      <div>
        <p className="text-muted">Automatic scraper</p>
        <strong
          className={age !== null && age >= 60 ? "text-bright" : "text-ink"}
        >
          {age === null ? "No results" : age + " min ago"}
        </strong>
      </div>
      <div>
        <p className="text-muted">API process · RSS</p>
        <strong>{(data.memoryBytes / 1048576).toFixed(1)} MiB</strong>
      </div>
      <div>
        <p className="text-muted">PostgreSQL</p>
        <strong>
          {(data.databaseBytes / 1048576).toFixed(1)} MiB · {data.databaseMs} ms
        </strong>
      </div>
      <div>
        <p className="text-muted">API uptime</p>
        <strong>{Math.floor(data.uptimeSeconds / 60)} min</strong>
      </div>
      <p className="col-span-full border-t border-edge pt-3 text-xs text-muted">
        Measured <Timestamp value={data.measuredAt} /> · Kyiv time. Memory and
        database size reflect current usage.
      </p>
    </section>
  );
}
