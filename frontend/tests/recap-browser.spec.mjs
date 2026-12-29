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


async function mockRecapPage(page, data) {
    await page.route('**/api/**', async (route) => {
        const url = new URL(route.request().url());
        if (!url.pathname.startsWith('/api/')) return route.continue();
        let body = {};
        if (url.pathname.endsWith('/accounts/me/')) body = { id: 1, username: 'recap-test', athlete_profile: { onboarding_completed: true } };
        if (url.pathname.endsWith('/records/garmin/status/')) body = { status: 'idle', is_connected: false };
        if (url.pathname.endsWith('/records/recap/')) body = { ...data, available_years: [2026], route_count: data.activities.filter((a) => a.route).length, pending_tracks: 0 };
        await route.fulfill({ json: body });
    });
}

async function editorPanel(page, name) {
    await expect(page.locator('.atlas-recap-page')).toBeVisible();
    const tool = page.locator(`.atlas-recap-tool-${name}`);
    if (await tool.isVisible() && await tool.getAttribute('aria-expanded') !== 'true') await tool.click();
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
    await mockRecapPage(page, data);
    await page.goto('/recap');
    await expect(page.getByRole('heading', { name: 'Atlas Recap' })).toBeVisible();
    await expect(page.locator('.atlas-recap-poster canvas')).toBeVisible();
    await editorPanel(page, 'period');
    await page.locator('.atlas-recap-periods button').first().click();
    await expect(page.locator('.atlas-recap-selects .ant-select')).toHaveCount(2);
    await editorPanel(page, 'export');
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


test('background upload, final PNG download and removal work without uploading the photo', async ({ page }, info) => {
    await prototype(page);
    const fixture = await page.evaluate(() => window.addBackground());
    const data = await page.evaluate(() => window.data);
    await mockRecapPage(page, data);
    const uploads = [];
    page.on('request', (request) => { if (request.method() === 'POST') uploads.push(request.url()); });
    await page.goto('/recap');
    await expect(page.locator('.atlas-recap-poster canvas')).toBeVisible();
    await editorPanel(page, 'background');
    await page.locator('input[type="file"]').setInputFiles({ name: 'background.png', mimeType: 'image/png', buffer: Buffer.from(fixture, 'base64') });
    await expect(page.locator('.atlas-recap-background-name')).toHaveText('background.png');
    await editorPanel(page, 'export');
    await page.getByRole('button', { name: /Final image|Итоговое изображение/ }).click();
    const link = page.locator('.atlas-recap-result a');
    await expect(link).toHaveAttribute('download', /\.png$/);
    const pendingDownload = page.waitForEvent('download');
    await link.click();
    const download = await pendingDownload;
    const filename = info.outputPath('custom-background-poster.png');
    await download.saveAs(filename);
    const png = await readFile(filename);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.readUInt32BE(16)).toBe(1080);
    expect(png.readUInt32BE(20)).toBe(1920);
    expect(uploads).toEqual([]);
    await editorPanel(page, 'background');
    await page.getByRole('button', { name: /Remove image|Убрать изображение/ }).click();
    await expect(page.locator('.atlas-recap-background-name')).toHaveCount(0);
    await expect(link).toHaveCount(0);
});

test('final PNG contains the custom background and is independent of playback position', async ({ page }, info) => {
    await prototype(page);
    await page.evaluate(() => window.addBackground());
    const result = await page.evaluate(async () => {
        window.draw(0);
        const first = await window.exportRecap('png');
        window.draw(2.5);
        const second = await window.exportRecap('png');
        const image = new Image(); image.src = `data:image/png;base64,${first.base64}`; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
        const left = Array.from(ctx.getImageData(20, 300, 1, 1).data);
        const right = Array.from(ctx.getImageData(1060, 300, 1, 1).data);
        return { identical: first.base64 === second.base64, left, right, file: first };
    });
    expect(result.identical).toBe(true);
    expect(result.left[0]).toBeGreaterThan(result.left[2]);
    expect(result.right[2]).toBeGreaterThan(result.right[0]);
    await writeFile(info.outputPath('completed-poster.png'), Buffer.from(result.file.base64, 'base64'));
});

test('unsupported backgrounds show an error and do not break poster exports', async ({ page }) => {
    await prototype(page);
    const data = await page.evaluate(() => window.data);
    await mockRecapPage(page, data);
    await page.goto('/recap');
    await expect(page.locator('.atlas-recap-poster canvas')).toBeVisible();
    await editorPanel(page, 'background');
    await page.locator('input[type="file"]').setInputFiles({ name: 'unsupported.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg></svg>') });
    await expect(page.locator('.ant-alert')).toContainText('JPEG');
    await editorPanel(page, 'export');
    await expect(page.getByRole('button', { name: /Final image|Итоговое изображение/ })).toBeEnabled();
});

