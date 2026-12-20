import { randomUUID } from 'node:crypto';
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';

export const credentials = () => ({
  name: 'E2E User',
  email: `e2e-${randomUUID()}@example.test`,
  password: `Test-${randomUUID()}`,
});

export type Account = ReturnType<typeof credentials>;
export type Board = { id: string; title: string };
export type Column = { id: string; title: string };
export type Card = {
  id: string;
  title: string;
  description: string;
  priority: string;
  deadline: string;
};

export async function register(api: APIRequestContext, account = credentials()) {
  const response = await api.post('/api/auth/register', { data: account });
  expect(response.status()).toBe(201);
  return account;
}

export async function createBoard(api: APIRequestContext, title = 'Test board'): Promise<Board> {
  const response = await api.post('/api/boards', {
    data: { title: `e2e-${randomUUID()}-${title}` },
  });
  expect(response.status()).toBe(201);
  return response.json();
}

export async function createColumn(api: APIRequestContext, board: Board): Promise<Column> {
  const response = await api.post(`/api/boards/${board.id}/columns`, { data: { title: 'Work' } });
  expect(response.status()).toBe(201);
  return response.json();
}

export const cardsPath = (board: Board, column: Column) =>
  `/api/boards/${board.id}/columns/${column.id}/cards`;

export const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

export async function createCard(
  api: APIRequestContext,
  board: Board,
  column: Column,
  title = 'Saved card',
  priority = 'high',
): Promise<Card> {
  const response = await api.post(cardsPath(board, column), {
    data: { title, description: 'Card description', priority, deadline: tomorrow() },
  });
  expect(response.status()).toBe(201);
  return response.json();
}

export async function openBoard(page: Page, board: Board) {
  await page.goto(`/home?boardId=${board.id}`);
  await expect(
    page.getByRole('heading', { level: 1, name: board.title, exact: true }),
  ).toBeVisible();
}

export const test = base.extend<{
  account: Account;
  board: Board;
  column: Column;
  ownedBoards: string[];
}>({
  account: async ({ playwright, context, baseURL }, provide) => {
    const email = process.env.E2E_EMAIL;
    const password = process.env.E2E_PASSWORD;
    if (!email || !password)
      throw new Error('Set dedicated E2E_EMAIL and E2E_PASSWORD credentials.');
    const account = { name: 'E2E User', email, password };
    const api = await playwright.request.newContext({ baseURL });
    try {
      const login = await api.post('/api/auth/login', { data: { email, password } });
      expect(login.status()).toBe(200);
      await context.addCookies((await api.storageState()).cookies);
      await provide(account);
    } finally {
      try {
        const results = await Promise.allSettled([
          api.post('/api/auth/logout'),
          context.request.post('/api/auth/logout'),
        ]);
        for (const result of results) {
          expect(result.status).toBe('fulfilled');
          if (result.status === 'fulfilled') expect(result.value.status()).toBe(204);
        }
      } finally {
        await api.dispose();
      }
    }
  },
  ownedBoards: async ({ context, account }, provide) => {
    void account;
    const ids: string[] = [];
    try {
      await provide(ids);
    } finally {
      const results = await Promise.allSettled(
        ids.map(async (id) => {
          const response = await context.request.delete(`/api/boards/${id}`);
          expect([204, 404], `Cleanup board ${id}`).toContain(response.status());
        }),
      );
      const failures = results.filter((result) => result.status === 'rejected');
      expect(failures, 'Board cleanup failures').toEqual([]);
    }
  },
  board: async ({ context, ownedBoards }, provide) => {
    const board = await createBoard(context.request);
    ownedBoards.push(board.id);
    await provide(board);
  },
  column: async ({ context, board }, provide) => {
    await provide(await createColumn(context.request, board));
  },
});

export { expect };
