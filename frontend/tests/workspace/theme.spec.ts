import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

type Stored = { id: string; username: string; email: string; avatarUrl: null; theme: string };

/** A tiny backend: GET /users/me and PATCH /users/me/theme share one stored user. */
async function mockProfile(page: Page, theme: string) {
  const stored: Stored = {
    id: 'theme-user',
    username: 'Theme user',
    email: 'theme@example.test',
    avatarUrl: null,
    theme,
  };
  const patches: unknown[] = [];
  const control = {
    stored,
    patches,
    failNext: false,
    hold: null as null | Promise<void>,
  };
  await page.route('**/api/users/me', (route) => route.fulfill({ json: stored }));
  await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401, json: {} }));
  await page.route('**/api/boards', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/users/me/theme', async (route) => {
    const body = route.request().postDataJSON() as { theme: string };
    patches.push(body);
    const hold = control.hold;
    control.hold = null;
    if (hold) await hold;
    if (control.failNext) {
      await route.fulfill({ status: 500, json: { message: 'Server error' } });
      return;
    }
    stored.theme = body.theme;
    await route.fulfill({ json: stored });
  });
  return control;
}

const html = (page: Page) => page.locator('html');
const trigger = (page: Page) => page.getByRole('button', { name: 'Theme', exact: true });

async function pick(page: Page, name: 'Light' | 'Dark' | 'Violet') {
  await trigger(page).click();
  await page.getByRole('menuitemradio', { name, exact: true }).click();
}

test('restores the profile theme after a reload and saves a new choice', async ({ page }) => {
  const profile = await mockProfile(page, 'violet');
  await page.goto('/home');
  await expect(trigger(page)).toBeVisible();
  await expect(html(page)).toHaveAttribute('data-theme', 'violet');
  await trigger(page).click();
  await expect(page.getByRole('menuitemradio', { name: 'Violet' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.keyboard.press('Escape');
  expect(profile.patches).toEqual([]);

  await pick(page, 'Light');
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
  await expect.poll(() => profile.patches).toEqual([{ theme: 'light' }]);
  await expect.poll(() => profile.stored.theme).toBe('light');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.reload();
  await expect(trigger(page)).toBeVisible();
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
  expect(profile.patches).toEqual([{ theme: 'light' }]);
});

test('falls back to the dark theme when the profile theme is unknown', async ({ page }) => {
  await mockProfile(page, 'blue');
  await page.goto('/home');
  await expect(trigger(page)).toBeVisible();
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
});

for (const theme of ['dark', 'light', 'violet']) {
  test(`restores the previous ${theme} theme and announces a failed save`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const profile = await mockProfile(page, theme);
    await page.goto('/home');
    await expect(html(page)).toHaveAttribute('data-theme', theme);
    profile.failNext = true;

    await pick(page, theme === 'light' ? 'Violet' : 'Light');

    const alert = page.getByRole('alert');
    await expect(alert).toHaveText('Could not save your theme. The previous theme was restored.');
    await expect(html(page)).toHaveAttribute('data-theme', theme);
    expect(profile.stored.theme).toBe(theme);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    profile.failNext = false;
    await pick(page, theme === 'light' ? 'Violet' : 'Light');
    await expect(alert).toHaveCount(0);
    await expect(html(page)).toHaveAttribute('data-theme', theme === 'light' ? 'violet' : 'light');
  });
}

test('rapid choices are saved one at a time and end in the last one', async ({ page }) => {
  const profile = await mockProfile(page, 'dark');
  await page.goto('/home');
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  let release!: () => void;
  profile.hold = new Promise<void>((resolve) => {
    release = resolve;
  });

  await pick(page, 'Light');
  await expect.poll(() => profile.patches).toEqual([{ theme: 'light' }]);
  await pick(page, 'Violet');
  await expect(html(page)).toHaveAttribute('data-theme', 'violet');
  expect(profile.patches).toEqual([{ theme: 'light' }]);

  release();
  await expect.poll(() => profile.patches).toEqual([{ theme: 'light' }, { theme: 'violet' }]);
  await expect.poll(() => profile.stored.theme).toBe('violet');
  await expect(html(page)).toHaveAttribute('data-theme', 'violet');
  await page.reload();
  await expect(html(page)).toHaveAttribute('data-theme', 'violet');
});
