import { primary } from "../../components/styles";
import { Radar } from "../../components/layout/radar";
import { apiUrl } from "../../lib/api-url";
import { ArrowUpRight } from "lucide-react";

/** Use the same owner sign-in screen for a new visit and an expired vacancy link. */
export function SignIn({
  jobId,
  archive,
}: {
  jobId?: string;
  archive?: boolean;
}) {
  const destination = jobId
    ? "?jobId=" + jobId
    : archive
      ? "?view=archive"
      : "";
  return (
    <main className="m-auto w-[90%] max-w-sm py-8 text-center">
      <div
        className="relative mx-auto mb-2 grid aspect-square w-[70vw] max-w-72 place-items-center"
        aria-hidden="true"
      >
        <svg
          className="absolute inset-0 size-full text-accent drop-shadow-[0_0_5px_#ff1b46b0]"
          viewBox="-170 -170 340 340"
          fill="none"
          stroke="currentColor"
        >
          {Array.from({ length: 48 }, (_, i) => (
            <ellipse
              key={i}
              cx="90"
              cy="0"
              rx="48"
              ry="78"
              transform={"rotate(" + i * 7.5 + ") rotate(38 90 0)"}
            />
          ))}
        </svg>
        <span className="w-[17%]">
          <Radar />
        </span>
      </div>
      <h1 className="text-[clamp(2.3rem,9vw,3.65rem)] font-bold tracking-[-.075em]">
        JobRadar
      </h1>
      <p className="mx-auto mt-4 max-w-[21rem] text-base text-muted">
        Sign in to review vacancies matched to your skills and experience.
      </p>
      <a
        className={primary + " mt-7 w-full py-4 text-base"}
        href={apiUrl("/auth/google") + destination}
      >
        Sign in with Google <ArrowUpRight />
      </a>
    </main>
  );
}
