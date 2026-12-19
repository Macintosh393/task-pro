import { expect, test, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { Card } from '../../src/features/cards/queries/card-queries';

const user = {
  id: 'test-user',
  username: 'Column owner',
  email: 'columns@example.test',
  avatarUrl: null,
  theme: 'dark',
};

const boardId = '0b1e7f6a-1d2c-4e5f-8a9b-0c1d2e3f4a5b';
const now = new Date().toISOString();
const board = {
  id: boardId,
  title: 'Project office',
  icon: 'project',
  background: 'none',
  createdAt: now,
  updatedAt: now,
};

type Column = {
  id: string;
  boardId: string;
  title: string;
  position: number;
  createdAt: string;
  updatedAt: string;
};

const columnId = (index: number) => `c0000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

/** Test-only in-memory columns API that follows the feat/be-columns contract. */
async function mockColumnsApi(page: Page, titles: string[] = []) {
  const columns: Column[] = titles.map((title, position) => ({
    id: columnId(position + 1),
    boardId,
    title,
    position,
    createdAt: now,
    updatedAt: now,
  }));
  const state = {
    failList: false,
    createError: null as null | { status: number; json: unknown },
    abortCreate: false,
    deleteError: null as null | { status: number; json: unknown },
    abortDelete: false,
    /** While set, DELETE waits for this promise, so a test can look at the pending state. */
    holdDelete: null as null | Promise<void>,
    /** Per column: DELETE of that column waits for the promise, then aborts if listed. */
    holdDeleteOf: {} as Record<string, Promise<void> | undefined>,
    abortDeleteOf: new Set<string>(),
    deleteRequests: 0,
    deleted: [] as string[],
    /** Deletes a column on the "server" only, as another tab or client would. */
    removeElsewhere: (id: string) => {
      const index = columns.findIndex((item) => item.id === id);
      if (index !== -1) columns.splice(index, 1);
    },
    updateError: null as null | { status: number; json: unknown },
    abortUpdate: false,
  };
  await page.route('**/api/users/me', (route) => route.fulfill({ status: 200, json: user }));
  await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401, json: {} }));
  await page.route('**/api/boards', (route) => route.fulfill({ status: 200, json: [board] }));
  await page.route('**/api/boards/*', (route) => route.fulfill({ status: 200, json: board }));
  await page.route('**/api/boards/*/columns/*/cards', (route) =>
    route.fulfill({ status: 200, json: [] }),
  );
  await page.route('**/api/boards/*/columns', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      if (state.abortCreate) return route.abort('connectionrefused');
      if (state.createError) return route.fulfill(state.createError);
      const body = request.postDataJSON() as { title: string };
      // Positions may have gaps (after deletions); the order is what counts.
      const position = Math.max(-1, ...columns.map((column) => column.position)) + 2;
      const column = {
        id: columnId(columns.length + 1),
        boardId,
        title: body.title.trim(),
        position,
        createdAt: now,
        updatedAt: now,
      };
      columns.push(column);
      return route.fulfill({ status: 201, json: column });
    }
    if (state.failList) {
      return route.fulfill({ status: 500, json: { message: 'Internal server error' } });
    }
    return route.fulfill({
      status: 200,
      json: [...columns].sort((a, b) => a.position - b.position),
    });
  });
  await page.route('**/api/boards/*/columns/*', async (route: Route) => {
    const request = route.request();
    if (request.method() !== 'PATCH') return route.fallback();
    if (state.abortUpdate) return route.abort('connectionrefused');
    if (state.updateError) return route.fulfill(state.updateError);
    const id = new URL(request.url()).pathname.split('/').pop();
    const column = columns.find((item) => item.id === id);
    if (!column) return route.fulfill({ status: 404, json: { message: 'Column not found' } });
    column.title = (request.postDataJSON() as { title: string }).title.trim();
    return route.fulfill({ status: 200, json: column });
  });
  await page.route('**/api/boards/*/columns/*', async (route: Route) => {
    const request = route.request();
    if (request.method() !== 'DELETE') return route.fallback();
    state.deleteRequests += 1;
    const id = new URL(request.url()).pathname.split('/').pop()!;
    if (state.holdDelete) await state.holdDelete;
    if (state.holdDeleteOf[id]) await state.holdDeleteOf[id];
    if (state.abortDelete || state.abortDeleteOf.has(id)) return route.abort('connectionrefused');
    if (state.deleteError) return route.fulfill(state.deleteError);
    const index = columns.findIndex((item) => item.id === id);
    if (index === -1) return route.fulfill({ status: 404, json: { message: 'Column not found' } });
    columns.splice(index, 1);
    state.deleted.push(id);
    return route.fulfill({ status: 204, body: '' });
  });
  return state;
}

async function openBoard(page: Page) {
  await page.goto('/home?boardId=' + boardId);
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
}

const columnTitles = (page: Page) =>
  page.getByRole('list', { name: 'Columns' }).getByRole('heading', { level: 2 }).allTextContents();

const viewports = [
  { width: 375, columnWidth: 335, modalWidth: 335 },
  { width: 768, columnWidth: 334, modalWidth: 350 },
  { width: 1440, columnWidth: 334, modalWidth: 350 },
];

for (const { width, columnWidth, modalWidth } of viewports) {
  test(`loads columns in order and adds one before Add another column at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockColumnsApi(page, ['To Do', 'In progress']);
    await openBoard(page);
    expect(await columnTitles(page)).toEqual(['To Do', 'In progress']);
    const firstColumn = page.locator('.workspace-column').first();
    expect((await firstColumn.boundingBox())?.width).toBe(columnWidth);

    const add = page.getByRole('button', { name: 'Add another column' });
    await add.click();
    const modal = page.getByRole('dialog', { name: 'Add column' });
    await expect(modal).toBeVisible();
    expect((await modal.boundingBox())?.width).toBe(modalWidth);
    const title = modal.getByRole('textbox', { name: 'Title' });
    await expect(title).toBeFocused();

    await modal.getByRole('button', { name: 'Add' }).click();
    await expect(modal.getByText('Title is required')).toBeVisible();

    await title.fill('  Done ');
    await modal.getByRole('button', { name: 'Add' }).click();
    await expect(modal).toBeHidden();
    await expect.poll(() => columnTitles(page)).toEqual(['To Do', 'In progress', 'Done']);
    // Add another column stays the last control on the board, right of every column.
    const lastColumn = (await page.locator('.workspace-column').last().boundingBox())!;
    const addBox = (await add.boundingBox())!;
    expect(addBox.x).toBeGreaterThan(lastColumn.x + lastColumn.width);

    await page.reload();
    await expect.poll(() => columnTitles(page)).toEqual(['To Do', 'In progress', 'Done']);
  });
}

