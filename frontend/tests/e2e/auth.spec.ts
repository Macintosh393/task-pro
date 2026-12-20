import { credentials, expect, test } from './fixtures';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });

test.describe('Auth', () => {
  test('registration authenticates the user and survives reload @registration', async ({
    page,
  }) => {
    const account = credentials();
    await test.step('Register through the form', async () => {
      await page.goto('/register');
      await page.getByLabel('Name', { exact: true }).fill(account.name);
      await page.getByLabel('Email', { exact: true }).fill(account.email);
      await page.getByLabel('Password', { exact: true }).fill(account.password);
      await page.getByRole('button', { name: 'Register Now' }).click();
      await expect(page).toHaveURL(/\/home$/);
    });
    await test.step('Read the authenticated profile after reload', async () => {
      await page.reload();
      await expect(page).toHaveURL(/\/home$/);
      const profile = await page.request.get('/api/users/me');
      expect(profile.status()).toBe(200);
      expect(await profile.json()).toMatchObject({ email: account.email });
    });
  });

  test('login and logout protect the workspace @smoke', async ({ page, context, account }) => {
    await test.step('login and logout protect the workspace', async () => {
      await context.clearCookies();
      await page.goto('/login');
      await page.getByLabel('Email', { exact: true }).fill(account.email);
      await page.getByLabel('Password', { exact: true }).fill(account.password);
      await page.getByRole('button', { name: 'Log In Now' }).click();
      await expect(page).toHaveURL(/\/home$/);
      await page.getByRole('button', { name: /log out/i }).click();
      await expect(page).not.toHaveURL(/\/home/);
      await page.goto('/home');
      await expect(page).toHaveURL(/\/login/);
      expect((await page.request.get('/api/users/me')).status()).toBe(401);
    });
  });
});
