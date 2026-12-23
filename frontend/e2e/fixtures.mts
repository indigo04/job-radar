import type { Job } from "../src/features/vacancies/types";

/** Exercise both typical content and unbroken text without touching the owner's database. */
export const jobs: Job[] = [
  "Full-Stack Engineer",
  "Frontend Developer",
  "Senior React Developer",
  "Web3 Engineer",
  "Platform Engineer",
].map((title, i) => ({
  id: "50068f65-6375-4ec1-8c1b-d82088f0cd6" + i,
  title,
  company: [
    "Orbit Labs",
    "Forma",
    "Lightflow",
    "Monolith",
    "Example".repeat(14),
  ][i],
  workFormat: "REMOTE",
  source: { name: i % 2 ? "DOU" : "DJINNI" },
  ...(i === 0
    ? {
        activityAt: "2026-12-20T12:00Z",
        publications: ["ROBOTA_UA", "ROBOTA_UA", "DJINNI"].map((name, n) => ({
          id: "50068f65-6375-4ec1-8c1b-d82088f0cd6" + [7, 6, 0][n],
          name,
          url: "https://example.test/jobs/" + [7, 6, 0][n],
          firstSeenAt: "2026-12-" + [20, 19, 14][n] + "T12:00Z",
          publishedAt: null,
        })),
      }
    : {}),
  location: "Europe",
  englishLevel: "B1",
  experienceYears: 3,
  employmentType: "FULL_TIME",
  seniority: "MIDDLE",
  category: "FULLSTACK",
  salaryMin: "2500",
  salaryMax: "4500",
  currency: "USD",
  matchScore: 83 - 4 * i,
  matchDetails: {
    role: "FULLSTACK",
    criteria: Object.fromEntries(
      ["skills", "experience", "role", "work", "english", "salary"].map(
        (key, n) => [
          key,
          {
            weight: [40, 20, 15, 10, 10, 5][n],
            points: [30 - 4 * i, 15, 15, 10, 10, 2.5][n],
            assessed: n !== 5,
          },
        ],
      ),
    ),
    skills: ["React", "TypeScript", "Node.js", "Docker", "GraphQL"].map(
      (skill, k) => ({
        skill,
        priority: k === 4 ? "preferred" : "listed",
        fit: k === 4 ? 0 : 1,
        matched: k !== 4,
      }),
    ),
  },
  skills: ["React", "TypeScript", "Node.js", "Docker"].map((name) => ({
    name,
  })),
  firstSeenAt: "2026-12-14T12:00Z",
  publishedAt: "2026-12-14T10:00Z",
  url: "https://example.test/jobs/" + i,
  description:
    i === 4
      ? "LongDescription".repeat(30)
      : "We are looking for a product-minded engineer to help us build analytics tools for distributed teams.\n\nWhat you’ll do\n• Design and ship new features across the stack.\n• Collaborate with designers.",
}));