test('an empty board shows only Add another column', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockColumnsApi(page);
  await openBoard(page);
  await expect(page.getByRole('button', { name: 'Add another column' })).toBeVisible();
  await expect(page.locator('.workspace-column')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Columns' })).toBeHidden();
});

for (const [theme, width] of [
  ['dark', 375],
  ['light', 768],
  ['violet', 1440],
] as const) {
  test(`loads cards in order and after reload in ${theme} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.clock.setFixedTime(new Date('2026-12-12T23:30:00Z'));
    await mockColumnsApi(page, ['Work', 'Empty']);
    const cards = [
      {
        id: 'older',
        title: 'First card',
        description: 'Long description '.repeat(40).trim(),
        priority: 'low',
        deadline: '2026-12-11',
      },
      {
        id: 'today',
        title: 'Second card',
        description: 'Due today in UTC',
        priority: 'high',
        deadline: '2026-12-12',
      },
      {
        id: 'next',
        title: 'Third card',
        description: 'Due tomorrow in UTC',
        priority: 'none',
        deadline: '2026-12-13',
      },
    ];
    const cardsPath = `**/api/boards/${boardId}/columns/${columnId(1)}/cards`;
    await page.route(cardsPath, (route) => route.fulfill({ status: 200, json: cards }));

    await page.goto(`/home?boardId=${boardId}`);
    await page.getByRole('button', { name: 'Theme', exact: true }).click();
    await page.getByRole('menuitemradio', { name: new RegExp(`^${theme}$`, 'i') }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const work = page
      .locator('.workspace-column')
      .filter({ has: page.getByRole('heading', { name: 'Work' }) });
    const empty = page
      .locator('.workspace-column')
      .filter({ has: page.getByRole('heading', { name: 'Empty' }) });
    await expect(work.getByRole('article').getByRole('heading')).toHaveText(
      cards.map((card) => card.title),
    );
    await expect(empty.locator('.workspace-column__cards')).toBeHidden();
    await expect(
      work.getByRole('article').nth(1).getByRole('img', { name: 'Due today' }),
    ).toBeVisible();
    await expect(work.getByRole('img', { name: 'Due today' })).toHaveCount(1);
    await expect(work.getByRole('article').first().locator('p')).toHaveText(cards[0].description);
    // Every card keeps the 334×154 source frame (335 wide on mobile, like its column), with
    // long text and with the bell, and never reaches past its column.
    const column = (await work.boundingBox())!;
    for (const card of await work.getByRole('article').all()) {
      const box = (await card.boundingBox())!;
      expect(box.width).toBe(column.width);
      expect(box.height).toBe(154);
      expect(box.x).toBe(column.x);
      expect(await card.evaluate((element) => element.scrollWidth)).toBe(column.width);
    }
    const list = work.locator('.workspace-column__cards');
    expect(await list.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);

    const reloaded = page.waitForResponse((response) =>
      response.url().endsWith(`/${columnId(1)}/cards`),
    );
    await page.reload();
    await reloaded;
    await expect(work.getByRole('article').getByRole('heading')).toHaveText(
      cards.map((card) => card.title),
    );
  });
}

test('moves the deadline bell to the new UTC day without reloading', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-12T23:55:00Z') });
  await mockColumnsApi(page, ['Work']);
  await page.route(`**/api/boards/${boardId}/columns/${columnId(1)}/cards`, (route) =>
    route.fulfill({
      json: [
        {
          id: 'first',
          title: 'First',
          description: 'Due December 12',
          priority: 'none',
          deadline: '2026-12-12',
        },
        {
          id: 'second',
          title: 'Second',
          description: 'Due December 13',
          priority: 'none',
          deadline: '2026-12-13',
        },
      ],
    }),
  );
  await openBoard(page);
  const first = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: 'First' }) });
  const second = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: 'Second' }) });
  await expect(first.getByRole('img', { name: 'Due today' })).toBeVisible();
  await page.clock.fastForward(5 * 60 * 1000);
  await expect(first.getByRole('img', { name: 'Due today' })).toHaveCount(0);
  await expect(second.getByRole('img', { name: 'Due today' })).toBeVisible();
});

async function mockCardActions(page: Page, initialCards: Card[] = [], column = 1) {
  const cards = [...initialCards];
  const state = {
    reads: 0,
    creates: 0,
    failCreate: false,
    holdCreate: Promise.resolve(),
    holdRead: Promise.resolve(),
    updates: [] as Partial<Card>[],
    failUpdate: false,
    holdUpdate: Promise.resolve(),
    cards,
  };
  const path = `**/api/boards/${boardId}/columns/${columnId(column)}/cards`;
  await page.route(`${path}/*`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const changes = route.request().postDataJSON() as Partial<Card>;
    state.updates.push(changes);
    await state.holdUpdate;
    if (state.failUpdate) return route.fulfill({ status: 500, json: {} });
    const card = cards.find(({ id }) => route.request().url().endsWith(`/${id}`));
    if (!card) return route.fulfill({ status: 404, json: { message: 'Card not found' } });
    Object.assign(card, changes);
    return route.fulfill({ json: card });
  });
  await page.route(path, async (route) => {
    if (route.request().method() === 'POST') {
      state.creates += 1;
      await state.holdCreate;
      if (state.failCreate) return route.fulfill({ status: 500, json: {} });
      const created = { ...route.request().postDataJSON(), id: `card-${state.creates}` } as Card;
      cards.push(created);
      return route.fulfill({ status: 201, json: created });
    }
    state.reads += 1;
    await state.holdRead;
    return route.fulfill({ json: cards });
  });
  return state;
}

const actionCards: Card[] = [
  { id: 'one', title: 'First card', description: 'First', priority: 'low', deadline: '2026-12-12' },
  {
    id: 'two',
    title: 'Second card',
    description: 'Second',
    priority: 'high',
    deadline: '2026-12-12',
  },
  {
    id: 'three',
    title: 'Third card',
    description: 'Third',
    priority: 'low',
    deadline: '2026-12-12',
  },
];

test('filters by priority locally, handles no matches and restores the original order', async ({
  page,
}) => {
  await mockColumnsApi(page, ['Work']);
  const state = await mockCardActions(page, actionCards);
  await openBoard(page);
  const titles = page.getByRole('article').getByRole('heading');
  await expect(titles).toHaveText(actionCards.map((card) => card.title));
  const choose = async (name: string) => {
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    await page.getByRole('radio', { name, exact: true }).check();
    await page.keyboard.press('Escape');
  };
  const initialReads = state.reads;
  await choose('Low');
  await expect(titles).toHaveText(['First card', 'Third card']);
  await choose('Medium');
  await expect(page.getByText('No cards match this priority.')).toBeVisible();
  await expect(titles).toHaveCount(0);
  await choose('Show all');
  await expect(titles).toHaveText(actionCards.map((card) => card.title));
  expect(state.reads).toBe(initialReads);
});

for (const [theme, width] of [
  ['dark', 375],
  ['light', 768],
  ['violet', 1440],
] as const) {
  test(`adds a card to the selected column in ${theme} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.clock.setFixedTime(new Date('2026-12-12T18:00:00Z'));
    await mockColumnsApi(page, ['Empty', 'Work']);
    const state = await mockCardActions(page, actionCards.slice(0, 1), 2);
    await openBoard(page);
    await page.getByRole('button', { name: 'Theme', exact: true }).click();
    await page.getByRole('menuitemradio', { name: new RegExp(`^${theme}$`, 'i') }).click();
    const trigger = page.getByRole('button', { name: 'Add another card to Work' });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Add card' });
    await expect(dialog.getByRole('textbox', { name: 'Title' })).toBeFocused();
    await expect(dialog.getByRole('radio', { name: 'Without priority' })).toBeChecked();
    const deadline = dialog.getByRole('button', { name: /^Deadline/ });
    await expect(deadline).toHaveText('Today, December 12');
    // Label colors: 14px swatches on a 24px pitch, the WCAG 2.2 target size.
    const swatches = dialog.getByRole('radio');
    const [none, low] = [
      (await swatches.nth(0).boundingBox())!,
      (await swatches.nth(1).boundingBox())!,
    ];
    expect(low.x - none.x).toBe(24);
    // The close glyph sits 14px from the top and right edges of the dialog.
    const box = (await dialog.boundingBox())!;
    const close = (await dialog
      .getByRole('button', { name: 'Close dialog' })
      .locator('svg')
      .boundingBox())!;
    expect(box.x + box.width - (close.x + close.width)).toBe(14);
    expect(close.y - box.y).toBe(14);
    await deadline.click();
    const calendar = page.getByRole('dialog', { name: 'Choose a deadline' });
    await expect(
      calendar.getByRole('button', { name: 'Saturday, December 12, 2026' }),
    ).toBeFocused();
    await expect(
      calendar.getByRole('button', { name: 'Friday, December 11, 2026' }),
    ).toBeDisabled();
    await expect(calendar.getByRole('button', { name: 'Previous month' })).toBeDisabled();
    // Escape closes the calendar only; the second one closes the dialog.
    await page.keyboard.press('Escape');
    await expect(calendar).toBeHidden();
    await expect(deadline).toBeFocused();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await dialog.getByRole('textbox', { name: 'Title' }).fill('New card');
    await dialog.getByRole('textbox', { name: 'Description' }).fill('Work details');
    await dialog.getByRole('radio', { name: 'High' }).check();
    const work = page
      .locator('.workspace-column')
      .filter({ has: page.getByRole('heading', { name: 'Work' }) });
    const titles = work.getByRole('article').getByRole('heading');
    await expect(titles).toHaveText(['First card']);
    let finishRead = () => {};
    state.holdRead = new Promise<void>((resolve) => {
      finishRead = resolve;
    });
    try {
      await dialog.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(titles).toHaveText(['First card', 'New card']);
    } finally {
      finishRead();
    }
    await expect(work.getByRole('article').last().getByText('High')).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(2);
  });
}

test('preserves an Add card draft on validation and API failures and blocks repeat submission', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-12T18:00:00Z'));
  await mockColumnsApi(page, ['Work']);
  const state = await mockCardActions(page);
  await openBoard(page);
  await page.getByRole('button', { name: 'Add another card to Work' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add card' });
  const title = dialog.getByRole('textbox', { name: 'Title' });
  const description = dialog.getByRole('textbox', { name: 'Description' });
  const date = dialog.getByRole('button', { name: /^Deadline/ });
  const add = dialog.getByRole('button', { name: 'Add', exact: true });
  await add.click();
  await expect(dialog.getByText('Enter a description.')).toBeVisible();
  await title.fill('x'.repeat(256));
  await description.fill('Keep my text');
  await add.click();
  await expect(dialog.getByText('Enter a title between 1 and 255 characters.')).toBeVisible();
  await title.fill('Draft');
  await date.click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(date).toHaveText('Sunday, December 13');
  expect(state.creates).toBe(0);
  state.failCreate = true;
  await add.click();
  await expect(dialog.getByText('Could not create this card. Try again.')).toBeVisible();
  await expect(title).toHaveValue('Draft');
  await expect(description).toHaveValue('Keep my text');
  await expect(date).toHaveText('Sunday, December 13');
  state.failCreate = false;
  let finishCreate = () => {};
  state.holdCreate = new Promise<void>((resolve) => {
    finishCreate = resolve;
  });
  await add.click();
  await expect(add).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Enter');
  finishCreate();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Draft' })).toBeVisible();
  expect(state.creates).toBe(2);
});

test('a press that starts and ends on the backdrop closes Add card, a calendar first', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date('2026-12-12T18:00:00Z'));
  await mockColumnsApi(page, ['Work']);
  await mockCardActions(page);
  await openBoard(page);
  const trigger = page.getByRole('button', { name: 'Add another card to Work' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Add card' });
  const title = dialog.getByRole('textbox', { name: 'Title' });
  // Selecting text and releasing the mouse on the backdrop keeps the dialog.
  await title.fill('Selected text');
  const field = (await title.boundingBox())!;
  await page.mouse.move(field.x + 20, field.y + field.height / 2);
  await page.mouse.down();
  await page.mouse.move(10, 10);
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  // With the calendar open, the backdrop only closes the calendar.
  await dialog.getByRole('button', { name: /^Deadline/ }).click();
  const calendar = page.getByRole('dialog', { name: 'Choose a deadline' });
  await expect(calendar).toBeVisible();
  await page.mouse.click(10, 10);
  await expect(calendar).toBeHidden();
  await expect(dialog).toBeVisible();
  await page.mouse.click(10, 10);
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

for (const [theme, width] of [
  ['dark', 375],
  ['light', 768],
  ['violet', 1440],
] as const) {
  test(`edits a card with its current values in ${theme} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.clock.setFixedTime(new Date('2026-12-12T18:00:00Z'));
    await mockColumnsApi(page, ['Work']);
    const state = await mockCardActions(page, structuredClone(actionCards));
    await openBoard(page);
    await page.getByRole('button', { name: 'Theme', exact: true }).click();
    await page.getByRole('menuitemradio', { name: new RegExp(`^${theme}$`, 'i') }).click();
    const card = page
      .getByRole('article')
      .filter({ has: page.getByRole('heading', { name: 'Second card' }) });
    const edit = card.getByRole('button', { name: 'Edit card Second card' });
    await edit.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Edit card' });
    const title = dialog.getByRole('textbox', { name: 'Title' });
    const description = dialog.getByRole('textbox', { name: 'Description' });
    const deadline = dialog.getByRole('button', { name: /^Deadline/ });
    await expect(title).toBeFocused();
    await expect(title).toHaveValue('Second card');
    await expect(description).toHaveValue('Second');
    await expect(dialog.getByRole('radio', { name: 'High' })).toBeChecked();
    await expect(deadline).toHaveText('Today, December 12');
    expect((await dialog.boundingBox())?.width).toBe(width === 375 ? 335 : 350);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const results = await new AxeBuilder({ page }).include('dialog').analyze();
    expect(results.violations).toEqual([]);

    await title.fill('  Renamed card ');
    await dialog.getByRole('radio', { name: 'Medium' }).check();
    await deadline.click();
    await page.keyboard.press('PageDown');
    await page.keyboard.press('Enter');
    await expect(deadline).toHaveText('Tuesday, January 12, 2027');
    await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(edit).toBeHidden();
    const renamed = page
      .getByRole('article')
      .filter({ has: page.getByRole('heading', { name: 'Renamed card' }) });
    await expect(renamed.getByText('Medium')).toBeVisible();
    await expect(renamed.locator('time')).toHaveText('12/01/2027');
    await expect(renamed.getByRole('button', { name: 'Edit card Renamed card' })).toBeFocused();
    // Only the changed fields are sent; the description stays as stored.
    expect(state.updates).toEqual([
      { title: 'Renamed card', priority: 'medium', deadline: '2027-01-12' },
    ]);
    await expect(page.getByRole('article').getByRole('heading')).toHaveText([
      'First card',
      'Renamed card',
      'Third card',
    ]);
    await page.reload();
    await expect(renamed.locator('time')).toHaveText('12/01/2027');
  });
}

test('an Edit card API error keeps the draft and the card on the board', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date('2026-12-12T18:00:00Z'));
  await mockColumnsApi(page, ['Work']);
  const state = await mockCardActions(page, structuredClone(actionCards));
  await openBoard(page);
  await page.getByRole('button', { name: 'Edit card First card' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit card' });
  const title = dialog.getByRole('textbox', { name: 'Title' });
  const description = dialog.getByRole('textbox', { name: 'Description' });
  const save = dialog.getByRole('button', { name: 'Edit', exact: true });

  // Same validation as Add card.
  await title.fill(' ');
  await description.fill('');
  await save.click();
  await expect(dialog.getByText('Enter a title between 1 and 255 characters.')).toBeVisible();
  await expect(dialog.getByText('Enter a description.')).toBeVisible();
  expect(state.updates).toEqual([]);

  await title.fill('Changed title');
  await description.fill('Changed text');
  state.failUpdate = true;
  let finish = () => {};
  state.holdUpdate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await save.click();
  await expect(save).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.mouse.click(10, 10);
  await expect(dialog).toBeVisible();
  finish();
  await expect(dialog.getByRole('alert')).toHaveText('Could not save this card. Try again.');
  await expect(title).toHaveValue('Changed title');
  await expect(description).toHaveValue('Changed text');
  await expect(page.getByRole('article').getByRole('heading').first()).toHaveText('First card');
  await expect(page.getByRole('article').first().locator('p')).toHaveText('First');

  state.failUpdate = false;
  state.holdUpdate = Promise.resolve();
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('article').getByRole('heading').first()).toHaveText('Changed title');
  expect(state.updates).toHaveLength(2);
});

test('Escape closes only the open calendar, wherever focus is in it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date('2026-12-12T18:00:00Z'));
  await mockColumnsApi(page, ['Work']);
  await mockCardActions(page, structuredClone(actionCards));
  await openBoard(page);
  await page.getByRole('button', { name: 'Edit card First card' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit card' });
  const title = dialog.getByRole('textbox', { name: 'Title' });
  const deadline = dialog.getByRole('button', { name: /^Deadline/ });
  const calendar = page.getByRole('dialog', { name: 'Choose a deadline' });
  await title.fill('Unsaved draft');

  // Back on the Deadline button, which is outside the calendar popup.
  await deadline.click();
  await expect(calendar).toBeVisible();
  // Today is the earliest day, so Previous month is disabled and two steps reach the button.
  for (let step = 0; step < 2; step += 1) await page.keyboard.press('Shift+Tab');
  await expect(deadline).toBeFocused();
  await expect(calendar).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(deadline).toBeFocused();

  // After a press on a part of the calendar that takes no focus of its own.
  await deadline.click();
  await calendar.getByRole('columnheader', { name: 'Monday' }).click();
  await expect(calendar).toBeVisible();
  // Focus stays on a day, so the arrow keys keep moving through the grid.
  await page.keyboard.press('ArrowRight');
  await expect(calendar.getByRole('button', { name: 'Sunday, December 13, 2026' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(deadline).toBeFocused();
  await expect(title).toHaveValue('Unsaved draft');

  // With the calendar gone, Escape closes the form as usual.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('an overdue card keeps its deadline unless a new one from today is chosen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date('2026-12-12T18:00:00Z'));
  await mockColumnsApi(page, ['Work']);
  const state = await mockCardActions(page, [
    {
      id: 'late',
      title: 'Late card',
      description: 'Overdue',
      priority: 'low',
      deadline: '2026-12-01',
    },
  ]);
  await openBoard(page);
  await page.getByRole('button', { name: 'Edit card Late card' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit card' });
  const deadline = dialog.getByRole('button', { name: /^Deadline/ });
  await expect(deadline).toHaveText('Tuesday, December 1');
  await deadline.click();
  const calendar = page.getByRole('dialog', { name: 'Choose a deadline' });
  await expect(calendar.getByRole('button', { name: 'Tuesday, December 1, 2026' })).toBeDisabled();
  await expect(calendar.getByRole('button', { name: 'Saturday, December 12, 2026' })).toBeFocused();
  await page.keyboard.press('Escape');
  await dialog.getByRole('textbox', { name: 'Title' }).fill('Still late');
  await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(state.updates).toEqual([{ title: 'Still late' }]);
  await expect(page.getByRole('article').locator('time')).toHaveText('01/12/2026');
});

test('Add card keeps today as its default deadline across UTC midnight', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-12T23:58:00Z') });
  await mockColumnsApi(page, ['Work']);
  const state = await mockCardActions(page);
  await openBoard(page);
  await page.getByRole('button', { name: 'Add another card to Work' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add card' });
  const deadline = dialog.getByRole('button', { name: /^Deadline/ });
  await expect(deadline).toHaveText('Today, December 12');
  await dialog.getByRole('textbox', { name: 'Title' }).fill('After midnight');
  await dialog.getByRole('textbox', { name: 'Description' }).fill('Details');
  await page.clock.fastForward(5 * 60 * 1000);
  await expect(deadline).toHaveText('Today, December 13');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(state.cards.at(-1)?.deadline).toBe('2026-12-13');
});

test('column API errors keep the form and its value', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockColumnsApi(page, ['To Do']);
  await openBoard(page);
  await page.getByRole('button', { name: 'Add another column' }).click();
  const modal = page.getByRole('dialog', { name: 'Add column' });
  const title = modal.getByRole('textbox', { name: 'Title' });

  state.createError = {
    status: 400,
    json: { message: ['title must be shorter'], error: 'Bad Request', statusCode: 400 },
  };
  await title.fill('Review');
  await modal.getByRole('button', { name: 'Add' }).click();
  await expect(modal.getByRole('alert')).toHaveText('title must be shorter');
  await expect(title).toHaveValue('Review');

  state.createError = null;
  state.abortCreate = true;
  await modal.getByRole('button', { name: 'Add' }).click();
  await expect(modal.getByRole('alert')).toHaveText('Could not add the column. Please try again.');
  await expect(title).toHaveValue('Review');
  expect(await columnTitles(page)).toEqual(['To Do']);

  state.abortCreate = false;
  await modal.getByRole('button', { name: 'Add' }).click();
  await expect(modal).toBeHidden();
  await expect.poll(() => columnTitles(page)).toEqual(['To Do', 'Review']);
});

test('Edit renames a column in place and the new title survives a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockColumnsApi(page, ['To Do', 'In progress', 'Done']);
  await openBoard(page);

  const edit = page.getByRole('button', { name: 'Edit column In progress' });
  await edit.click();
  const modal = page.getByRole('dialog', { name: 'Edit column' });
  await expect(modal).toBeVisible();
  expect((await modal.boundingBox())?.width).toBe(350);
  const title = modal.getByRole('textbox', { name: 'Title' });
  await expect(title).toBeFocused();
  await expect(title).toHaveValue('In progress');
  await expect(modal.getByRole('button', { name: 'Edit' })).toBeVisible();

  await title.fill('   ');
  await modal.getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByText('Title is required')).toBeVisible();

  await title.fill('  Doing ');
  await modal.getByRole('button', { name: 'Edit' }).click();
  await expect(modal).toBeHidden();
  await expect(page.getByRole('button', { name: 'Edit column Doing' })).toBeFocused();
  await expect.poll(() => columnTitles(page)).toEqual(['To Do', 'Doing', 'Done']);

  await page.reload();
  await expect.poll(() => columnTitles(page)).toEqual(['To Do', 'Doing', 'Done']);

  // Opening another column starts from that column's own title, not the last input.
  await page.getByRole('button', { name: 'Edit column Done' }).click();
  await expect(modal.getByRole('textbox', { name: 'Title' })).toHaveValue('Done');
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  expect(await columnTitles(page)).toEqual(['To Do', 'Doing', 'Done']);
});

test('rename API errors keep the input and the old title on the board', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockColumnsApi(page, ['To Do', 'Done']);
  await openBoard(page);
  await page.getByRole('button', { name: 'Edit column To Do' }).click();
  const modal = page.getByRole('dialog', { name: 'Edit column' });
  const title = modal.getByRole('textbox', { name: 'Title' });

  state.updateError = {
    status: 404,
    json: { message: 'Column not found', error: 'Not Found', statusCode: 404 },
  };
  await title.fill('Backlog');
  await modal.getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByRole('alert')).toHaveText('Column not found');
  await expect(title).toHaveValue('Backlog');

  state.updateError = null;
  state.abortUpdate = true;
  await modal.getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByRole('alert')).toHaveText(
    'Could not rename the column. Please try again.',
  );
  await expect(title).toHaveValue('Backlog');
  expect(await columnTitles(page)).toEqual(['To Do', 'Done']);

  state.abortUpdate = false;
  await modal.getByRole('button', { name: 'Edit' }).click();
  await expect(modal).toBeHidden();
  await expect.poll(() => columnTitles(page)).toEqual(['Backlog', 'Done']);
});

const secondBoardId = '1b2c3d4e-0000-4000-8000-000000000002';
const secondBoard = { ...board, id: secondBoardId, title: 'Second board' };

/**
 * Test-only API with two boards, one column each. `hold('GET <boardId>')` (or POST/PATCH)
 * keeps the next matching response from reaching the browser until the returned release runs;
 * the server-side change itself happens right away, as with a slow network.
 */
async function mockTwoBoardsApi(page: Page) {
  await page.route('**/api/boards/*/columns/*/cards', (route) =>
    route.fulfill({ status: 200, json: [] }),
  );
  const columns: Column[] = [
    { id: columnId(1), boardId, title: 'A column', position: 0, createdAt: now, updatedAt: now },
    {
      id: columnId(2),
      boardId: secondBoardId,
      title: 'B column',
      position: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];
  const holds = new Map<string, Promise<void>>();
  const delivery = async (key: string) => {
    const gate = holds.get(key);
    holds.delete(key);
    await gate;
  };
  const boardOf = (url: string) => new URL(url).pathname.split('/')[3];
  const listOf = (id: string) =>
    columns.filter((column) => column.boardId === id).sort((a, b) => a.position - b.position);

  await page.route('**/api/users/me', (route) => route.fulfill({ status: 200, json: user }));
  await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401, json: {} }));
  await page.route('**/api/boards', (route) =>
    route.fulfill({ status: 200, json: [board, secondBoard] }),
  );
  await page.route('**/api/boards/*', (route) =>
    route.fulfill({
      status: 200,
      json: boardOf(route.request().url()) === secondBoardId ? secondBoard : board,
    }),
  );
  await page.route('**/api/boards/*/columns', async (route: Route) => {
    const request = route.request();
    const id = boardOf(request.url());
    if (request.method() === 'POST') {
      const column = {
        id: columnId(columns.length + 1),
        boardId: id,
        title: (request.postDataJSON() as { title: string }).title.trim(),
        position: listOf(id).length,
        createdAt: now,
        updatedAt: now,
      };
      columns.push(column);
      await delivery(`POST ${id}`);
      return route.fulfill({ status: 201, json: column });
    }
    const json = listOf(id);
    await delivery(`GET ${id}`);
    return route.fulfill({ status: 200, json });
  });
  await page.route('**/api/boards/*/columns/*', async (route: Route) => {
    const request = route.request();
    if (request.method() !== 'PATCH') return route.fallback();
    const id = new URL(request.url()).pathname.split('/').pop();
    const column = columns.find((item) => item.id === id)!;
    column.title = (request.postDataJSON() as { title: string }).title.trim();
    await delivery(`PATCH ${column.boardId}`);
    return route.fulfill({ status: 200, json: column });
  });

  return {
    hold(key: string) {
      let release!: () => void;
      holds.set(key, new Promise<void>((resolve) => (release = resolve)));
      return () => release();
    },
  };
}

