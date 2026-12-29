import { test, expect } from '@playwright/test';

test.use({ hasTouch: true });

async function mockLogin(page) {
    const submissions = [];
    await page.addInitScript(() => localStorage.setItem('atlas-language', 'en'));
    await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (!path.startsWith('/api/')) return route.continue();
        if (path.endsWith('/accounts/me/')) return route.fulfill({ status: 403, json: {} });
        if (path.endsWith('/accounts/login/')) {
            submissions.push(route.request().postDataJSON());
            return route.fulfill({ status: 401, json: { detail: 'Invalid credentials' } });
        }
        return route.fulfill({ json: {} });
    });
    await page.goto('/login');
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
    return submissions;
}

test('one tap submits login without opening a tooltip', async ({ page }) => {
    const submissions = await mockLogin(page);
    expect(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)).toBe(false);
    await page.getByRole('textbox', { name: 'Username', exact: true }).fill('runner');
    await page.getByLabel('Password', { exact: true }).fill('test-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).tap();
    await expect(page.getByText('Invalid username or password')).toBeVisible();
    expect(submissions).toEqual([{ username: 'runner', password: 'test-password' }]);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
});

test('one tap goes back without opening a tooltip', async ({ page }) => {
    await mockLogin(page);
    await page.getByRole('button', { name: 'Back', exact: true }).tap();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
});

test('theme and language switch on the first tap', async ({ page }) => {
    await mockLogin(page);
    await page.locator('span[aria-label="Dark"]').tap();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.locator('span[aria-label="Русский"]').tap();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.getByRole('tooltip')).toHaveCount(0);
});

test('desktop mouse still shows tooltips', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, hasTouch: false, isMobile: false, serviceWorkers: 'block' });
    try {
        const page = await context.newPage();
        await mockLogin(page);
        await page.getByRole('button', { name: 'Sign in', exact: true }).hover();
        await expect(page.getByRole('tooltip')).toHaveText('Sign in');
    } finally { await context.close(); }
});
