import { cardsPath, createCard, expect, test } from './fixtures';

test.describe('Ownership', () => {
  test('another user cannot read, create or delete cards on a private board', async ({
    playwright,
    baseURL,
    context,
    board,
    column,
  }) => {
    await test.step('another user cannot read, create or delete cards on a private board', async () => {
      const card = await createCard(context.request, board, column);
      const stranger = await playwright.request.newContext({ baseURL });
      try {
        const email = process.env.E2E_OTHER_EMAIL;
        const password = process.env.E2E_OTHER_PASSWORD;
        if (!email || !password || email === process.env.E2E_EMAIL)
          throw new Error('Set a different dedicated E2E_OTHER_EMAIL and E2E_OTHER_PASSWORD.');
        expect(
          (await stranger.post('/api/auth/login', { data: { email, password } })).status(),
        ).toBe(200);
        const path = cardsPath(board, column);
        expect((await stranger.get(path)).status()).toBe(404);
        expect(
          (
            await stranger.post(path, { data: { title: 'Intruder', description: 'Forbidden' } })
          ).status(),
        ).toBe(404);
        expect((await stranger.delete(`${path}/${card.id}`)).status()).toBe(404);
        const ownerResponse = await context.request.get(path);
        expect(ownerResponse.status()).toBe(200);
        expect(await ownerResponse.json()).toEqual([
          expect.objectContaining({ id: card.id, title: card.title }),
        ]);
      } finally {
        try {
          expect((await stranger.post('/api/auth/logout')).status()).toBe(204);
        } finally {
          await stranger.dispose();
        }
      }
    });
  });
});
