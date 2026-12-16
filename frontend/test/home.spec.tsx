import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import Home from "../src/app/page";
import RootLayout, { metadata } from "../src/app/layout";

// Next generates these CSS variables at build time. Rendering must remain offline.
vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "geist-sans" }),
  Geist_Mono: () => ({ variable: "geist-mono" }),
}));

describe("Server-rendered landing page", () => {
  it("wraps the page in the English document with both font variables", () => {
    const html = renderToStaticMarkup(
      <RootLayout params={Promise.resolve({})}>
        <p>Child content</p>
      </RootLayout>,
    );
    expect(html).toContain('<html lang="en"');
    expect(html).toContain("geist-sans geist-mono");
    expect(html).toContain("<p>Child content</p>");
    expect(metadata.title).toBe("JobRadar");
  });

  it("renders sign-in links and keeps private content out of static HTML", () => {
    vi.stubEnv("JOBRADAR_API_URL", undefined);
    try {
      const start = renderToStaticMarkup(<Home />);
      expect(start).toContain(
        'href="http://localhost:4000/api/v1/auth/google"',
      );
      expect(start).toContain("Sign in with Google");
      vi.stubEnv("JOBRADAR_API_URL", "https://api.example.org/api/v1/");
      const html = renderToStaticMarkup(<Home />);
      expect(renderToStaticMarkup(<Home />)).toContain(
        'href="https://api.example.org/api/v1/auth/google"',
      );
      expect(html).not.toContain("jr_session");
      expect(html).not.toContain("Bearer");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
