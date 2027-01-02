import { choose } from "./choose";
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
  await choose(page, "Any score", "50+ points");
  await expect(page).toHaveURL(/minScore=50/);
  await page.getByRole("link", { name: /Web3 Engineer/ }).click();
  await expect(page).toHaveURL(new RegExp("job=" + jobs[3].id));
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Web3 Engineer" }),
  ).toBeVisible();
  await expect(search).toHaveValue("React & UI");
  await expect(page.getByLabel("Any score")).toHaveText("50+ points");
  await page.goBack();
  await expect(
    page.getByRole("heading", { name: jobs[0].title }),
  ).toBeVisible();
  await expect(page.getByLabel("Any score")).toHaveText("50+ points");
});

test("filters effective skills and synchronizes levels without broadening role assignments", async ({
  page,
  baseURL,
}) => {
  await authenticate(page, baseURL!);
  await page.goto("/account/profile");
  const css = page.getByLabel("CSS level");
  await expect(css).toHaveCount(1);
  await expect(css).toHaveText("Intermediate");
  await choose(page, "Skills for", "Frontend");
  await expect(page.getByLabel("JavaScript level")).toBeVisible();
  await expect(page.getByLabel("TypeScript level")).toBeVisible();
  await page.getByRole("button", { name: "Edit CSS", exact: true }).click();
  await choose(page, "Proficiency", "Advanced");
  await page.getByRole("button", { name: "Apply changes" }).click();
  await choose(page, "Skills for", "Full-stack");
  await expect(css).toHaveText("Advanced");
  await expect(page.getByLabel("Node.js level")).toBeVisible();
  await choose(page, "Skills for", "Blockchain");
  await expect(css).toHaveCount(0);
  await expect(page.getByLabel("Node.js level")).toHaveCount(0);
  await expect(page.getByLabel("Solidity level")).toBeVisible();
  await choose(page, "Skills for", "All roles");
  await expect(css).toHaveText("Advanced");
});

test("supports keyboard selection, dismissal and clearing without losing sibling filters", async ({
  page,
  baseURL,
}) => {
  await authenticate(page, baseURL!);
  await page.goto("/account?minScore=50");
  const roles = page.getByRole("combobox", { name: "All roles" });
  await roles.focus();
  await roles.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("End");
  await expect(
    page.getByRole("option", { name: "Other", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Home");
  await expect(
    page.getByRole("option", { name: "All roles", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("option", { name: "Frontend", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/category=FRONTEND/);
  await expect(page).toHaveURL(/minScore=50/);
  await expect(roles).toHaveText("Frontend");
  await expect(page.getByRole("combobox", { name: "Sort by" })).toHaveText(
    "Newest first",
  );
  await choose(page, "Sort by", "Best match");
  await expect(page).toHaveURL(/sort=score/);
  await roles.click();
  await page.getByLabel("Search vacancies").click();
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(roles).toHaveText("Frontend");
  await choose(page, "All roles", "All roles");
  await expect(page).not.toHaveURL(/category=FRONTEND/);
  await expect(page).toHaveURL(/minScore=50/);
  await expect(page).toHaveURL(/sort=score/);
  await choose(page, "Sort by", "Newest first");
  await expect(page).not.toHaveURL(/sort=score/);
  await expect(page).toHaveURL(/minScore=50/);
});

test.describe("touch filters", () => {
  test.use({
    hasTouch: true,
    viewport: { width: 320, height: 568 },
    reducedMotion: "reduce",
  });
  test("allows tapping the last option in a constrained viewport", async ({
    page,
    baseURL,
  }) => {
    await authenticate(page, baseURL!);
    await page.goto("/account");
    await page.getByRole("button", { name: "Filters" }).tap();
    await page.getByRole("combobox", { name: "All levels" }).tap();
    await page.getByRole("option", { name: "Unspecified" }).tap();
    await expect(page).toHaveURL(/seniority=UNKNOWN/);
    await expect(page.getByRole("listbox")).toBeHidden();
  });
});

test("creates, renames and removes a draft skill while keeping profile settings private", async ({
  page,
  baseURL,
}) => {
  await authenticate(page, baseURL!);
  await page.goto("/account/profile");
  const add = page.getByRole("button", { name: "Add skill" });
  await add.click();
  const dialog = page.getByRole("dialog");
  const name = dialog.getByLabel("Skill name");
  await name.fill("Viem");
  await expect(
    dialog.getByRole("button", { name: "Add skill" }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "Blockchain" }).click();
  await dialog.getByRole("button", { name: "Frontend" }).click();
  await choose(page, "Proficiency", "Basic");
  await dialog.getByRole("button", { name: "Add skill" }).click();
  await expect(page.getByLabel("Viem roles")).toHaveText("FrontendBlockchain");
  const edit = page.getByRole("button", { name: "Edit Viem" });
  await edit.click();
  await name.fill("will cancel");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(edit).toBeVisible();
  await edit.click();
  await name.fill("viem");
  await dialog.getByRole("button", { name: "Frontend" }).click();
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.getByLabel("viem level")).toHaveText("Basic");
  await expect(page.getByLabel("viem roles")).toHaveText("Blockchain");
  await page.getByLabel("Search skills").fill("viem");
  await page.getByRole("button", { name: "Edit viem" }).click();
  await dialog.getByRole("button", { name: "Delete skill" }).click();
  await expect(dialog.getByText(/from all roles/)).toBeVisible();
  await dialog.getByRole("button", { name: "Delete skill" }).click();
  await expect(page.getByText("No skills match your search.")).toBeVisible();
});