test('Orbit layout moves the period to top corners and routes into a lower rectangle', async ({ page }) => {
    await prototype(page);
    const result = await page.evaluate(async () => {
        const prepareRoutes = window.prepareRoutes;
        const layout = { periodPosition: 'right', periodSize: 35, routeShape: 'rectangle', routeHeight: 30, routePosition: 100 };
        const routes = prepareRoutes(window.data.activities, 1080, 1920, 7189, layout).filter(Boolean);
        const bounds = routes.flatMap((r) => r.points.filter(Boolean));
        const calls = [];
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
            if (text === '2026') calls.push({ text, x, y, align: this.textAlign, font: this.font });
            return original.call(this, text, x, y, ...rest);
        };
        try {
            for (const periodPosition of ['left', 'center', 'right']) {
                window.templateOptions = { orbitLayout: { ...layout, periodPosition } };
                window.setRecap({ ...window.data, period: 'year', year: 2026 });
            }
        } finally { CanvasRenderingContext2D.prototype.fillText = original; }
        window.draw(0);
        const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
        const first = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        window.draw(8 - 1 / 30);
        const last = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const exported = await window.exportRecap('png');
        return { calls, minY: Math.min(...bounds.map((p) => p[1])), maxY: Math.max(...bounds.map((p) => p[1])), seam: first.every((v, i) => v === last[i]), size: exported.size };
    });
    for (const [align, x] of [['left', 86], ['center', 540], ['right', 994]]) {
        expect(result.calls.some((call) => call.align === align && call.x === x && call.y < 500 && call.font.includes('138.25px'))).toBe(true);
    }
    expect(result.minY).toBeGreaterThan(1070);
    expect(result.maxY).toBeLessThan(1400);
    expect(result.seam).toBe(true);
    expect(result.size).toBeGreaterThan(10000);
});

test('Orbit settings are editable and carried into PNG export', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('atlas-language', 'en'));
    await prototype(page);
    const data = await page.evaluate(() => window.data);
    await mockRecapPage(page, data);
    await page.goto('/recap');
    await editorPanel(page, 'settings');
    await expect(page.getByRole('group', { name: 'Year / month position' })).toBeVisible();
    await page.getByRole('button', { name: 'Top right', exact: true }).click();
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
    await page.getByRole('button', { name: 'Left and right sides', exact: true }).click();
    await page.locator('#orbit-route-height').focus();
    await page.keyboard.press('Home');
    await expect(page.locator('#orbit-route-position')).not.toHaveAttribute('aria-disabled', 'true');
    await page.locator('#orbit-route-position').focus();
    await page.keyboard.press('End');
    await editorPanel(page, 'export');
    await page.getByRole('button', { name: 'Final image · PNG' }).click();
    await expect(page.locator('.atlas-recap-result a')).toHaveAttribute('download', /\.png$/);
    await editorPanel(page, 'settings');
    await page.getByRole('button', { name: 'Reset Orbit settings' }).click();
    await expect(page.locator('.atlas-recap-result a')).toHaveCount(0);
});


test('Orbit side routes leave the centre clear and respect lower area settings', async ({ page }) => {
    await prototype(page);
    const samples = await page.evaluate(() => {
        return [1, 2, 5, 32].map((count) => {
            const activities = Array.from({ length: count }, () => ({ route: [[[-0.5, -0.5], [0.5, 0.5]]] }));
            const routes = window.prepareRoutes(activities, 1080, 1920, 7189, { routeShape: 'sides', routeHeight: 30, routePosition: 100 });
            return routes.map((route) => ({ cx: route.cx, points: route.points.filter(Boolean) }));
        });
    });
    for (const routes of samples) {
        expect(routes.filter((route) => route.cx < 540)).toHaveLength(Math.ceil(routes.length / 2));
        expect(routes.filter((route) => route.cx > 540)).toHaveLength(Math.floor(routes.length / 2));
        for (const route of routes) for (const [x, y] of route.points) {
            expect(x < 320 || x > 760).toBe(true);
            expect(x).toBeGreaterThan(80);
            expect(x).toBeLessThan(1000);
            expect(y).toBeGreaterThan(1070);
            expect(y).toBeLessThan(1400);
        }
    }
});

test('mobile editor shows a large preview with side tools and floating settings', async ({ page }, info) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.addInitScript(() => localStorage.setItem('atlas-language', 'en'));
    await prototype(page);
    const data = await page.evaluate(() => window.data);
    await mockRecapPage(page, data);
    await page.goto('/recap');
    const poster = page.locator('.atlas-recap-poster');
    await expect(poster.locator('canvas')).toBeVisible();
    const bounds = await poster.boundingBox();
    expect(bounds.width).toBeGreaterThan(300);
    expect(bounds.height).toBeGreaterThan(550);
    await expect(page.locator('.atlas-recap-controls')).toBeHidden();
    await page.screenshot({ path: info.outputPath('recap-mobile-editor.png') });
    await page.getByRole('button', { name: 'Recap settings', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Template', exact: true })).toBeVisible();
    await editorPanel(page, 'settings');
    await expect(page.getByRole('group', { name: 'Year / month position' })).toBeVisible();
    await page.getByRole('button', { name: 'Left and right sides', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Left and right sides', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const sheet = await page.locator('.atlas-recap-controls').boundingBox();
    expect(Math.abs(sheet.y + sheet.height - 667)).toBeLessThan(2);
    expect(sheet.height).toBeLessThan(335);
    await expect(page.locator('.atlas-orbit-settings .atlas-recap-note')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('recap-mobile-settings.png') });
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(page.locator('.atlas-recap-controls')).toBeHidden();
    const background = await page.evaluate(() => {
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 20;
        return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.getByRole('button', { name: 'Background image', exact: true }).click();
    await page.locator('.atlas-recap-background-panel input').setInputFiles({ name: 'background.png', mimeType: 'image/png', buffer: Buffer.from(background, 'base64') });
    await expect(page.locator('#recap-background-dim')).toBeVisible();
    await page.getByRole('button', { name: 'Export recap', exact: true }).click();
    await editorPanel(page, 'export');
    await page.getByRole('button', { name: 'Final image · PNG' }).click();
    await expect(page.locator('.atlas-recap-result a')).toHaveAttribute('download', /\.png$/);
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(page.getByRole('button', { name: 'Export recap', exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Choose a period', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.atlas-recap-controls')).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    expect((await poster.boundingBox()).width).toBeGreaterThan(370);
});