async function selectBoard(page: Page, title: string, columns: string[]) {
  await page
    .getByRole('complementary', { name: 'Workspace navigation' })
    .getByRole('button', { name: title, exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect.poll(() => columnTitles(page)).toEqual(columns);
}

test('Edit and Add close once the server saves, without waiting for the list refetch', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const api = await mockTwoBoardsApi(page);
  await openBoard(page);
  await expect.poll(() => columnTitles(page)).toEqual(['A column']);

  let releaseList = api.hold(`GET ${boardId}`);
  const refetched = page.waitForRequest(
    (request) => request.method() === 'GET' && request.url().endsWith(`${boardId}/columns`),
  );
  await page.getByRole('button', { name: 'Edit column A column' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit column' });
  await edit.getByRole('textbox', { name: 'Title' }).fill('Renamed');
  await edit.getByRole('button', { name: 'Edit' }).click();
  await refetched;
  // The refetch is still held: the saved title is already on the board and the modal is gone.
  await expect(edit).toBeHidden();
  await expect(page.getByRole('button', { name: 'Edit column Renamed' })).toBeFocused();
  expect(await columnTitles(page)).toEqual(['Renamed']);
  releaseList();

  releaseList = api.hold(`GET ${boardId}`);
  const refetchedAfterAdd = page.waitForRequest(
    (request) => request.method() === 'GET' && request.url().endsWith(`${boardId}/columns`),
  );
  await page.getByRole('button', { name: 'Add another column' }).click();
  const add = page.getByRole('dialog', { name: 'Add column' });
  await add.getByRole('textbox', { name: 'Title' }).fill('Added');
  await add.getByRole('button', { name: 'Add' }).click();
  await refetchedAfterAdd;
  await expect(add).toBeHidden();
  expect(await columnTitles(page)).toEqual(['Renamed', 'Added']);
  releaseList();
  await expect.poll(() => columnTitles(page)).toEqual(['Renamed', 'Added']);
});

test('a column created before switching boards lands only on its own board', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const api = await mockTwoBoardsApi(page);
  await openBoard(page);
  // Both column lists are cached before the race starts.
  await selectBoard(page, 'Second board', ['B column']);
  await selectBoard(page, 'Project office', ['A column']);

  const releaseCreate = api.hold(`POST ${boardId}`);
  await page.getByRole('button', { name: 'Add another column' }).click();
  const modal = page.getByRole('dialog', { name: 'Add column' });
  await modal.getByRole('textbox', { name: 'Title' }).fill('Created on A');
  const created = page.waitForResponse((response) => response.request().method() === 'POST');
  await modal.getByRole('button', { name: 'Add' }).click();
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await selectBoard(page, 'Second board', ['B column']);

  // Both lists are fresh in the cache (staleTime 5 min), so selecting B made no request of
  // its own; any GET of B from here on comes from the response for A.
  let secondBoardRefetched = false;
  page.on('request', (request) => {
    if (request.method() === 'GET' && request.url().endsWith(`${secondBoardId}/columns`)) {
      secondBoardRefetched = true;
    }
  });
  const releaseSecondList = api.hold(`GET ${secondBoardId}`);
  releaseCreate();
  await (await created).finished();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  expect(await columnTitles(page)).toEqual(['B column']);
  expect(secondBoardRefetched).toBe(false);
  releaseSecondList();

  // Back on A the cached list already has the new column, before its own refetch returns.
  const releaseFirstList = api.hold(`GET ${boardId}`);
  await selectBoard(page, 'Project office', ['A column', 'Created on A']);
  releaseFirstList();
  await page.reload();
  await expect.poll(() => columnTitles(page)).toEqual(['A column', 'Created on A']);
});

test('a card saved after leaving its board is up to date on return', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockTwoBoardsApi(page);
  const cardOf = (id: string, title: string): Card => ({
    id,
    title,
    description: 'Details',
    priority: 'low',
    deadline: '2099-01-01',
  });
  const cardA = cardOf('card-a', 'Old title');
  const cardB = cardOf('card-b', 'B card');
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/boards/*/columns/*/cards', (route) => {
    const onSecondBoard = route.request().url().includes(secondBoardId);
    return route.fulfill({ json: [onSecondBoard ? cardB : cardA] });
  });
  await page.route('**/api/boards/*/columns/*/cards/*', async (route) => {
    Object.assign(cardA, route.request().postDataJSON() as Partial<Card>);
    await held;
    return route.fulfill({ json: cardA });
  });
  await openBoard(page);
  await selectBoard(page, 'Second board', ['B column']);
  await selectBoard(page, 'Project office', ['A column']);

  await page.getByRole('button', { name: 'Edit card Old title' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit card' });
  await dialog.getByRole('textbox', { name: 'Title' }).fill('New title');
  const patched = page.waitForResponse((response) => response.request().method() === 'PATCH');
  await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Edit', exact: true })).toBeDisabled();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Second board' })).toBeVisible();
  await expect(dialog).toBeHidden();

  // The pending save belongs to the other board's card, so it does not lock this one's form.
  await page.getByRole('button', { name: 'Edit card B card' }).click();
  await expect(dialog.getByRole('button', { name: 'Close dialog' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  release();
  await (await patched).finished();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await page.goForward();
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'New title' })).toBeVisible();
  await expect(dialog).toBeHidden();
});

