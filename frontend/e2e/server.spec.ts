import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { jobs } from "./fixtures.mts";
import { authenticate } from "./session";

test("serves private HTML only with the owner cookie and never serializes that cookie", async ({
  page,
  baseURL,
}) => {
  const path = "/jobs/" + jobs[0].id;
  const guest = await page.request.get(path);
  const denied = await guest.text();
  expect(denied).toContain("Sign in with Google");
  expect(denied).toContain("jobId=" + jobs[0].id);
  expect(denied).not.toContain(jobs[0].title);
  await authenticate(page, baseURL!);
  const html = await (await page.request.get(path)).text();
  expect(html).toContain(jobs[0].title);
  expect(html).toContain("Match breakdown");
  expect(html).not.toContain("A".repeat(43));
  expect(html).not.toContain("127.0.0.1:3188");
  await page.context().clearCookies();
  expect(await (await page.request.get(path)).text()).not.toContain(
    jobs[0].title,
  );
});

test("streams an accessible list skeleton and replaces it with results", async ({
  page,
  baseURL,
}, info) => {
  await authenticate(page, baseURL!);
  await page.goto("/account");
  const search = page.getByLabel("Search vacancies");
  await search.fill("slow");
  await search.press("Enter");
  const status = page
    .getByRole("status")
    .filter({ hasText: "Loading vacancies" });
  await expect(status).toBeVisible();
  if (process.env.JOBRADAR_SCREENSHOTS)
    await page.screenshot({ path: info.outputPath("skeleton.png") });
  await expect(
    page.getByRole("region", { name: "Vacancy list" }),
  ).toBeVisible();
  await expect(status).toBeHidden();
});

test("distinguishes empty searches, missing IDs and unexpected failures with retry", async ({
  page,
  baseURL,
}) => {
  await authenticate(page, baseURL!);
  await page.goto("/account?q=empty");
  await expect(page.getByText("No vacancies found")).toBeVisible();
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page.getByText("5 results")).toBeVisible();
  for (const id of ["bad-id", randomUUID()]) {
    await page.goto("/jobs/" + id);
    await expect(page.getByText("This vacancy is unavailable.")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "All vacancies" }),
    ).toHaveAttribute("href", "/account");
  }
  await page.goto("/account?q=offline-" + randomUUID());
  await expect(
    page.getByRole("heading", { name: "Could not load JobRadar" }),
  ).toBeVisible();
  await expect(page.locator("body")).not.toContainText("internal detail");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("5 results")).toBeVisible();
});

test("restores a filtered preview on reload and browser history navigation", async ({
  page,
  baseURL,
}) => {
  await authenticate(page, baseURL!);
  await page.goto("/account");
  const search = page.getByLabel("Search vacancies");
  await search.fill("React & UI");
  await search.press("Enter");
  await expect(page).toHaveURL(/q=React\+%26\+UI/);
  await page.getByLabel("Any score").selectOption("50");
  await expect(page).toHaveURL(/minScore=50/);
  await page.getByRole("link", { name: /Web3 Engineer/ }).click();
  await expect(page).toHaveURL(new RegExp("job=" + jobs[3].id));
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Web3 Engineer" }),
  ).toBeVisible();
  await expect(search).toHaveValue("React & UI");
  await expect(page.getByLabel("Any score")).toHaveValue("50");
  await page.goBack();
  await expect(
    page.getByRole("heading", { name: jobs[0].title }),
  ).toBeVisible();
  await expect(page.getByLabel("Any score")).toHaveValue("50");
});
