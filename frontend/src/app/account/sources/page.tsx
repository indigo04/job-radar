import { System } from "../../../features/sources/system";
import { RefreshCw } from "lucide-react";
import { Workspace } from "../../../components/layout/workspace";
import { title, panel } from "../../../components/styles";
import { SignIn } from "../../../features/auth/sign-in";
import { SourceCard, grid } from "../../../features/sources/source-card";
import type {
  SourceHealth,
  SystemHealth,
} from "../../../features/sources/types";
import { readWorkspace } from "../../../lib/private-api";

/** Read one uncached snapshot only when the owner opens or refreshes this page. */
export default async function SourcesPage() {
  const workspace = await readWorkspace<{
    sources: SourceHealth[];
    system: SystemHealth;
  }>("/sources/health");
  if (!workspace) return <SignIn />;
  return (
    <Workspace owner={workspace.owner} section="sources">
      <section className="my-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h1 className={title}>Source health</h1>
          <form action="/account/sources">
            <button className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-edge bg-control px-3 text-sm font-medium hover:border-accent">
              <RefreshCw className="size-4" />
              Refresh
            </button>
          </form>
        </div>
        <p className="mb-5 text-sm text-muted">
          Kyiv time · Up to 10 runs per source, newest on the right. Freshness
          checks without a collection are omitted.
        </p>
        <System data={workspace.data.system} />
        {workspace.data.sources.length ? (
          <div className={grid}>
            {workspace.data.sources.map((source) => (
              <SourceCard key={source.name} source={source} />
            ))}
          </div>
        ) : (
          <p className={panel + " p-6 text-muted"}>No sources enabled.</p>
        )}
      </section>
    </Workspace>
  );
}
