import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const user = {
  id: 'test-user',
  username: 'Current user',
  email: 'current@example.test',
  avatarUrl: null,
  theme: 'dark',
};

/** Test-only help API: no email is sent. */
async function mockHelpApi(page: Page) {
  const state = {
    error: null as null | { status: number; json: unknown },
    abort: false,
    /** While set, the request waits for this promise, so a test can look at the pending state. */
    hold: null as null | Promise<void>,
    requests: [] as unknown[],
  };
  await page.route('**/api/users/me', (route) => route.fulfill({ json: user }));
  await page.route('**/api/boards', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/help-requests', async (route) => {
    state.requests.push(route.request().postDataJSON());
    await state.hold;
    if (state.abort) return route.abort('connectionrefused');
    return route.fulfill(state.error ?? { status: 204 });
  });
  return state;
}

async function openHelp(page: Page) {
  const menu = page.getByRole('button', { name: 'Open navigation' });
  const trigger = page.getByRole('button', { name: 'Need help?' });
  await expect(page.getByRole('heading', { name: 'My boards' }).or(menu)).toBeVisible();
  if (await menu.isVisible()) await menu.click();
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Need help' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function fill(dialog: ReturnType<Page['getByRole']>) {
  await dialog.getByLabel('Email address').fill('user@example.com');
  await dialog.getByLabel('Comment').fill('The board does not open.\nPlease help.');
}

for (const width of [375, 768, 1440]) {
  for (const theme of ['dark', 'light', 'violet']) {
    test(`matches the design at ${width}px in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      await mockHelpApi(page);
      await page.goto('/home');
      await page.evaluate((value) => {
        document.documentElement.dataset.theme = value;
      }, theme);
      const dialog = await openHelp(page);
      await page.evaluate(() => document.fonts.ready);
      const email = dialog.getByLabel('Email address');
      const comment = dialog.getByLabel('Comment');
      const send = dialog.getByRole('button', { name: 'Send' });
      await expect(email).toBeFocused();
      await expect(dialog).toHaveCSS('width', width === 375 ? '335px' : '400px');

      const shell = (await dialog.boundingBox())!;
      const top = async (locator: typeof email) =>
        Math.round((await locator.boundingBox())!.y - shell.y);
      expect(await top(email)).toBe(75);
      expect(await top(comment)).toBe(138);
      expect(await top(send)).toBe(282);
      await expect(email).toHaveCSS('height', '49px');
      await expect(comment).toHaveCSS('height', '120px');
      await expect(send).toHaveCSS('height', '49px');
      await page.screenshot({ path: `test-results/help-${width}-${theme}.png` });
      const { violations } = await new AxeBuilder({ page }).include('.ui-modal').analyze();
      expect(violations).toEqual([]);
    });
  }
}

test('sends the request, confirms it and returns the focus', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 812 });
  const api = await mockHelpApi(page);
  await page.goto('/home');
  const dialog = await openHelp(page);
  await fill(dialog);
  await dialog.getByRole('button', { name: 'Send' }).click();

  await expect(dialog.getByRole('status')).toContainText('Your message has been sent');
  expect(api.requests).toEqual([
    { email: 'user@example.com', comment: 'The board does not open.\nPlease help.' },
  ]);
  const done = dialog.getByRole('button', { name: 'Done' });
  await expect(done).toBeFocused();
  await page.screenshot({ path: 'test-results/help-sent.png' });
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Need help?' })).toBeFocused();

  // A new request starts from an empty form.
  await openHelp(page);
  await expect(dialog.getByLabel('Comment')).toHaveValue('');
});

test('shows validation errors without sending', async ({ page }) => {
  const api = await mockHelpApi(page);
  await page.goto('/home');
  const dialog = await openHelp(page);
  await dialog.getByLabel('Email address').fill('user');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog.getByText('Please enter a valid email address')).toBeVisible();
  await expect(dialog.getByText('Comment is required')).toBeVisible();
  await expect(dialog.getByLabel('Comment')).toHaveAttribute('aria-invalid', 'true');
  await page.screenshot({ path: 'test-results/help-invalid.png' });
  const { violations } = await new AxeBuilder({ page }).include('.ui-modal').analyze();
  expect(violations).toEqual([]);
  expect(api.requests).toEqual([]);

  // Correcting the fields clears the errors and lets the same form go through.
  await fill(dialog);
  await expect(dialog.getByText('Comment is required')).toBeHidden();
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog.getByRole('status')).toContainText('has been sent');
  expect(api.requests).toHaveLength(1);
});

test('returns the focus to the menu button on mobile', async ({ page }) => {
  await mockHelpApi(page);
  await page.goto('/home');
  const dialog = await openHelp(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeFocused();
});

test('keeps the message after a server or network error and retries', async ({ page }) => {
  const api = await mockHelpApi(page);
  api.error = {
    status: 503,
    json: { message: 'Could not send your message. Please try again later.' },
  };
  await page.goto('/home');
  const dialog = await openHelp(page);
  await fill(dialog);
  const send = dialog.getByRole('button', { name: 'Send' });
  await send.click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Could not send your message. Please try again later.',
  );
  await expect(dialog.getByLabel('Comment')).toHaveValue(/board does not open/);
  // Sending disabled the focused button; the keyboard user must not end up outside the dialog.
  await expect(send).toBeFocused();
  await page.screenshot({ path: 'test-results/help-error.png' });

  api.error = null;
  api.abort = true;
  await send.click();
  await expect(dialog.getByRole('alert')).toHaveText(/Could not send your message/);

  api.abort = false;
  await send.click();
  await expect(dialog.getByRole('status')).toContainText('has been sent');
  expect(api.requests).toHaveLength(3);
});

test('stays open while sending, even when Escape is pressed repeatedly', async ({ page }) => {
  const api = await mockHelpApi(page);
  let release!: () => void;
  api.hold = new Promise((resolve) => (release = resolve));
  await page.goto('/home');
  const dialog = await openHelp(page);
  await fill(dialog);
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog.getByRole('button', { name: 'Close dialog' })).toBeDisabled();
  for (let press = 0; press < 3; press++) await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  release();
  await expect(dialog.getByRole('status')).toContainText('has been sent');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
