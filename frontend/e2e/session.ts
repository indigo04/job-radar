import type { Page } from "@playwright/test";

/** Both local ports see the same host-only cookie, as in the default development setup. */
export async function authenticate(page: Page, url: string) {
  await page.context().addCookies([
    { name: "jr_session", value: "A".repeat(43), httpOnly: true, url },
    { name: "unrelated", value: "private", url },
  ]);
}
