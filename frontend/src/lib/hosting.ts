type HostingEnvironment = Record<string, string | undefined>;

/** Keep the Google flow and host-only session on the production dashboard origin.
 * Server reads go straight to the trusted API. Never relay the scraper's internal routes.
 */
export function browserRewrites(env: HostingEnvironment) {
  if (env.JOBRADAR_API_URL !== "/api/v1") {
    if (env.VERCEL_ENV === "production") {
      throw new Error("Set JOBRADAR_API_URL=/api/v1 on Vercel");
    }
    return [];
  }
  const base = env.JOBRADAR_INTERNAL_API_URL;
  if (
    !base ||
    !/^https:\/\/[a-z0-9]+(?:-[a-z0-9]+)*\.up\.railway\.app\/api\/v1$/.test(
      base,
    )
  ) {
    throw new Error(
      "Expected the HTTPS Railway API in JOBRADAR_INTERNAL_API_URL",
    );
  }
  return [
    "/auth/google",
    "/auth/google/callback",
    "/auth/logout",
    "/profile",
    "/profile/history",
    "/profile/telegram",
    "/profile/opened",
  ].map((path) => ({ source: "/api/v1" + path, destination: base + path }));
}
