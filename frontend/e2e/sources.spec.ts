import { expect, test } from "@playwright/test";
import { authenticate } from "./session";

test("source history is private, server-rendered and usable from 320px to 4K", async ({
  page,
  baseURL,
}) => {
  const path = "/account/sources";
  expect(await (await page.request.get(path)).text()).not.toContain(
    "HTTP_FORBIDDEN",
  );
  await authenticate(page, baseURL!);
  const html = await (await page.request.get(path)).text();
  expect(html).toContain("HTTP_FORBIDDEN");
  expect(html).not.toContain("A".repeat(43));
  await page.goto("/account");
  await page.getByRole("link", { name: "Sources", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Source health" }),
  ).toBeVisible();
  await expect(page.getByText("GitHub Actions")).toBeHidden();
  await page.getByText("Earlier runs (1)").click();
  await expect(page.getByText("GitHub Actions")).toBeVisible();
  await expect(page.getByText("HTTP_FORBIDDEN · HTTP 403")).toBeVisible();
  for (const width of [320, 368, 480, 673, 768, 1024, 1440, 3840]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll("html,header,nav,article,summary")]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.tagName),
      ),
      String(width),
    ).toEqual([]);
  }
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("GitHub Actions")).toBeHidden();
  await page.context().clearCookies();
  await page.reload();
  await expect(page.getByText("Sign in with Google")).toBeVisible();
});
