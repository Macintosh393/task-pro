import { cardsPath, createCard, expect, openBoard, test, tomorrow } from './fixtures';

test.describe('Cards', () => {
  test('creates a card with persisted fields @smoke @mobile', async ({
    page,
    browser,
    baseURL,
    board,
    column,
    context,
  }) => {
    const deadline = tomorrow();
    const expected = {
      title: 'Release checklist',
      description: 'Verify the release',
      priority: 'high',
      deadline,
    };
    await test.step('Create a card through the form', async () => {
      await openBoard(page, board);
      await page.getByRole('button', { name: `Add another card to ${column.title}` }).click();
      const dialog = page.getByRole('dialog', { name: 'Add card' });
      await dialog.getByRole('textbox', { name: 'Title' }).fill(expected.title);
      await dialog.getByRole('textbox', { name: 'Description' }).fill(expected.description);
      await dialog.getByRole('radio', { name: 'High', exact: true }).check();
      await dialog.getByLabel('Deadline').fill(deadline);
      await dialog.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(
        page.getByRole('article').getByRole('heading', { name: expected.title }),
      ).toBeVisible();
    });
    await test.step('Read saved fields from the API after reloading', async () => {
      await page.reload();
      await expect(
        page.getByRole('article').getByRole('heading', { name: expected.title }),
      ).toBeVisible();
      const response = await page.request.get(cardsPath(board, column));
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual([expect.objectContaining(expected)]);
    });
    await test.step('Open saved data in a new authenticated browser context', async () => {
      const fresh = await browser.newContext({ baseURL });
      try {
        await fresh.addCookies(await context.cookies());
        const otherPage = await fresh.newPage();
        await openBoard(otherPage, board);
        await expect(
          otherPage.getByRole('article').getByRole('heading', { name: expected.title }),
        ).toBeVisible();
      } finally {
        await fresh.close();
      }
    });
  });

  test('deletes a card from the UI and database @smoke', async ({
    page,
    context,
    board,
    column,
  }) => {
    await test.step('deletes a card from the UI and database', async () => {
      const card = await createCard(context.request, board, column);
      await openBoard(page, board);
      await page.getByRole('button', { name: `Delete card ${card.title}` }).click();
      await expect(page.getByRole('article')).toHaveCount(0);
      await page.reload();
      await expect(
        page.getByRole('button', { name: `Add another card to ${column.title}` }),
      ).toBeVisible();
      await expect(page.getByRole('article')).toHaveCount(0);
      const response = await page.request.get(cardsPath(board, column));
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual([]);
    });
  });

  test('invalid form fields do not create a card', async ({ page, board, column }) => {
    await test.step('invalid form fields do not create a card', async () => {
      await openBoard(page, board);
      await page.getByRole('button', { name: `Add another card to ${column.title}` }).click();
      const dialog = page.getByRole('dialog', { name: 'Add card' });
      await dialog.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(dialog.getByText('Enter a title between 1 and 255 characters.')).toBeVisible();
      await expect(dialog.getByText('Enter a description.')).toBeVisible();
      const response = await page.request.get(cardsPath(board, column));
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual([]);
    });
  });

  test('filters cards by priority and restores all cards', async ({
    page,
    context,
    board,
    column,
  }) => {
    await test.step('filters cards by priority and restores all cards', async () => {
      await createCard(context.request, board, column, 'High priority', 'high');
      await createCard(context.request, board, column, 'Low priority', 'low');
      await openBoard(page, board);
      const titles = page.getByRole('article').getByRole('heading');
      await expect(titles).toHaveText(['High priority', 'Low priority']);
      for (const [name, expected] of [
        ['High', ['High priority']],
        ['Medium', []],
        ['Show all', ['High priority', 'Low priority']],
      ] as const) {
        await page.getByRole('button', { name: 'Filters', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Filters' });
        await dialog.getByRole('radio', { name, exact: true }).check();
        await dialog.getByRole('button', { name: 'Close dialog' }).click();
        await expect(titles).toHaveText([...expected]);
      }
    });
  });
});
