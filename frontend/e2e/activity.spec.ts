import { test, expect } from "@playwright/test";
import { authenticate } from "./session";

/** Verify the owner can inspect sensitive actions without sending a message or saving a profile. */
test("previews a previous profile and reviews a missing receipt at 320px", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await authenticate(page, baseURL!);
  const writes: string[] = [];
  await page.route("**/api/v1/profile/**", async (route) => {
    const request = route.request();
    if (request.method() !== "GET") writes.push(request.method());
    const date = "2026-12-30T10:00:00.000Z";
    const history = request.url().endsWith("history");
    await route.fulfill({
      json: history
        ? [
            {
              replacedAt: date,
              profile: {
                sharedSkills: [],
                tracks: [{ role: "FULLSTACK", skills: ["Docker"] }],
                skillLevels: { Docker: "basic" },
              },
            },
          ]
        : [
            {
              id: "test",
              title: "Frontend Engineer",
              company: "Example",
              updatedAt: date,
              attempts: 1,
              status: "FAILED",
              retried: false,
              reason: "Delivery unconfirmed",
            },
          ],
    });
  });
  await page.goto("/account/profile");
  const click = async (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Version history");
  await page.locator("summary").filter({ hasText: "Before" }).click();
  await click("Load as draft");
  await expect(page.getByLabel("Docker level")).toHaveText("Basic");
  await click("Discard draft");
  await expect(page.getByLabel("CSS level")).toHaveText("Intermediate");
  await click("Telegram deliveries");
  await click("Review retry");
  await expect(page.getByText(/Check the bot chat/)).toBeVisible();
  await click("Cancel");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  expect(writes).toEqual([]);
});
