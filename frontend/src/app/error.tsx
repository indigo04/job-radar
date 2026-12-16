"use client";

import Link from "next/link";
import { primary } from "../components/styles";

/** Next retries the failed server render. Keep internal API errors out of the UI. */
export default function RouteError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <main
      role="alert"
      className="m-auto grid w-[90%] max-w-md justify-items-center gap-5 text-center"
    >
      <h1 className="text-3xl">Could not load JobRadar</h1>
      <p className="text-muted">Check your connection and try again.</p>
      <button className={primary} onClick={retry}>
        Try again
      </button>
      <Link className="text-bright" href="/account">
        All vacancies
      </Link>
    </main>
  );
}
