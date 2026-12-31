import Link from "next/link";
import {
  Archive,
  BriefcaseBusiness,
  ChevronLeft,
  SlidersHorizontal,
} from "lucide-react";
export type Section =
  "vacancies" | "profile" | "archive" | "detail" | "archiveDetail";
const nav =
  "flex items-center gap-2 border-b-2 border-transparent text-muted hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink aria-[current=page]:[&>svg]:text-accent";

/** Keep the editor chunk off the dashboard until its link is followed. */
export function Navigation({ section }: { section: Section }) {
  return section === "detail" || section === "archiveDetail" ? (
    <Link
      className="ml-auto flex min-h-11 items-center gap-1 text-sm font-semibold text-bright tablet:ml-5"
      href={section === "archiveDetail" ? "/account?view=archive" : "/account"}
    >
      <ChevronLeft />
      {section === "archiveDetail" ? "Archive" : "All vacancies"}
    </Link>
  ) : (
    <nav
      aria-label="Workspace"
      className="ml-auto flex h-full gap-2 text-[.8rem] phone:gap-4 tablet:ml-6 tablet:gap-8 tablet:text-sm max-tablet:[&_svg]:hidden"
    >
      <Link
        className={nav}
        aria-current={section === "vacancies" ? "page" : undefined}
        href="/account"
        prefetch={false}
      >
        <BriefcaseBusiness />
        Vacancies
      </Link>
      <Link
        className={nav}
        aria-current={section === "archive" ? "page" : undefined}
        href="/account?view=archive"
        prefetch={false}
      >
        <Archive />
        Archive
      </Link>
      <Link
        className={nav}
        aria-current={section === "profile" ? "page" : undefined}
        href="/account/profile"
        prefetch={false}
      >
        <SlidersHorizontal />
        Profile
      </Link>
    </nav>
  );
}
