import Link from "next/link";
import { primary } from "../styles";

/** Use a consistent recovery target without exposing API responses. */
export function Missing({ message }: { message: string }) {
  return (
    <main className="m-auto grid w-[90%] max-w-md justify-items-center gap-5 text-center">
      <span className="font-mono text-bright">404</span>
      <h1 className="text-3xl">{message}</h1>
      <Link className={primary} href="/account">
        All vacancies
      </Link>
    </main>
  );
}
