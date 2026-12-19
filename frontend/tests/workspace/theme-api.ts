import type { Page } from '@playwright/test';

/** Test-only PATCH /users/me/theme: stores the chosen theme and answers with the updated user. */
export async function mockThemeApi(page: Page, user: Record<string, unknown>) {
  const requests: { theme: string }[] = [];
  let current = user;
  await page.route('**/api/users/me/theme', async (route) => {
    const body = route.request().postDataJSON() as { theme: string };
    requests.push(body);
    current = { ...current, theme: body.theme };
    await route.fulfill({ json: current });
  });
  return requests;
}
