import { choose } from "./choose";
import { expect, test, type Page } from "@playwright/test";
import { jobs } from "./fixtures.mts";
import { authenticate } from "./session";
/** Check internal scrolling surfaces too. An overflowing panel can mask broken layout. */
async function checkWidth(page: Page) {
  const overflow = await page.evaluate(() => {
    const nodes = document.querySelectorAll(
      "html, main, header, form, article, section, fieldset, section a, fieldset > div > div",
    );
    return [...nodes]
      .filter((n) => n.scrollWidth > n.clientWidth + 1)
      .map((n) => n.className || n.nodeName);
  });
  expect(overflow).toEqual([]);
}

for (const [width, height] of [
  [320, 568],
  [360, 800],
  [390, 844],
  [600, 900],
  [768, 1024],
  [820, 1180],
  [960, 720],
  [1024, 768],
  [1180, 820],
  [1280, 800],
  [1440, 960],
  [1920, 1080],
  [2560, 1440],
  [3840, 2160],
  [5120, 2880],
]) {
  test(
    "responsive dashboard " + width + "x" + height,
    async ({ page, baseURL }, info) => {
      await page.setViewportSize({ width, height });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await authenticate(page, baseURL!);
      // A browser GET to the private API would indicate a regression to client fetching.
      await page.route("**/api/v1/**", (route) => {
        errors.push(route.request().url());
        return route.abort();
      });
      const capture = async (name: string) => {
        await checkWidth(page);
        if (process.env.JOBRADAR_SCREENSHOTS)
          await page.screenshot({ path: info.outputPath(name + ".png") });
      };
      await page.goto("/");
      await expect(page.getByText("Sign in with Google")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await capture("entry");
      await page.goto("/account");
      const cards = page.locator(
        'section[aria-label="Vacancy list"] a[href*="job="]',
      );
      await expect(cards).toHaveCount(jobs.length);
      const detail = page.getByRole("article", { includeHidden: true });
      if (width >= 960)
        await expect(page.getByText("Match breakdown")).toBeVisible();
      else await expect(detail).toBeHidden();
      await expect(cards.first()).toBeVisible();
      await capture("dashboard");
      if (width >= 3840) {
        const titleSize = await cards
          .first()
          .locator("strong")
          .evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
        expect(titleSize).toBeGreaterThanOrEqual(30);
        expect(
          (await page.locator("main").boundingBox())!.width,
        ).toBeGreaterThanOrEqual(3000);
      }
      if (width <= 672)
        await page.getByRole("button", { name: "Filters" }).click();
      const roles = page.getByRole("combobox", { name: "All roles" });
      await roles.click();
      const menu = page.getByRole("listbox");
      await expect(menu).toBeVisible();
      await expect(menu.getByRole("option", { selected: true })).toHaveText(
        "All roles",
      );
      await expect(roles).toBeInViewport({ ratio: 1 });
      await menu.getByRole("option", { name: "Frontend" }).hover();
      // A rotating SVG has a larger bounding box mid-transition. Measure the resting chevron.
      await roles.evaluate(async (button) => {
        await Promise.all(
          button
            .getAnimations({ subtree: true })
            .map((animation) => animation.finished),
        );
      });
      const inset = await roles.evaluate(
        (button) =>
          button.getBoundingClientRect().right -
          button.querySelector("svg")!.getBoundingClientRect().right,
      );
      expect(inset).toBeGreaterThanOrEqual(12);
      const bounds = (await menu.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      expect(bounds.y).toBeGreaterThanOrEqual(0);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(height);
      await capture("roles");
      await page.keyboard.press("Escape");
      await expect(roles).toBeFocused();
      await choose(page, "Any score", "50+ points");
      await expect(page).toHaveURL(/minScore=50/);
      await expect(cards).toHaveCount(jobs.length);
      await checkWidth(page);
      const first = await cards.first().boundingBox();
      const second = await cards.nth(1).boundingBox();
      expect(first!.y === second!.y).toBe(width > 672 && width < 960);
      await cards.last().click();
      await expect(detail.getByText(jobs[4].description)).toBeVisible();
      await checkWidth(page);
      if (width < 960)
        await page.getByRole("link", { name: "All vacancies" }).click();
      await cards.first().click();
      const open = page.getByRole("link", { name: "Open vacancy page" });
      await expect(open).toHaveAttribute("href", "/jobs/" + jobs[0].id);
      await capture("selected");
      const selectedUrl = page.url();
      await open.click();
      await expect(page).toHaveURL("/jobs/" + jobs[0].id);
      await expect(
        page.getByRole("link", { name: "Original listing" }),
      ).toHaveAttribute("target", "_blank");
      await expect(
        page.getByRole("heading", { name: jobs[0].title, level: 1 }),
      ).toBeVisible();
      await expect(page.getByText("Listed skills")).toBeVisible();
      await capture("vacancy");
      await page.goBack();
      await expect(page).toHaveURL(selectedUrl);
      await expect(open).toBeVisible();
      await page.getByRole("link", { name: "Profile" }).click();
      await choose(page, "Codex level", "Expert");
      await expect(page.getByText("Unsaved changes")).toBeVisible();
      await capture("profile");
      expect(errors).toEqual([]);
    },
  );
}
