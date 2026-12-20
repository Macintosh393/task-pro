import { randomUUID } from 'node:crypto';
import { expect, openBoard, test } from './fixtures';

test.describe('Boards and columns', () => {
  test('creates a board and reopens its persisted title @smoke', async ({ page, ownedBoards }) => {
    await test.step('creates a board and reopens its persisted title', async () => {
      const title = `e2e-${randomUUID()}-Product launch`;
      await page.goto('/home');
      await page.getByRole('button', { name: 'Create a new board' }).click();
      const dialog = page.getByRole('dialog', { name: 'New board' });
      await dialog.getByRole('textbox', { name: 'Title' }).fill(title);
      const saved = page.waitForResponse(
        (response) =>
          response.url().endsWith('/api/boards') && response.request().method() === 'POST',
      );
      await dialog.getByRole('button', { name: 'Create', exact: true }).click();
      const created = await saved;
      if (created.status() === 201) ownedBoards.push((await created.json()).id);
      expect(created.status()).toBe(201);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      const response = await page.request.get('/api/boards');
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual(
        expect.arrayContaining([expect.objectContaining({ title })]),
      );
    });
  });

  test('creates a column on its board and persists it @smoke', async ({ page, board }) => {
    await test.step('creates a column on its board and persists it', async () => {
      await openBoard(page, board);
      await page.getByRole('button', { name: 'Add another column' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add column' });
      await dialog.getByRole('textbox', { name: 'Title' }).fill('Ready');
      await dialog.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByRole('heading', { level: 2, name: 'Ready' })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('heading', { level: 2, name: 'Ready' })).toBeVisible();
      const response = await page.request.get(`/api/boards/${board.id}/columns`);
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual(
        expect.arrayContaining([expect.objectContaining({ title: 'Ready', boardId: board.id })]),
      );
    });
  });
});
