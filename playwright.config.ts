import { defineConfig } from '@playwright/test';

const PORT = 4179;

export default defineConfig({
  testDir: './tests',
  timeout: 180_000,
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}/` },
  projects: [
    { name: 'desktop-1440x900', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'tablet-1024x768', use: { viewport: { width: 1024, height: 768 } } },
    {
      name: 'phone-390x844',
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
  ],
  // The suite always runs against the production build.
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    // Set REUSE_SERVER=1 to test a preview that is already running on this port.
    reuseExistingServer: !!process.env.REUSE_SERVER,
    timeout: 120_000,
  },
});
