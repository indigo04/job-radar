/** Public browser address of the versioned API, resolved when Next.js renders the page. */
export function apiUrl(path: string) {
  const base = process.env.JOBRADAR_API_URL ?? "http://localhost:4000/api/v1";
  return base.replace(/\/$/, "") + path;
}
