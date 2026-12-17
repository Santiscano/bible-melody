import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1, // the tests share one database and follow one learner's path
  use: { baseURL: "http://127.0.0.1:3100", trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] },
      },
    },
  ],
  webServer: {
    command: "tsx --conditions=react-server tests/e2e/server.ts",
    url: "http://127.0.0.1:3100",
    timeout: 180_000,
    reuseExistingServer: false,
  },
});
