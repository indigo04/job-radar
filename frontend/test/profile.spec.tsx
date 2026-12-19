// @vitest-environment jsdom
import { choose } from "./choose";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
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
const change = (label: string, value: string) => {
  const field = screen.getByLabelText(label);
  if (field instanceof HTMLInputElement) {
    fireEvent.change(field, { target: { value } });
    return;
  }
  choose(label, value);
};

it("edits shared and role skills, preserves preferences and retries scoring with the new version", async () => {
  const request = mount();

  await screen.findByText("Matching profile");
  change("Codex level", "Advanced");
  change("New skill", "   ");
  fireEvent.submit(screen.getByLabelText("New skill").closest("form")!);
  expect(screen.getByText("Unsaved changes")).toBeTruthy();
  change("New skill", " codex ");
  click("Add skill");
  expect(screen.getByText(/already listed/)).toBeTruthy();
  change("New skill", " ChatGPT ");
  click("Add skill");
  change("Skills for", "Frontend");
  expect(
    (screen.getByLabelText("Remove React") as HTMLButtonElement).disabled,
  ).toBe(true);
  change("New skill", "Vue");
  click("Add skill");
  change("React level", "Basic");
  change("React level", "Unspecified");
  click("Remove React");
  change("Vue level", "Intermediate");
  change("Skills for", "All roles");
  expect(screen.getByText("ChatGPT")).toBeTruthy();
  const profile = {
    english: "B1",
    sharedSkills: ["Codex", "ChatGPT"],
    skillLevels: { Codex: "advanced", Vue: "intermediate" },
    tracks: [{ role: "FRONTEND", skills: ["Vue"] }, snapshot.profile.tracks[1]],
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
      body: expect.any(String),
    },
  ]);
  expect(JSON.parse(String(request.mock.calls[0][1]!.body))).toEqual({
    version: "old",
    profile,
  });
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
  change("Codex level", "Expert");
  request
    .mockResolvedValueOnce(failed(409))
    .mockResolvedValueOnce(failed(500))
    .mockResolvedValueOnce(failed(401));
  click("Save & rescore");
  await screen.findByText(/Profile changed/);
  click("Save & rescore");
  await screen.findByText(/Could not confirm/);
  expect(
    (screen.getByLabelText("Codex level") as HTMLButtonElement).value,
  ).toBe("expert");
  click("Save & rescore");
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
});

it("merges legacy levels, keeps memberships separate and saves one level across roles", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(failed(409));
  vi.stubGlobal("fetch", request);
  const initial = {
    version: "v1",
    profile: {
      english: "B1",
      sharedSkills: ["JavaScript", "TypeScript"],
      skillLevels: { obsolete: "advanced", js: "intermediate" },
      tracks: [
        {
          role: "FULLSTACK",
          experienceMonths: 8,
          skills: ["CSS", "NestJS", "TS"],
        },
        {
          role: "FRONTEND",
          skills: [{ name: "css", level: "intermediate" }, "React", "CSS"],
        },
        { role: "BLOCKCHAIN", skills: ["Solidity", "Node.js"] },
      ],
    },
  };
  render(<Editor initial={initial} endpoint={api + "/profile"} />);
  const level = (name: string) =>
    (screen.getByLabelText(name + " level") as HTMLButtonElement).value;
  const roleButton = (skill: string, role: string) =>
    within(screen.getByRole("group", { name: skill + " roles" })).getByRole(
      "button",
      { name: role },
    );
  expect(screen.getByText("7 skills")).toBeTruthy();
  expect(screen.getAllByLabelText("CSS level")).toHaveLength(1);
  expect(level("CSS")).toBe("intermediate");
  expect(screen.queryByLabelText("TS level")).toBeNull();
  change("Skills for", "Full-stack");
  expect(level("CSS")).toBe("intermediate");
  change("CSS level", "Expert");
  change("Skills for", "Frontend");
  expect(level("CSS")).toBe("expert");
  expect(level("JavaScript")).toBe("intermediate");
  expect(level("TypeScript")).toBe("");
  change("TypeScript level", "Advanced");
  change("New skill", "js");
  click("Add skill");
  expect(screen.getByText(/already listed/)).toBeTruthy();
  change("Skills for", "Blockchain");
  expect(screen.queryByLabelText("CSS level")).toBeNull();
  expect(level("TypeScript")).toBe("advanced");
  fireEvent.click(roleButton("Node.js", "Full-stack"));
  click("Remove Node.js");
  expect(screen.queryByLabelText("Node.js level")).toBeNull();
  change("Skills for", "Full-stack");
  expect(level("Node.js")).toBe("");
  change("Skills for", "All roles");
  fireEvent.click(roleButton("JavaScript", "Blockchain"));
  expect(
    roleButton("JavaScript", "Blockchain").getAttribute("aria-pressed"),
  ).toBe("false");
  click("Save & rescore");
  await screen.findByText(/Profile changed/);
  const saved = JSON.parse(String(request.mock.calls[0][1]!.body));
  expect(saved.version).toBe("v1");
  expect(saved.profile.sharedSkills).toEqual(["TypeScript"]);
  expect(saved.profile.skillLevels).toEqual({
    JavaScript: "intermediate",
    TypeScript: "advanced",
    CSS: "expert",
  });
  expect(saved.profile.tracks[0].experienceMonths).toBe(8);
  for (const role of saved.profile.tracks.slice(0, 2)) {
    expect(role.skills).toContain("CSS");
    expect(role.skills).toContain("JavaScript");
  }
  expect(saved.profile.tracks[2].skills).toEqual(["Solidity"]);
  expect(saved.profile.tracks[0].skills).toContain("Node.js");
  expect(initial.profile.tracks[0].skills[0]).toBe("CSS");
});

it("reuses a skill across roles and distinguishes removing one membership from deleting it everywhere", () => {
  mount();
  change("Skills for", "Frontend");
  change("React level", "Intermediate");
  change("Skills for", "Full-stack");
  change("New skill", "React.js");
  click("Add skill");
  expect(
    (screen.getByLabelText("React level") as HTMLButtonElement).value,
  ).toBe("intermediate");
  click("Remove Codex");
  expect(screen.queryByText("Codex")).toBeNull();
  change("Skills for", "All roles");
  expect(screen.getByText("Codex")).toBeTruthy();
  click("Remove Codex");
  expect(screen.queryByText("Codex")).toBeNull();
  expect(
    (screen.getByLabelText("Remove React") as HTMLButtonElement).disabled,
  ).toBe(true);
});
