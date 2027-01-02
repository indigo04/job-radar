import { test, expect } from "@playwright/test";
import { jobs } from "./fixtures.mts";

/** Simulate a separate owner session and intercept the external tab before it leaves the fixture. */
test("a source click marks only that publication after refresh", async ({
  page,
  baseURL,
  context,
}) => {
  await context.addCookies([
    {
      name: "jr_session",
      value: "B".repeat(43),
      httpOnly: true,
      url: baseURL!,
    },
  ]);
  await context.route("https://example.test/**", (route) =>
    route.fulfill({ body: "Example listing" }),
  );
  await page.route("**/api/v1/profile/opened", async (route) => {
    const request = route.request();
    expect(request.method()).toBe("PUT");
    expect(request.postDataJSON()).toEqual({
      jobId: jobs[0].publications![0].id,
      publishedAt: null,
    });
    const response = await page.request.put(
      "http://127.0.0.1:3188/api/v1/profile/opened",
      { data: request.postDataJSON() },
    );
    await route.fulfill({ response });
  });
  await page.goto("/account");
  const links = page.getByRole("region", { name: "Application links" });
  await expect(links.getByText("Opened")).toHaveCount(0);
  const popup = page.waitForEvent("popup");
  await links.getByRole("link").first().click();
  const tab = await popup;
  await expect(tab).toHaveURL(jobs[0].publications![0].url);
  await tab.close();
  await expect(links.getByText("Opened")).toHaveCount(1);
  await expect(page.getByText("✓ Opened 1/3")).toBeVisible();
  await page.reload();
  await expect(links.getByText("Opened")).toHaveCount(1);
});
