import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: './tests', testMatch: ['recap-browser.spec.mjs', 'login-browser.spec.mjs', 'route-dna-browser.spec.mjs'],
    timeout: 240_000, workers: 1,
    use: { baseURL: 'http://localhost:4174', headless: true, serviceWorkers: 'block' },
    webServer: { command: 'npm run build:recap-test && npm run preview -- --port 4174 --outDir dist-recap-test', url: 'http://localhost:4174', reuseExistingServer: false },
    projects: [
        { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
        { name: 'webkit-mobile', use: { browserName: 'webkit', viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 3 } },
    ],
});
