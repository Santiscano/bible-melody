import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1, // the tests share one database and follow one learner's path
  use: { baseURL: "http://127.0.0.1:3100", trace: "retain-on-failure" },
  projects: [
    // S-018: signs in through the real login screen and saves the admin and user browser states.
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      testIgnore: /auth\.setup\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "tests/e2e/.auth/admin.json", // specs needing no session or a basic user override it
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
