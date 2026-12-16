import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { apiUrl } from "./api-url";

export type Owner = { name: string | null; email: string };

/** Forward only the host-only session, never the browser's other cookies or a service key.
 * An absent/expired session is distinct from missing data and unexpected backend failures.
 */
export async function readPrivate<T>(path: string): Promise<T | null> {
  const jar = await cookies();
  const session = jar.get("__Host-jr_session") ?? jar.get("jr_session");
  if (!session || !/^[A-Za-z0-9_-]{43}$/.test(session.value)) return null;
  const base = process.env.JOBRADAR_INTERNAL_API_URL ?? apiUrl("");
  const response = await fetch(base.replace(/\/$/, "") + path, {
    headers: { Cookie: session.name + "=" + session.value },
    cache: "no-store",
    redirect: "error",
    // Allow a sleeping Railway instance to start before the first private read.
    signal: AbortSignal.timeout(90_000),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("JobRadar API unavailable");
  return response.json();
}

/** Verify the owner before asking for a page of private data. */
export async function readWorkspace<T>(path: string) {
  const owner = await readPrivate<Owner>("/auth/me");
  if (!owner) return null;
  const data = await readPrivate<T>(path);
  return data ? { owner, data } : null;
}
