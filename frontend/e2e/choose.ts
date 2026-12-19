import { expect, type Page } from "@playwright/test";

/** Exercise the visible custom menu and its accessible name. */
export async function choose(page: Page, label: string, option: string) {
  const trigger = page.getByRole("combobox", { name: label, exact: true });
  await trigger.click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(trigger).toHaveText(option);
  await expect(page.getByRole("listbox")).toBeHidden();
}
