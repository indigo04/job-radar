import { test, expect } from "@playwright/test";
import { authenticate } from "./session";
import { archivedJob } from "./fixtures.mts";

test("preserves only the archive destination when a session expires", async ({
  page,
}) => {
  await page.goto("/account?view=archive&q=private");
  await expect(
    page.getByRole("link", { name: "Sign in with Google" }),
  ).toHaveAttribute("href", /\/auth\/google\?view=archive$/);
  await expect(page.getByText(archivedJob.title)).toHaveCount(0);
});

for (const width of [320, 768, 1440, 3840]) {
  test(
    "keeps archived postings and bookmarks accessible at " + width + "px",
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 900 });
      await authenticate(page, baseURL!);
      await page.goto("/account");
      await page.getByRole("link", { name: "Archive", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: /^Archive\.?$/, level: 1 }),
      ).toBeVisible();
      await expect(page.getByLabel("Sort by")).toHaveText("Last closed");
      const search = page.getByRole("searchbox");
      await search.fill("Frontend");
      await search.press("Enter");
      await expect(page).toHaveURL(/q=Frontend/);
      expect(new URL(page.url()).searchParams.get("view")).toBe("archive");
      await page
        .getByRole("link", { name: /Archived Frontend Developer/ })
        .click();
      const detail = page.getByRole("article", { name: "Vacancy details" });
      await expect(detail.getByText(/DOU marked the listing/)).toBeVisible();
      await expect(
        detail.getByRole("link", { name: "Original listing" }),
      ).toHaveCount(0);
      await detail.locator("summary").click();
      await expect(detail.getByText("Republished")).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      await page.goto("/jobs/" + archivedJob.id);
      await expect(
        page.getByRole("heading", { name: archivedJob.title }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Archive", exact: true }),
      ).toHaveAttribute("href", "/account?view=archive");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    },
  );
}
