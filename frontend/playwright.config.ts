import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3187";

/** Serve the fresh production build on loopback. All private API traffic is simulated. */
export default defineConfig({
  testDir: "./e2e",
  workers: 2,
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    serviceWorkers: "block",
  },
  webServer: [
    { command: "node e2e/api.mts", url: "http://127.0.0.1:3188/ready" },
    {
      command: "npm run start -- -p 3187 -H 127.0.0.1",
      url: baseURL,
      env: { JOBRADAR_INTERNAL_API_URL: "http://127.0.0.1:3188/api/v1" },
    },
  ],
});
