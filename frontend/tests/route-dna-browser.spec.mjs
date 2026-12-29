import { test, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';

test.beforeEach(({ page }) => {
    page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) console.log('BROWSER:', message.text()); });
    page.on('pageerror', (error) => console.log('PAGE ERROR:', error.message));
});

async function prototype(page) {
    await page.goto('/tests/recap-prototype.html');
    await page.waitForFunction(() => window.ready);
    if (process.env.RECAP_REAL_DATA) {
        const data = JSON.parse(await readFile(process.env.RECAP_REAL_DATA, 'utf8'));
        await page.evaluate((data) => window.setRecap(data), data);
    }
}

test('original portrait fills from bottom to top with routes on both sides', async ({ page }) => {
    await prototype(page);
    const result = await page.evaluate(() => {
        const shape = document.createElement('canvas'); shape.width = 200; shape.height = 400;
        const context = shape.getContext('2d'); context.fillStyle = '#fff'; context.fillRect(0, 0, 200, 400);
        const outline = document.createElement('canvas'); outline.width = 200; outline.height = 400;
        const portrait = document.createElement('canvas'); portrait.width = 200; portrait.height = 400;
        const portraitCtx = portrait.getContext('2d'); portraitCtx.fillStyle = '#22dd44'; portraitCtx.fillRect(0, 0, 200, 400);
        window.templateOptions = { templateId: 'route-dna', silhouette: { canvas: shape, outline, portrait }, dnaColor: '#ff00ff' };
        window.setRecap({ ...window.data, activities: [{ distance_meters: 1000, route: [[[-0.5, -0.5], [0.5, 0.5], [0.5, -0.5]]] }], total_distance_meters: 1000, activity_count: 1 });
        const canvas = document.querySelector('#poster'), ctx = canvas.getContext('2d');
        const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
        const sample = (time) => { window.draw(time); return { top: pixel(270, 300), bottom: pixel(270, 650), outside: pixel(100, 650) }; };
        const initial = sample(0), partial = sample(2.4), final = sample(4.8);
        window.renderer.renderFinal(canvas);
        const savedTop = pixel(270, 300);
        const sidePixels = (x) => {
            const pixels = ctx.getImageData(x, 240, 100, 440).data; let colored = 0;
            for (let i = 0; i < pixels.length; i += 4) if (pixels[i] - pixels[i + 1] > 50 && pixels[i + 2] - pixels[i + 1] > 50) colored++;
            return colored;
        };
        const sides = [sidePixels(20), sidePixels(420)];
        const reset = sample(8 - 1 / 30);
        return { initial, partial, final, savedTop, reset, sides };
    });
    const green = (pixel) => pixel[1] - pixel[2];
    expect(green(result.partial.bottom)).toBeGreaterThan(80);
    expect(green(result.partial.top)).toBeLessThan(30);
    expect(green(result.final.top)).toBeGreaterThan(80);
    expect(green(result.savedTop)).toBeGreaterThan(80);
    expect(result.sides.every((count) => count > 100)).toBe(true);
    expect(result.savedTop.slice(0, 3)).toEqual([34, 221, 68]);
    expect(result.reset).toEqual(result.initial);
});

test('local model extracts a full-body silhouette without external requests', async ({ page }, info) => {
    test.skip(!process.env.DNA_PERSON_IMAGE, 'Set DNA_PERSON_IMAGE to a full-body test photo');
    const external = [];
    page.on('request', (request) => { if (!request.url().startsWith('http://localhost:4174') && !request.url().startsWith('blob:') && !request.url().startsWith('data:')) external.push(request.url()); });
    page.on('console', (message) => { if (message.type() === 'error') console.log(message.text()); });
    page.on('pageerror', (error) => console.log('PAGE ERROR:', error.message));
    await prototype(page);
    const bytes = await readFile(process.env.DNA_PERSON_IMAGE);
    const result = await page.evaluate((base64) => window.segmentPhoto(base64), bytes.toString('base64'));
    expect(result.maskWidth).toBeGreaterThan(30);
    expect(result.maskHeight).toBeGreaterThan(30);
    expect(external).toEqual([]);
    const png = await page.evaluate(() => window.silhouette.canvas.toDataURL('image/png').split(',')[1]);
    await writeFile(info.outputPath('silhouette.png'), Buffer.from(png, 'base64'));
    console.log(info.project.name, result);
    await page.evaluate(() => window.useDna());
    const seam = await page.evaluate(() => {
        const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
        window.draw(0); const first = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        window.draw(8 - 1 / 30); const last = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        return first.every((value, i) => value === last[i]);
    });
    expect(seam).toBe(true);
    await page.evaluate(() => window.draw(4.8));
    await page.locator('canvas').screenshot({ path: info.outputPath('route-dna-poster.png') });
    const file = await page.evaluate(() => window.exportRecap('png'));
    await writeFile(info.outputPath('route-dna-full.png'), Buffer.from(file.base64, 'base64'));
    for (const format of ['webp', ...(await page.evaluate(() => window.mp4Supported) ? ['mp4'] : [])]) {
        const exported = await page.evaluate((format) => window.exportRecap(format), format);
        await writeFile(info.outputPath(`route-dna.${format}`), Buffer.from(exported.base64, 'base64'));
        console.log(info.project.name, 'Route DNA', format, 'bytes:', exported.size);
    }
});


