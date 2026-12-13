import { expect, test } from '@playwright/test';

for (const theme of ['Dark', 'Light', 'Violet']) {
  for (const width of [320, 768, 1440]) {
    test(`${theme} card contains long text at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/iframe.html?id=workspace-board-card--long-text&viewMode=story&globals=theme:${theme}`);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());

      const card = page.getByRole('article');
      await expect(card.getByRole('heading')).toBeVisible();
      await expect(card.getByText('Without priority')).toBeVisible();
      await expect(card.locator('time')).toHaveAttribute('datetime', '2023-05-12');
      await expect(card.getByRole('img', { name: 'Due today' })).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      expect(await card.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
        width === 320 ? width - 32 : 334,
      );
    });
  }
}

for (const [deadline, expected] of [
  ['2023-05-11', 0],
  ['2023-05-12', 1],
  ['2023-05-13', 0],
] as const) {
  test(`renders ${expected} deadline bells for ${deadline} when today is May 12`, async ({ page }) => {
    await page.goto(`/iframe.html?id=workspace-board-card--due-today&viewMode=story&args=deadline:${deadline}`);

    const card = page.getByRole('article');
    await expect(card.locator('time')).toHaveAttribute('datetime', deadline);
    await expect(card.getByRole('img', { name: 'Due today' })).toHaveCount(expected);
  });
}
