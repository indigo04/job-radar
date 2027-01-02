import { createServer } from "node:http";
// Node 26 runs this test server directly, without a TypeScript bundler.
import { archivedJob, jobs } from "./fixtures.mts";

const attempts = new Set<string>();
const readerJobs = structuredClone(jobs);

/** Local-only API for production rendering tests. Reject leaked cookies and service keys. */
createServer(async (req, res) => {
  const url = new URL(req.url!, "http://127.0.0.1:3188");
  function send(status: number, data: unknown) {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  }
  if (url.pathname === "/ready") return send(200, { ready: true });
  const reader = req.headers.cookie === "jr_session=" + "B".repeat(43);
  if (
    (!reader && req.headers.cookie !== "jr_session=" + "A".repeat(43)) ||
    req.headers.authorization
  )
    return send(401, {});
  const path = url.pathname.slice("/api/v1".length);
  const listings = reader ? readerJobs : jobs;
  if (reader && path === "/profile/opened" && req.method === "PUT") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const id = JSON.parse(body).jobId;
    const posting = listings[0].publications!.find((item) => item.id === id)!;
    posting.opened = true;
    return send(200, { opened: true });
  }
  if (path === "/auth/me")
    return send(200, { name: "Alex Morgan", email: "owner@example.test" });
  if (path === "/sources/health") {
    const lastSuccessAt = "2027-01-01T16:00:00.000Z";
    const run = {
      trigger: "LOCAL",
      status: "SUCCESS",
      startedAt: "2027-01-01T15:59:00.000Z",
      finishedAt: lastSuccessAt,
      jobsCreated: 4,
      jobsNormalized: 35,
      jobsRejected: 0,
      code: null,
      httpStatus: null,
    };
    return send(200, {
      system: {
        measuredAt: lastSuccessAt,
        lastAutomaticAt: lastSuccessAt,
        memoryBytes: 136314880,
        databaseBytes: 15728640,
        databaseMs: 8,
        uptimeSeconds: 1260,
      },
      sources: [
        {
          name: "WEB3_CAREER",
          lastSuccessAt,
          runs: [
            run,
            {
              ...run,
              trigger: "GITHUB_ACTIONS",
              status: "FAILED",
              startedAt: "2027-01-01T15:40:00.000Z",
              finishedAt: "2027-01-01T15:40:30.000Z",
              jobsCreated: 0,
              jobsNormalized: 0,
              code: "HTTP_FORBIDDEN",
              httpStatus: 403,
            },
          ],
        },
        { name: "CAREERS", lastSuccessAt: null, runs: [] },
        { name: "DOU", lastSuccessAt, runs: [run] },
      ],
    });
  }
  if (path === "/profile")
    return send(200, {
      profile: {
        sharedSkills: [
          "Codex",
          "ChatGPT",
          "JavaScript",
          "TypeScript",
          "Skill".repeat(22),
        ],
        tracks: [
          {
            role: "FRONTEND",
            skills: ["React", { name: "CSS", level: "intermediate" }],
          },
          { role: "FULLSTACK", skills: ["CSS", "Node.js"] },
          { role: "BLOCKCHAIN", skills: ["Solidity"] },
        ],
      },
      version: "test",
    });
  if (path === "/jobs") {
    const q = url.searchParams.get("q");
    if (q?.startsWith("offline-") && !attempts.has(q)) {
      attempts.add(q);
      return send(503, { message: "internal detail" });
    }
    if (q === "slow") await new Promise((resolve) => setTimeout(resolve, 1000));
    const items =
      q === "empty"
        ? []
        : url.searchParams.get("view") === "archive"
          ? [archivedJob]
          : listings;
    return send(200, { items, total: items.length, page: 1, hasNext: false });
  }
  const job = [archivedJob, ...listings].find(
    ({ id }) => path === "/jobs/" + id,
  );
  return job ? send(200, job) : send(404, {});
}).listen(3188, "127.0.0.1");
