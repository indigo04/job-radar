import { createServer } from "node:http";
// Node 26 runs this test server directly, without a TypeScript bundler.
import { archivedJob, jobs } from "./fixtures.mts";

const attempts = new Set<string>();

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
  if (
    req.headers.cookie !== "jr_session=" + "A".repeat(43) ||
    req.headers.authorization
  )
    return send(401, {});
  const path = url.pathname.slice("/api/v1".length);
  if (path === "/auth/me")
    return send(200, { name: "Alex Morgan", email: "owner@example.test" });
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
          : jobs;
    return send(200, { items, total: items.length, page: 1, hasNext: false });
  }
  const job = [archivedJob, ...jobs].find(({ id }) => path === "/jobs/" + id);
  return job ? send(200, job) : send(404, {});
}).listen(3188, "127.0.0.1");