test('Back and Forward do not reopen a column modal left open on the board', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockTwoBoardsApi(page);
  await openBoard(page);
  await selectBoard(page, 'Second board', ['B column']);
  await selectBoard(page, 'Project office', ['A column']);
  const edit = page.getByRole('dialog', { name: 'Edit column' });
  const add = page.getByRole('dialog', { name: 'Add column' });
  const heading = (name: string) => page.getByRole('heading', { level: 1, name });

  await page.getByRole('button', { name: 'Edit column A column' }).click();
  await expect(edit).toBeVisible();
  await page.goBack();
  await expect(heading('Second board')).toBeVisible();
  await expect(edit).toBeHidden();
  await page.goForward();
  await expect(heading('Project office')).toBeVisible();
  // A modal dialog would make the board inert, so this click also proves Edit stayed closed.
  await page.getByRole('button', { name: 'Add another column' }).click({ timeout: 5_000 });
  await expect(add).toBeVisible();
  await expect(edit).toBeHidden();

  await page.goBack();
  await expect(heading('Second board')).toBeVisible();
  await expect(add).toBeHidden();
  await page.goForward();
  await expect(heading('Project office')).toBeVisible();
  await page.getByRole('button', { name: 'Edit column A column' }).click({ timeout: 5_000 });
  await expect(edit).toBeVisible();
  await expect(add).toBeHidden();
});

