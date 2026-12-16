// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Editor } from "../src/features/profile/editor";
import { api, snapshot, json, failed } from "./fixtures";

const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function mount() {
  const request = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", request);
  render(
    <>
      <h1>Matching profile</h1>
      <Editor initial={snapshot} endpoint={api + "/profile"} />
    </>,
  );
  return request;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("edits shared and role skills, preserves preferences and retries scoring with the new version", async () => {
  const request = mount();

  await screen.findByText("Matching profile");
  change("Codex level", "advanced");
  change("New skill", "   ");
  fireEvent.submit(screen.getByLabelText("New skill").closest("form")!);
  expect(screen.getByText("Unsaved changes")).toBeTruthy();
  change("New skill", " codex ");
  click("Add skill");
  expect(screen.getByText(/already listed/)).toBeTruthy();
  change("New skill", " ChatGPT ");
  click("Add skill");
  change("Skills for", "FRONTEND");
  expect(
    (screen.getByLabelText("Remove React") as HTMLButtonElement).disabled,
  ).toBe(true);
  change("New skill", "Vue");
  click("Add skill");
  change("React level", "basic");
  change("React level", "");
  click("Remove React");
  change("Vue level", "intermediate");
  change("Skills for", "");
  expect(screen.getByText("ChatGPT")).toBeTruthy();
  const profile = {
    english: "B1",
    sharedSkills: [{ name: "Codex", level: "advanced" }, "ChatGPT"],
    tracks: [
      { role: "FRONTEND", skills: [{ name: "Vue", level: "intermediate" }] },
      snapshot.profile.tracks[1],
    ],
  };
  request
    .mockResolvedValueOnce(json({ profile, version: "new", rescored: false }))
    .mockResolvedValueOnce(json({ profile, version: "new", rescored: true }));
  click("Save & rescore");
  expect(screen.getByText(/Updating vacancy scores/)).toBeTruthy();
  await screen.findByText(/retry scoring/);
  expect(request.mock.calls.at(-1)).toEqual([
    api + "/profile",
    {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: "old", profile }),
    },
  ]);
  click("Save & rescore");
  await screen.findByText("Profile and scores updated.");
  expect(JSON.parse(String(request.mock.calls.at(-1)![1]!.body)).version).toBe(
    "new",
  );
  expect(router.refresh).toHaveBeenCalledTimes(2);
});

it("keeps the edited profile after conflicts or failed saves and returns to sign-in on expiry", async () => {
  const request = mount();

  await screen.findByText("Matching profile");
  change("Codex level", "expert");
  request
    .mockResolvedValueOnce(failed(409))
    .mockResolvedValueOnce(failed(500))
    .mockResolvedValueOnce(failed(401));
  click("Save & rescore");
  await screen.findByText(/Profile changed/);
  click("Save & rescore");
  await screen.findByText(/Could not confirm/);
  expect(
    (screen.getByLabelText("Codex level") as HTMLSelectElement).value,
  ).toBe("expert");
  click("Save & rescore");
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
});
