import { LogOut, UserRound } from "lucide-react";
import { Navigation, type Section } from "./navigation";
import type { ReactNode } from "react";
import type { Owner } from "../../lib/private-api";
import { apiUrl } from "../../lib/api-url";
import { container, iconButton } from "../styles";
import { Radar } from "./radar";

/** Keep identity, navigation and the native logout form on the server. */
export function Workspace({
  owner,
  section,
  children,
}: {
  owner: Owner;
  section: Section;
  children: ReactNode;
}) {
  return (
    <>
      <header className="border-b border-edge bg-[#0c0c11ed]">
        <div
          className={
            container +
            " flex h-16 items-center gap-1 phone:gap-2 tablet:gap-5 split:h-[4.5rem]"
          }
        >
          <div className="flex items-center gap-1 text-lg font-bold tracking-[-.065em] tablet:gap-2 tablet:text-2xl">
            <span className="size-5 phone:size-6 tablet:size-8">
              <Radar />
            </span>
            <span className="max-[30rem]:sr-only">JobRadar</span>
          </div>
          <Navigation section={section} />
          <div className="ml-auto hidden min-w-0 items-center gap-2 tablet:flex">
            <UserRound className="size-8 rounded-full border border-accent/30 bg-accent/10 p-1.5 text-bright" />
            <span className="hidden truncate split:block">
              {owner.name || owner.email}
            </span>
          </div>
          <form method="post" action={apiUrl("/auth/logout")}>
            <button
              className={iconButton}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut />
            </button>
          </form>
        </div>
      </header>
      <main className={container}>{children}</main>
    </>
  );
}
