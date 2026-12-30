import { useEffect, useState } from "react";
import { History, Send } from "lucide-react";
import { panel } from "../../components/styles";
import type { ProfileSnapshot } from "./types";
import { Versions, type Version } from "./versions";
import { Telegram, type Receipt } from "./telegram";

type Section = "history" | "telegram";
type Props = {
  endpoint: string;
  current: ProfileSnapshot["profile"];
  locked: boolean;
  restore: (value: ProfileSnapshot["profile"]) => void;
};

/** Fetch sensitive lists on demand and isolate responses when switching panels. */
function ActivityList({
  section,
  endpoint,
  ...props
}: Props & { section: Section }) {
  const [data, setData] = useState<Version[] | Receipt[] | string>("Loading…");
  const url = endpoint + "/" + section;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url, {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 409) {
          setData("Telegram is disabled.");
          return;
        }
        if (!response.ok) throw Error();
        setData(await response.json());
      } catch {
        setData("Could not load activity. Close and reopen to try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [url]);
  return (
    <div
      className={
        panel +
        " mt-2 max-h-[60dvh] space-y-3 overflow-auto p-4 text-sm text-muted"
      }
    >
      {typeof data === "string" ? (
        data
      ) : section === "history" ? (
        <Versions {...props} items={data as Version[]} />
      ) : (
        <Telegram url={url} items={data as Receipt[]} />
      )}
    </div>
  );
}

/** Open one private view at a time and return to the editor after loading a snapshot. */
export function Activity(props: Props) {
  const [section, setSection] = useState<Section | null>(null);
  const control =
    "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-control aria-expanded:bg-control aria-expanded:text-bright";
  return (
    <div className="col-span-full min-w-0">
      <div className="flex flex-wrap gap-1">
        <button
          className={control}
          aria-expanded={section === "history"}
          onClick={() => setSection(section === "history" ? null : "history")}
        >
          <History size={16} />
          Version history
        </button>
        <button
          className={control}
          aria-expanded={section === "telegram"}
          onClick={() => setSection(section === "telegram" ? null : "telegram")}
        >
          <Send size={16} />
          Telegram deliveries
        </button>
      </div>
      {section && (
        <ActivityList
          key={section}
          section={section}
          {...props}
          restore={(profile) => {
            props.restore(profile);
            setSection(null);
          }}
        />
      )}
    </div>
  );
}
