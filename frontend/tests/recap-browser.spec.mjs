import { test, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
    page.on('pageerror', (error) => console.log('PAGE ERROR:', error.message));
    page.on('console', (message) => { if (message.type() === 'error') console.log('BROWSER:', message.text()); });
});

async function prototype(page) {
    await page.goto('/tests/recap-prototype.html');
    await page.waitForFunction(() => window.ready);
    if (process.env.RECAP_REAL_DATA) {
        const data = JSON.parse(await readFile(process.env.RECAP_REAL_DATA, 'utf8'));
        await page.evaluate((data) => window.setRecap(data), data);
    }
}

test('deterministic seamless preview and bounded frame time', async ({ page }, info) => {
    await prototype(page);
    const result = await page.evaluate(() => {
        const canvas = document.querySelector('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        window.draw(0); const first = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        window.draw(8 - 1 / 30); const last = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let differences = 0;
        for (let i = 0; i < first.length; i++) if (first[i] !== last[i]) differences++;
        const times = [];
        for (let frame = 0; frame < 240; frame += 2) {
            const start = performance.now(); window.draw(frame / 30); times.push(performance.now() - start);
        }
        times.sort((a, b) => a - b);
        window.draw(4.8);
        return { differences, p95: times[Math.floor(times.length * .95)], max: Math.max(...times), mp4: window.mp4Supported };
    });
    console.log(info.project.name, 'preview:', result);
    expect(result.differences).toBe(0);
    const scrubIsDeterministic = await page.evaluate(() => {
        const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
        window.draw(2.5); const first = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        window.draw(6.6); window.draw(0.5); window.draw(2.5);
        const second = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let differences = 0, maxDifference = 0;
        for (let i = 0; i < first.length; i++) {
            const difference = Math.abs(first[i] - second[i]);
            if (difference) differences++;
            maxDifference = Math.max(maxDifference, difference);
        }
        return { differences, maxDifference };
    });
    console.log(info.project.name, 'seek consistency:', scrubIsDeterministic);
    expect(scrubIsDeterministic.differences).toBe(0);
    await page.evaluate(() => window.draw(4.8));
    expect(result.p95).toBeLessThan(1000 / 30);
    await page.locator('canvas').screenshot({ path: info.outputPath('poster.png') });
});

test('1080p animated WebP export', async ({ page }, info) => {
    await prototype(page);
    const start = Date.now();
    const file = await page.evaluate(() => window.exportRecap('webp'));
    console.log(info.project.name, 'WebP:', file.size, 'bytes;', Date.now() - start, 'ms');
    expect(file.size).toBeGreaterThan(1000);
    expect(file.size).toBeLessThan(15 * 1024 * 1024);
    await writeFile(info.outputPath('recap.webp'), Buffer.from(file.base64, 'base64'));
});

test('WebP WASM fallback works without native WebP encoding', async ({ page }, info) => {
    await prototype(page);
    const file = await page.evaluate(() => window.exportRecap('webp', { forceWasm: true }));
    expect(file.size).toBeGreaterThan(1000);
    await writeFile(info.outputPath('fallback.webp'), Buffer.from(file.base64, 'base64'));
});

test('H264 MP4 export when native encoder exists', async ({ page }, info) => {
    await prototype(page);
    test.skip(!await page.evaluate(() => window.mp4Supported), 'No H.264 encoder on this browser build');
    const start = Date.now();
    const file = await page.evaluate(() => window.exportRecap('mp4'));
    console.log(info.project.name, 'MP4:', file.size, 'bytes;', Date.now() - start, 'ms');
    expect(file.size).toBeGreaterThan(1000);
    await writeFile(info.outputPath('recap.mp4'), Buffer.from(file.base64, 'base64'));
});

test('Recap page responds to period selection on mobile and desktop', async ({ page }, info) => {
    let data;
    await prototype(page);
    data = await page.evaluate(() => window.data);
    await page.route('**/api/**', async (route) => {
        const url = new URL(route.request().url());
        if (!url.pathname.startsWith('/api/')) return route.continue();
        let body = {};
        if (url.pathname.endsWith('/accounts/me/')) body = { id: 1, username: 'recap-test', athlete_profile: { onboarding_completed: true } };
        if (url.pathname.endsWith('/records/garmin/status/')) body = { status: 'idle', is_connected: false };
        if (url.pathname.endsWith('/records/recap/')) body = { ...data, available_years: [2026], route_count: data.activities.filter((a) => a.route).length, pending_tracks: 0 };
        await route.fulfill({ json: body });
    });
    await page.goto('/recap');
    await expect(page.getByRole('heading', { name: 'Atlas Recap' })).toBeVisible();
    await expect(page.locator('.atlas-recap-poster canvas')).toBeVisible();
    await page.locator('.atlas-recap-periods button').first().click();
    await expect(page.locator('.atlas-recap-selects .ant-select')).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Animated WebP' })).toBeEnabled();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
    await page.screenshot({ path: info.outputPath('page.png'), fullPage: true });
});


test('export cancellation releases encoder without creating a file', async ({ page }) => {
    await prototype(page);
    const result = await page.evaluate(async () => {
        const controller = new AbortController();
        try {
            await window.exportRecap('webp', { signal: controller.signal, onProgress: () => controller.abort() });
            return 'unexpected file';
        } catch (error) { return error.name; }
    });
    expect(result).toBe('AbortError');
});