test('Delete removes a column without confirmation and it stays gone after a reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockColumnsApi(page, ['To Do', 'In progress', 'Done']);
  await openBoard(page);
  let release!: () => void;
  state.holdDelete = new Promise((resolve) => (release = resolve));

  const remove = page.getByRole('button', { name: 'Delete column In progress' });
  await remove.focus();
  await page.keyboard.press('Enter');
  // No confirmation dialog; the column stays until the server confirms.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(remove).toHaveAttribute('aria-busy', 'true');
  await expect(remove).toBeDisabled();
  expect(await columnTitles(page)).toEqual(['To Do', 'In progress', 'Done']);

  release();
  await expect.poll(() => columnTitles(page)).toEqual(['To Do', 'Done']);
  expect(state.deleted).toEqual([columnId(2)]);
  // Focus moves to Delete of the column that took the deleted one's place.
  await expect(page.getByRole('button', { name: 'Delete column Done' })).toBeFocused();

  await page.reload();
  await expect.poll(() => columnTitles(page)).toEqual(['To Do', 'Done']);

  state.holdDelete = null;
  await page.getByRole('button', { name: 'Delete column Done' }).click();
  await expect.poll(() => columnTitles(page)).toEqual(['To Do']);
  await page.getByRole('button', { name: 'Delete column To Do' }).click();
  await expect(page.locator('.workspace-column')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add another column' })).toBeVisible();
});