test('blank photos are rejected instead of inventing a person', async ({ page }) => {
    await prototype(page);
    const result = await page.evaluate(async () => {
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
        const ctx = canvas.getContext('2d'); ctx.fillStyle = '#777'; ctx.fillRect(0, 0, 512, 512);
        try { await window.segmentPhoto(canvas.toDataURL('image/jpeg').split(',')[1]); return 'unexpected person'; }
        catch (error) { return error.message; }
    });
    expect(result).toBe('DNA_NO_PERSON');
});

test('two-person photos are rejected', async ({ page }) => {
    test.skip(!process.env.DNA_PERSON_IMAGE, 'Set DNA_PERSON_IMAGE');
    await prototype(page);
    const bytes = await readFile(process.env.DNA_PERSON_IMAGE);
    const result = await page.evaluate(async (base64) => {
        const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
        await window.segmentPhoto(base64);
        const photo = window.dnaPhoto;
        let minX = photo.width, minY = photo.height, maxX = 0, maxY = 0;
        for (let i = 0; i < photo.confidence.length; i++) {
            if (photo.confidence[i] < 0.5) continue;
            const x = i % photo.width, y = Math.floor(i / photo.width);
            minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
        const sx = image.width / photo.width, sy = image.height / photo.height;
        const cropWidth = (maxX - minX + 1) * sx, cropHeight = (maxY - minY + 1) * sy;
        const canvas = document.createElement('canvas'); canvas.width = cropWidth + 40; canvas.height = cropHeight * 2 + 80;
        const ctx = canvas.getContext('2d'); ctx.fillStyle = '#eee'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, minX * sx, minY * sy, cropWidth, cropHeight, 20, 20, cropWidth, cropHeight);
        ctx.drawImage(image, minX * sx, minY * sy, cropWidth, cropHeight, 20, cropHeight + 60, cropWidth, cropHeight);
        try { await window.segmentPhoto(canvas.toDataURL('image/jpeg').split(',')[1]); return 'unexpected single person'; }
        catch (error) { return error.message; }
    }, bytes.toString('base64'));
    expect(result).toBe('DNA_MULTIPLE_PEOPLE');
});

test('Route DNA has separate photo/settings and enables export after extraction', async ({ page }, info) => {
    test.skip(!process.env.DNA_PERSON_IMAGE, 'Set DNA_PERSON_IMAGE');
    await page.setViewportSize({ width: 375, height: 667 });
    await page.addInitScript(() => localStorage.setItem('atlas-language', 'en'));
    await prototype(page);
    const data = await page.evaluate(() => window.data);
    await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (!path.startsWith('/api/')) return route.continue();
        let body = {};
        if (path.endsWith('/accounts/me/')) body = { id: 1, username: 'dna-test', athlete_profile: { onboarding_completed: true } };
        if (path.endsWith('/records/garmin/status/')) body = { is_connected: false, status: 'idle' };
        if (path.endsWith('/records/recap/')) body = { ...data, route_count: data.activities.filter((a) => a.route).length, available_years: [2026] };
        await route.fulfill({ json: body });
    });
    await page.goto('/recap');
    await expect(page.locator('.atlas-recap-poster canvas')).toBeVisible();
    await page.getByRole('button', { name: 'Recap settings', exact: true }).click();
    await page.getByRole('button', { name: 'Route DNA', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Route DNA settings' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Final image · PNG', includeHidden: true })).toBeDisabled();
    await page.locator('input[aria-label="Athlete photo"]').setInputFiles(process.env.DNA_PERSON_IMAGE);
    await expect(page.getByRole('img', { name: 'Extracted silhouette preview' })).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole('button', { name: 'Final image · PNG', includeHidden: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Background image', exact: true }).click();
    await page.locator('.atlas-recap-background-panel input').setInputFiles(process.env.DNA_PERSON_IMAGE);
    await expect(page.locator('#recap-background-dim')).toBeVisible();
    await page.screenshot({ path: info.outputPath('route-dna-mobile-compact.png') });
    await page.getByRole('button', { name: 'Export recap', exact: true }).click();
    await page.getByRole('button', { name: 'Final image · PNG' }).click();
    await expect(page.locator('.atlas-recap-result a')).toHaveAttribute('download', /route-dna.*\.png$/);
    await page.screenshot({ path: info.outputPath('route-dna-settings.png'), fullPage: true });
    const bytes = await readFile(process.env.DNA_PERSON_IMAGE);
    await page.getByRole('button', { name: 'Recap settings', exact: true }).click();
    await page.locator('input[aria-label="Athlete photo"]').setInputFiles({ name: 'replacement.jpg', mimeType: 'image/jpeg', buffer: bytes });
    await expect(page.locator('.atlas-route-dna-settings .atlas-recap-background-name')).toHaveText('replacement.jpg');
    await expect(page.locator('.atlas-recap-result a')).toHaveCount(0);
});
