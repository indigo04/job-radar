import { describe, expect, it } from "vitest";
import { browserRewrites } from "../src/lib/hosting";

const env = {
  VERCEL_ENV: "production",
  JOBRADAR_API_URL: "/api/v1",
  JOBRADAR_INTERNAL_API_URL: "https://job-radar.up.railway.app/api/v1",
};

describe("same-origin browser API", () => {
  it("only forwards browser operations and preserves the versioned paths", () => {
    expect(browserRewrites(env)).toEqual(
      [
        "auth/google",
        "auth/google/callback",
        "auth/logout",
        "profile",
        "profile/history",
        "profile/telegram",
        "profile/opened",
      ].map((path) => ({
        source: "/api/v1/" + path,
        destination: env.JOBRADAR_INTERNAL_API_URL + "/" + path,
      })),
    );
  });

  it("leaves local routing intact and fails closed on a missing production base", () => {
    expect(browserRewrites({})).toEqual([]);
    expect(() => browserRewrites({ VERCEL_ENV: "production" })).toThrow(
      "JOBRADAR_API_URL",
    );
  });

  it.each([
    undefined,
    "https://api.onrender.com/api/v1",
    "https://up.railway.app/api/v1",
    "https://api.up.railway.app:8443/api/v1",
    "http://api.up.railway.app/api/v1",
    "https://secret@api.up.railway.app/api/v1",
    "https://api.up.railway.app.example.org/api/v1",
    "https://api.up.railway.app/api/v1?test=1",
    "https://api.up.railway.app/api/v1/internal",
  ])("rejects invalid destinations before building", (url) => {
    expect(() =>
      browserRewrites({ ...env, JOBRADAR_INTERNAL_API_URL: url }),
    ).toThrow("JOBRADAR_INTERNAL_API_URL");
  });
});