test('delete API errors keep the column and show the error inside it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockColumnsApi(page, ['To Do', 'Done']);
  await openBoard(page);
  const done = page.locator('.workspace-column').filter({ hasText: 'Done' });

  state.deleteError = {
    status: 500,
    json: { message: 'Internal server error', statusCode: 500 },
  };
  await page.getByRole('button', { name: 'Delete column Done' }).click();
  await expect(done.getByRole('alert')).toHaveText('Internal server error');
  expect(await columnTitles(page)).toEqual(['To Do', 'Done']);
  await expect(page.locator('.workspace-column').first().getByRole('alert')).toHaveCount(0);

  state.deleteError = null;
  state.abortDelete = true;
  await page.getByRole('button', { name: 'Delete column Done' }).click();
  await expect(done.getByRole('alert')).toHaveText(
    'Could not delete the column. Please try again.',
  );
  expect(await columnTitles(page)).toEqual(['To Do', 'Done']);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  state.abortDelete = false;
  await page.getByRole('button', { name: 'Delete column Done' }).click();
  await expect.poll(() => columnTitles(page)).toEqual(['To Do']);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('after a failed delete focus is back on Delete and Enter retries it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockColumnsApi(page, ['To Do']);
  await openBoard(page);
  const remove = page.getByRole('button', { name: 'Delete column To Do' });

  state.abortDelete = true;
  await remove.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText(
    'Could not delete the column. Please try again.',
  );
  await expect(remove).toBeEnabled();
  await expect(remove).toBeFocused();

  state.abortDelete = false;
  await page.keyboard.press('Enter');
  await expect(page.locator('.workspace-column')).toHaveCount(0);
  expect(state.deleteRequests).toBe(2);
  await expect(page.getByRole('button', { name: 'Add another column' })).toBeFocused();
});

