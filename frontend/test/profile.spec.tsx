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
const button = (name: string) =>
  screen.getByRole("button", { name }) as HTMLButtonElement;
const click = (name: string) => fireEvent.click(button(name));
const nameField = () => screen.getByLabelText("Skill name");
const rename = (value: string) =>
  fireEvent.change(nameField(), { target: { value } });
const search = (value: string) =>
  fireEvent.change(screen.getByLabelText("Search skills"), {
    target: { value },
  });
const level = (name: string) =>
  screen.getByLabelText(name + " level").textContent;
const editLevel = (name: string, value: string) => {
  click("Edit " + name);
  choose("Proficiency", value);
  click("Apply changes");
};

it("stages a new skill with a level and explicit roles and retries rescoring with the new version", async () => {
  const request = mount();
  editLevel("Codex", "Advanced");
  click("Add skill");
  rename("   ");
  expect(button("Add skill").disabled).toBe(true);
  fireEvent.submit(nameField().closest("form")!);
  rename(" codex ");
  expect(screen.getByRole("alert").textContent).toContain("already listed");
  rename(" ChatGPT ");
  expect(button("Add skill").disabled).toBe(true);
  click("Frontend");
  click("Full-stack");
  click("Add skill");
  expect(screen.getByText("Unsaved changes")).toBeTruthy();
  expect(screen.getByText(/before leaving this page/)).toBeTruthy();
  expect(
    window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
  ).toBe(false);
  choose("Skills for", "Frontend");
  click("Edit React");
  expect(button("Frontend").disabled).toBe(false);
  click("Cancel");
  click("Add skill");
  expect(button("Frontend").getAttribute("aria-pressed")).toBe("true");
  expect(button("Full-stack").getAttribute("aria-pressed")).toBe("false");
  rename("Vue");
  choose("Proficiency", "Intermediate");
  click("Add skill");
  editLevel("React", "Basic");
  editLevel("React", "Unspecified");
  click("Edit React");
  click("Delete skill");
  click("Back");
  click("Delete skill");
  click("Delete skill");
  expect(screen.queryByText("React")).toBeNull();
  choose("Skills for", "All roles");
  expect(screen.getByText("ChatGPT")).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
  const profile = {
    english: "B1",
    sharedSkills: ["Codex"],
    skillLevels: { Codex: "advanced", Vue: "intermediate" },
    tracks: [
      { role: "FRONTEND", skills: ["ChatGPT", "Vue"] },
      { role: "FULLSTACK", skills: ["ChatGPT", "Node"] },
    ],
  };
  request
    .mockResolvedValueOnce(json({ profile, version: "new", rescored: false }))
    .mockResolvedValueOnce(json({ profile, version: "new", rescored: true }));
  click("Save & rescore");
  expect(screen.getByText(/Updating vacancy scores/)).toBeTruthy();
  await screen.findByText(/retry scoring/);
  expect(screen.queryByText(/before leaving this page/)).toBeNull();
  expect(
    window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
  ).toBe(true);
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
  editLevel("Codex", "Expert");
  request
    .mockResolvedValueOnce(failed(409))
    .mockResolvedValueOnce(failed(500))
    .mockResolvedValueOnce(failed(401));
  click("Save & rescore");
  await screen.findByText(/Profile changed/);
  click("Save & rescore");
  await screen.findByText(/Could not confirm/);
  expect(level("Codex")).toBe("Expert");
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
  expect(screen.getByText("7")).toBeTruthy();
  expect(screen.getAllByLabelText("CSS level")).toHaveLength(1);
  expect(level("CSS")).toBe("Intermediate");
  expect(screen.queryByLabelText("TS level")).toBeNull();
  const roles = screen.getByLabelText("CSS roles");
  expect(within(roles).queryByRole("button")).toBeNull();
  expect(roles.textContent).toBe("Full-stackFrontend");
  choose("Skills for", "Full-stack");
  editLevel("CSS", "Expert");
  choose("Skills for", "Frontend");
  expect(level("CSS")).toBe("Expert");
  expect(level("JavaScript")).toBe("Intermediate");
  expect(level("TypeScript")).toBe("Unspecified");
  editLevel("TypeScript", "Advanced");
  choose("Skills for", "Blockchain");
  expect(screen.queryByLabelText("CSS level")).toBeNull();
  expect(level("TypeScript")).toBe("Advanced");
  click("Edit Node.js");
  click("Full-stack");
  click("Blockchain");
  click("Apply changes");
  expect(screen.getByLabelText("Skills for").textContent).toBe("All roles");
  expect(screen.getByLabelText("Node.js roles").textContent).toBe("Full-stack");
  choose("Skills for", "Blockchain");
  expect(screen.queryByText("Node.js")).toBeNull();
  choose("Skills for", "Full-stack");
  expect(level("Node.js")).toBe("Unspecified");
  click("Edit JavaScript");
  click("Blockchain");
  click("Apply changes");
  expect(screen.getByLabelText("JavaScript roles").textContent).toBe(
    "Full-stackFrontend",
  );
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

it("keeps the last explicit skill and cancels edits without changing the draft", () => {
  mount();
  click("Edit React");
  expect(button("Delete skill").disabled).toBe(true);
  expect(button("Frontend").disabled).toBe(true);
  expect(screen.getByText(/Add another skill/)).toBeTruthy();
  rename("Vue");
  click("Full-stack");
  choose("Proficiency", "Expert");
  click("Cancel");
  expect(screen.queryByText("Vue")).toBeNull();
  expect(screen.queryByText("Unsaved changes")).toBeNull();
  expect(screen.getByLabelText("React roles").textContent).toBe("Frontend");
  expect(level("React")).toBe("Unspecified");
});

it("prevents alias collisions and renames one skill across all assigned roles", async () => {
  const request = mount();
  choose("Skills for", "Full-stack");
  click("Add skill");
  rename(" React.js ");
  expect(button("Add skill").disabled).toBe(true);
  click("Edit existing skill");
  expect(screen.getByDisplayValue("React")).toBeTruthy();
  click("Full-stack");
  choose("Proficiency", "Intermediate");
  click("Apply changes");
  search("  REAC ");
  expect(screen.getByText("1")).toBeTruthy();
  click("Edit React");
  rename("Node");
  expect(button("Apply changes").disabled).toBe(true);
  rename("  Vue  ");
  click("Apply changes");
  expect(level("Vue")).toBe("Intermediate");
  expect(screen.queryByLabelText("React level")).toBeNull();
  expect(screen.getByLabelText("Vue roles").textContent).toBe(
    "FrontendFull-stack",
  );
  search("absent");
  expect(screen.getByText(/No skills match/)).toBeTruthy();
  search("");
  request.mockResolvedValue(failed(409));
  click("Save & rescore");
  await screen.findByText(/Profile changed/);
  const saved = JSON.parse(String(request.mock.calls[0][1]!.body)).profile;
  expect(saved.skillLevels).toEqual({ Vue: "intermediate" });
  expect(saved.tracks).toEqual([
    { role: "FRONTEND", skills: ["Vue"] },
    { role: "FULLSTACK", skills: ["Vue", "Node"] },
  ]);
  expect(snapshot.profile.tracks[0].skills).toEqual(["React"]);
});

const before = {
  replacedAt: "2026-12-22T10:00:00.000Z",
  profile: {
    tracks: [
      { role: "FULLSTACK", experienceMonths: 8, skills: ["Node", "Docker"] },
    ],
    sharedSkills: [],
    skillLevels: { Docker: "basic" },
  },
};
it("previews changes, keeps a restore reversible and saves against the latest version", async () => {
  const request = mount();
  request.mockResolvedValue(json([before]));
  click("Version history");
  await screen.findByText(/Before .*2 skills/);
  fireEvent.click(screen.getByText(/Before .*2 skills/));
  expect(screen.getByText(/Docker · basic/)).toBeDefined();
  expect(screen.getByText(/Full-stack 8 months/)).toBeDefined();
  click("Load as draft");
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText("Docker level").textContent).toBe("Basic");
  request.mockResolvedValue(json([{ ...before, profile: snapshot.profile }]));
  click("Version history");
  await screen.findByText(/Save or discard/);
  fireEvent.click(screen.getByText(/Before .*3 skills/));
  expect(button("Load as draft").disabled).toBe(true);
  click("Discard draft");
  expect(screen.queryByLabelText("Docker level")).toBeNull();
  click("Version history");
  request.mockResolvedValueOnce(json([before]));
  click("Version history");
  await screen.findByText(/Before .*2 skills/);
  fireEvent.click(screen.getByText(/Before .*2 skills/));
  click("Load as draft");
  request.mockResolvedValueOnce(
    json({ version: "latest", profile: before.profile, rescored: true }),
  );
  click("Save & rescore");
  await screen.findByText("Profile and scores updated.");
  expect(JSON.parse(request.mock.calls.at(-1)![1]!.body as string)).toEqual({
    version: "old",
    profile: before.profile,
  });
});
it("restores historical ordering and inline levels without normalizing a retry", async () => {
  const request = mount();
  const profile = {
    sharedSkills: [],
    tracks: [
      { role: "FRONTEND", skills: ["React", "TypeScript"] },
      {
        role: "FULLSTACK",
        skills: [{ name: "Docker", level: "basic" }, "TypeScript", "React"],
      },
    ],
  };
  request
    .mockResolvedValueOnce(json([{ ...before, profile }]))
    .mockResolvedValueOnce(json({ version: "next", profile, rescored: false }))
    .mockResolvedValueOnce(json({ version: "latest", profile, rescored: true }));
  click("Version history");
  fireEvent.click(await screen.findByText(/Before .*3 skills/));
  click("Load as draft");
  click("Save & rescore");
  await screen.findByText(/retry scoring/);
  click("Save & rescore");
  await screen.findByText("Profile and scores updated.");
  expect(
    request.mock.calls.slice(1).map(([, init]) => JSON.parse(String(init?.body))),
  ).toEqual([
    { version: "old", profile },
    { version: "next", profile },
  ]);
});

it("opens private activity only on demand and handles unavailable or empty histories", async () => {
  const request = mount();
  expect(request).not.toHaveBeenCalled();
  request
    .mockResolvedValueOnce(json([]))
    .mockResolvedValueOnce(failed(409))
    .mockResolvedValueOnce(failed(401))
    .mockResolvedValueOnce(json([]));
  click("Version history");
  await screen.findByText(/No previous versions/);
  expect(request).toHaveBeenCalledWith(
    api + "/profile/history",
    expect.objectContaining({ credentials: "include", cache: "no-store" }),
  );
  click("Telegram deliveries");
  await screen.findByText("Telegram is disabled.");
  click("Version history");
  await screen.findByText(/Could not load activity/);
  click("Telegram deliveries");
  await screen.findByText(/No Telegram deliveries/);
  click("Telegram deliveries");
  expect(screen.queryByText(/No Telegram deliveries/)).toBeNull();
});
it.each([true, false])(
  "requires a missing message confirmation and locks the retry after submission (%s)",
  async (success) => {
    const request = mount();
    const receipt = {
      id: "row",
      updatedAt: before.replacedAt,
      title: "Engineer",
      company: "Orbit",
      attempts: 1,
      status: "FAILED",
      reason: "Delivery unconfirmed",
      retried: false,
    };
    request.mockResolvedValueOnce(
      json([
        receipt,
        { ...receipt, id: "sent", status: "SENT", retried: true, reason: null },
      ]),
    );
    click("Telegram deliveries");
    await screen.findByText("Manual retry used");
    click("Review retry");
    click("Cancel");
    expect(request).toHaveBeenCalledOnce();
    click("Review retry");
    request.mockResolvedValueOnce(
      success ? json({ queued: true }) : failed(409),
    );
    click("Missing, retry once");
    await screen.findByText(success ? /Retry queued/ : /Retry unconfirmed/);
    expect(screen.queryByText("Review retry")).toBeNull();
    expect(request).toHaveBeenLastCalledWith(
      api + "/profile/telegram",
      expect.objectContaining({
        method: "PUT",
        credentials: "include",
        body: JSON.stringify({
          id: "row",
          updatedAt: before.replacedAt,
          confirmedMissing: true,
        }),
      }),
    );
  },
);
