const { defineConfig } = require('@playwright/test');

const baseURL = process.env.PLAN_YOUR_DAY_BROWSER_BASE_URL || 'http://127.0.0.1:9080';

module.exports = defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  timeout: 30_000,
  expect: {
    timeout: 5_000,
  },
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'php -S 127.0.0.1:9080 -t . plugin/waypoints/tests/browser-app/router.php',
    env: {
      PLAN_YOUR_DAY_BROWSER_BASE_URL: baseURL,
      PLAN_YOUR_DAY_BROWSER_STATE_FILE: process.env.PLAN_YOUR_DAY_BROWSER_STATE_FILE || 'tmp/waypoints-browser-state.json',
    },
    url: `${baseURL}/__health`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