test('focus stays on an available action while the neighbouring delete is busy', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockColumnsApi(page, ['To Do', 'Done']);
  await openBoard(page);
  let releaseFirst!: () => void;
  let releaseSecond!: () => void;
  state.holdDeleteOf[columnId(1)] = new Promise((resolve) => (releaseFirst = resolve));
  state.holdDeleteOf[columnId(2)] = new Promise((resolve) => (releaseSecond = resolve));
  const removeDone = page.getByRole('button', { name: 'Delete column Done' });

  await page.getByRole('button', { name: 'Delete column To Do' }).focus();
  await page.keyboard.press('Enter');
  await removeDone.focus();
  await page.keyboard.press('Enter');
  await expect(removeDone).toBeDisabled();

  releaseFirst();
  await expect.poll(() => columnTitles(page)).toEqual(['Done']);
  // Delete of Done is still busy, so focus waits on Add another column instead of the page.
  await expect(page.getByRole('button', { name: 'Add another column' })).toBeFocused();

  state.abortDeleteOf.add(columnId(2));
  releaseSecond();
  await expect(page.getByRole('alert')).toHaveText(
    'Could not delete the column. Please try again.',
  );
  await expect(removeDone).toBeFocused();
  state.abortDeleteOf.clear();
  await page.keyboard.press('Enter');
  await expect(page.locator('.workspace-column')).toHaveCount(0);
});

