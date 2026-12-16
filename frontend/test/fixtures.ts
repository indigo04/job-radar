import type { Job } from "../src/features/vacancies/types";
export const api = "https://jobs.example/api/v1";
export const owner = { name: "Owner", email: "owner@example.org" };
export const job: Job = {
  id: "first",
  company: "Orbital",
  title: "Web developer",
  category: "FULLSTACK",
  source: { name: "DJINNI" },
  workFormat: "REMOTE",
  location: "Ukraine",
  seniority: "MIDDLE",
  employmentType: "FULL_TIME",
  experienceYears: 2,
  englishLevel: "B1",
  url: "https://example.org/job",
  firstSeenAt: "2026-02-01T10:00:00Z",
  publishedAt: "2026-01-31T12:00:00Z",
  description: "Develop <script> products",
  salaryMin: "1500",
  salaryMax: "2400",
  currency: "USD",
  skills: ["React", "Vue", "Nuxt", "SQL"].map((name) => ({ name })),
  matchScore: 50,
  matchDetails: {
    locationReason: "remote-region-to-confirm",
    role: "FULLSTACK",
    criteria: {
      skills: { weight: 40, points: 22.75, assessed: true },
      salary: { weight: 5, points: 2.5, assessed: false },
    },
    skills: [
      { skill: "React", matched: true, fit: 1, priority: "required" },
      { skill: "Vue", matched: false, fit: 0, priority: "preferred" },
      { skill: "Nuxt", matched: true, fit: 0, priority: "listed" },
      { skill: "SQL", matched: true, fit: 0.5, priority: "required" },
    ],
  },
};
export const other = {
  ...job,
  id: "second",
  title: "Analyst",
  description: "Analyse data",
  publishedAt: null,
  location: null,
  experienceYears: null,
  matchScore: null,
  matchDetails: null,
  skills: [{ name: "Excel" }],
};
export const snapshot = {
  version: "old",
  profile: {
    english: "B1",
    sharedSkills: ["Codex"],
    tracks: [
      { role: "FRONTEND", skills: ["React"] },
      { role: "FULLSTACK", skills: ["Node"] },
    ],
  },
};
export const list = { items: [job, other], page: 1, hasNext: true, total: 13 };
export const json = (value: unknown) => Response.json(value);
export const failed = (status: number) => new Response(null, { status });