test('a column already deleted elsewhere leaves the board after its 404', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockColumnsApi(page, ['To Do', 'Done']);
  await openBoard(page);
  state.removeElsewhere(columnId(2));

  await page.getByRole('button', { name: 'Delete column Done' }).click();
  await expect.poll(() => columnTitles(page)).toEqual(['To Do']);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(state.deleteRequests).toBe(1);
  await page.reload();
  await expect.poll(() => columnTitles(page)).toEqual(['To Do']);
});

test('a failed column load recovers with Try again', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockColumnsApi(page, ['To Do']);
  state.failList = true;
  await page.goto('/home?boardId=' + boardId);
  const board = page.getByRole('region', { name: 'Board canvas' });
  await expect(board.getByRole('alert')).toHaveText('Could not load the columns of this board.', {
    timeout: 15_000,
  });
  await expect(page.getByRole('button', { name: 'Add another column' })).toHaveCount(0);
  state.failList = false;
  await board.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => columnTitles(page)).toEqual(['To Do']);
});

test('the Add column modal works from the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockColumnsApi(page);
  await openBoard(page);
  const add = page.getByRole('button', { name: 'Add another column' });
  await add.focus();
  await page.keyboard.press('Enter');
  const modal = page.getByRole('dialog', { name: 'Add column' });
  await expect(modal.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(add).toBeFocused();
  // The focus ring (2px + 2px offset) must not be clipped by the scrolling canvas.
  const ring = (await add.boundingBox())!;
  const canvas = (await page.locator('.workspace-canvas').boundingBox())!;
  expect(ring.y - 4).toBeGreaterThanOrEqual(canvas.y);
  expect(ring.x - 4).toBeGreaterThanOrEqual(canvas.x);

  await page.keyboard.press('Enter');
  await page.keyboard.type('Backlog');
  await page.keyboard.press('Enter');
  await expect(modal).toBeHidden();
  await expect.poll(() => columnTitles(page)).toEqual(['Backlog']);
});

const longTitles = [
  'To Do',
  'In progress',
  'A column with a very long name that does not fit into its header at all',
  'Supercalifragilisticexpialidocious-column-title-without-any-spaces-at-all',
  'Review',
  'Done',
];

for (const width of [375, 768, 1440]) {
  test(`many columns scroll inside the canvas only at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await mockColumnsApi(page, longTitles);
    await openBoard(page);
    await expect(page.locator('.workspace-column')).toHaveCount(longTitles.length);

    const long = page.getByRole('heading', { level: 2, name: longTitles[2] });
    await expect(long).toHaveAttribute('title', longTitles[2]);
    expect(await long.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);

    const fixed = async () => ({
      header: await page.locator('.app-shell__header').boundingBox(),
      heading: await page.locator('.workspace-board__heading').boundingBox(),
      sidebar: width >= 1440 ? await page.locator('.app-shell__sidebar').boundingBox() : null,
    });
    const before = await fixed();
    const canvas = page.locator('.workspace-canvas');
    await canvas.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    await expect.poll(() => canvas.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    expect(await fixed()).toEqual(before);
    expect(
      await page.evaluate(() => ({
        width: document.documentElement.scrollWidth - innerWidth,
        height: document.documentElement.scrollHeight - innerHeight,
      })),
    ).toEqual({ width: 0, height: 0 });
    // At the far right the last control is Add another column, fully inside the canvas.
    const canvasBox = (await canvas.boundingBox())!;
    const addBox = (await page.getByRole('button', { name: 'Add another column' }).boundingBox())!;
    expect(addBox.x + addBox.width).toBeLessThanOrEqual(canvasBox.x + canvasBox.width);
    expect(addBox.x + addBox.width).toBeGreaterThan(canvasBox.x + canvasBox.width - 40);
  });
}

test('each column scrolls its cards while its header and Add another card stay', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await mockColumnsApi(page, ['To Do', 'Done']);
  await page.route(`**/api/boards/${boardId}/columns/${columnId(1)}/cards`, (route) =>
    route.fulfill({
      json: Array.from({ length: 12 }, (_, index) => ({
        id: String(index),
        title: `Card ${index + 1}`,
        description: 'Card description',
        priority: 'none',
        deadline: '2026-12-12',
      })),
    }),
  );
  await openBoard(page);
  const column = page.locator('.workspace-column').first();
  await expect(column.getByRole('article')).toHaveCount(12);
  const header = column.locator('.workspace-column__header');
  const addCard = column.getByRole('button', { name: 'Add another card to To Do' });
  const before = [await header.boundingBox(), await addCard.boundingBox()];
  expect(before[1]!.y + before[1]!.height).toBeLessThanOrEqual(700);

  const cards = column.locator('.workspace-column__cards');
  await cards.evaluate((element) => {
    element.scrollTop = 600;
  });
  await expect.poll(() => cards.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect([await header.boundingBox(), await addCard.boundingBox()]).toEqual(before);
  expect(await page.locator('.workspace-canvas').evaluate((element) => element.scrollTop)).toBe(0);
});

const addColumnColors = {
  dark: { surface: 'rgb(18, 18, 18)', tile: 'rgb(255, 255, 255)' },
  light: { surface: 'rgb(255, 255, 255)', tile: 'rgb(22, 22, 22)' },
  violet: { surface: 'rgb(255, 255, 255)', tile: 'rgb(82, 85, 188)' },
};

for (const theme of ['dark', 'light', 'violet'] as const) {
  test(`columns, Add column and Edit column modals accessibility in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockColumnsApi(page, ['To Do', 'In progress', 'Done']);
    await openBoard(page);
    await page.locator('html').evaluate((element, value) => {
      element.dataset.theme = value;
    }, theme);
    await expect(page.locator('.workspace-column')).toHaveCount(3);
    const add = page.getByRole('button', { name: 'Add another column' });
    await expect(add).toHaveCSS('background-color', addColumnColors[theme].surface);
    await expect(add.locator('svg path').first()).toHaveCSS('fill', addColumnColors[theme].tile);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole('button', { name: 'Add another column' }).click();
    await expect(page.getByRole('dialog', { name: 'Add column' })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Edit column Done' }).click();
    await expect(page.getByRole('dialog', { name: 'Edit column' })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

test('the no-board prompt opens New board', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockColumnsApi(page);
  await page.goto('/home');
  await expect(page.getByRole('heading', { level: 1, name: 'Your workspace' })).toBeAttached();
  await page.getByRole('button', { name: 'to create a board' }).click();
  await expect(page.getByRole('dialog', { name: 'New board' })).toBeVisible();
});
