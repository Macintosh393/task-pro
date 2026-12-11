import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const user = {
  id: 'test-user',
  username: 'Board owner',
  email: 'owner@example.test',
  avatarUrl: null,
  theme: 'dark',
};

type Board = {
  id: string;
  title: string;
  icon: string;
  background: string;
  createdAt: string;
  updatedAt: string;
};

const officeId = '0b1e7f6a-1d2c-4e5f-8a9b-0c1d2e3f4a5b';
const plainId = 'aaaa7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f';
const unknownId = '9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f';
const slowId = '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f';

function makeBoard(id: string, title: string, icon = 'project', background = 'none'): Board {
  const now = new Date().toISOString();
  return { id, title, icon, background, createdAt: now, updatedAt: now };
}

/**
 * Test-only in-memory boards API that follows the feat/boards-backend contract. Mocked on a
 * context, every tab of it shares the same boards.
 */
async function mockBoardsApi(page: Page | BrowserContext, initial: Board[] = []) {
  const boards = [...initial];
  const state = {
    failList: false,
    created: 0,
    failUpdate: false,
    updates: [] as unknown[],
    failDelete: false,
    deleteGate: null as Promise<void> | null,
    /** Per board: holds the 204 back after the board was already deleted on the server. */
    deleteResponseGates: {} as Record<string, Promise<void>>,
    deleted: [] as string[],
    /** Deletes a board on the server only, as another client would. */
    deleteElsewhere: (id: string) => {
      const index = boards.findIndex((item) => item.id === id);
      if (index === -1) throw new Error(`No board ${id} to delete`);
      boards.splice(index, 1);
    },
  };
  await page.route('**/api/users/me', (route) => route.fulfill({ status: 200, json: user }));
  await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401, json: {} }));
  await page.route('**/api/boards', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Partial<Board>;
      state.created += 1;
      const board = makeBoard(
        '1a2b3c4d-0000-4000-8000-' + String(state.created).padStart(12, '0'),
        String(body.title).trim(),
        body.icon,
        body.background,
      );
      boards.push(board);
      return route.fulfill({ status: 201, json: board });
    }
    if (state.failList) {
      return route.fulfill({ status: 500, json: { message: 'Internal server error' } });
    }
    return route.fulfill({ status: 200, json: boards });
  });
  // Columns are covered by columns.spec.ts; here every board is empty.
  await page.route('**/api/boards/*/columns', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/api/boards/*', async (route: Route) => {
    const request = route.request();
    // Like PostgreSQL, the id matches in any letter case.
    const id = new URL(request.url()).pathname.split('/').at(-1)?.toLowerCase();
    const board = boards.find((item) => item.id === id);
    if (board && request.method() === 'DELETE') {
      await state.deleteGate;
      if (state.failDelete) {
        return route.fulfill({ status: 500, json: { message: 'Internal server error' } });
      }
      boards.splice(boards.indexOf(board), 1);
      state.deleted.push(board.id);
      await state.deleteResponseGates[board.id];
      return route.fulfill({ status: 204 });
    }
    if (board && request.method() === 'PATCH') {
      if (state.failUpdate) {
        return route.fulfill({ status: 500, json: { message: 'Internal server error' } });
      }
      const body = request.postDataJSON() as Partial<Board>;
      state.updates.push(body);
      Object.assign(board, body, {
        title: body.title === undefined ? board.title : String(body.title).trim(),
        updatedAt: new Date().toISOString(),
      });
      return route.fulfill({ status: 200, json: board });
    }
    return board
      ? route.fulfill({ status: 200, json: board })
      : route.fulfill({
          status: 404,
          json: { message: 'Board not found', error: 'Not Found', statusCode: 404 },
        });
  });
  return state;
}

async function navigation(page: Page) {
  const width = page.viewportSize()?.width ?? 375;
  if (width < 1440) {
    await page.getByRole('button', { name: 'Open navigation' }).click();
    return page.getByRole('dialog', { name: 'Workspace navigation' });
  }
  return page.getByRole('complementary', { name: 'Workspace navigation' });
}

const viewports = [
  { width: 375, modalWidth: 335, asset: 'mobile' },
  { width: 768, modalWidth: 350, asset: 'tablet' },
  { width: 1440, modalWidth: 350, asset: 'desktop' },
];

for (const { width, modalWidth, asset } of viewports) {
  test(`create → open → reload at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockBoardsApi(page);
    await page.goto('/home');
    await expect(page.getByText('Your boards will appear here.')).toBeAttached();

    const nav = await navigation(page);
    await nav.getByRole('button', { name: 'Create a new board' }).click();
    const modal = page.getByRole('dialog', { name: 'New board' });
    await expect(modal).toBeVisible();
    // On mobile/tablet the drawer gives way to the modal.
    await expect(page.getByRole('dialog', { name: 'Workspace navigation' })).toBeHidden();
    expect((await modal.boundingBox())?.width).toBe(modalWidth);
    await expect(modal.getByRole('textbox', { name: 'Title' })).toBeFocused();
    await expect(modal.getByRole('radio', { name: 'Project' })).toBeChecked();
    await expect(modal.getByRole('radio', { name: 'No background' })).toBeChecked();

    await modal.getByRole('button', { name: 'Create' }).click();
    await expect(modal.getByText('Title is required')).toBeVisible();

    await modal.getByRole('textbox', { name: 'Title' }).fill('  Product launch ');
    await modal.getByRole('radio', { name: 'Star' }).check();
    await modal.getByRole('radio', { name: 'Background 5' }).check();
    await modal.getByRole('button', { name: 'Create' }).click();

    await expect(modal).toBeHidden();
    await expect(page).toHaveURL(/\/home\?boardId=1a2b3c4d-0000-4000-8000-000000000001$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Product launch' })).toBeVisible();
    const board = page.locator('section.workspace-board');
    await expect(board).toHaveAttribute('data-board-background', 'bg-05');
    await expect(board).toHaveCSS('background-image', new RegExp(`bg-05-${asset}`));

    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Product launch' })).toBeVisible();
    await expect(board).toHaveCSS('background-image', new RegExp(`bg-05-${asset}`));
    const reloadedNav = await navigation(page);
    await expect(
      reloadedNav.getByRole('button', { name: 'Product launch', exact: true }),
    ).toHaveAttribute('aria-current', 'true');
  });
}

test('selecting a board changes route, highlight, title and background together', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBoardsApi(page, [
    makeBoard(officeId, 'Project office', 'project', 'bg-02'),
    makeBoard(plainId, 'Plain board'),
  ]);
  await page.goto('/home');
  const nav = await navigation(page);
  await nav.getByRole('button', { name: 'Project office', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`boardId=${officeId}`));
  await expect(nav.getByRole('button', { name: 'Project office', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
  await expect(page.locator('section.workspace-board')).toHaveCSS(
    'background-image',
    /bg-02-desktop/,
  );

  await nav.getByRole('button', { name: 'Plain board', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`boardId=${plainId}`));
  await expect(
    nav.getByRole('button', { name: 'Project office', exact: true }),
  ).not.toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('heading', { level: 1, name: 'Plain board' })).toBeVisible();
  await expect(page.locator('section.workspace-board')).toHaveCSS('background-image', 'none');
});

test('a late board response does not replace the current selection', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBoardsApi(page, [makeBoard(officeId, 'Project office')]);
  // Registered later, so it takes precedence for the slow board only.
  await page.route('**/api/boards/' + slowId, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ status: 200, json: makeBoard(slowId, 'Slow board') });
  });
  await page.goto('/home?boardId=' + slowId);
  await expect(
    page.getByRole('region', { name: 'Board workspace' }).getByRole('status'),
  ).toBeAttached();
  const nav = await navigation(page);
  await nav.getByRole('button', { name: 'Project office', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
  await page.waitForTimeout(1800);
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`boardId=${officeId}`));
});

for (const boardId of [unknownId, 'not-a-board']) {
  test(`unknown or inaccessible boardId "${boardId}" shows not found`, async ({ page }) => {
    await mockBoardsApi(page, [makeBoard(officeId, 'Project office')]);
    await page.goto('/home?boardId=' + boardId);
    await expect(page.getByRole('heading', { level: 1, name: 'Board not found' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to workspace' }).click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your workspace' })).toBeVisible();
  });
}

test('board list error recovers with Try again', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockBoardsApi(page, [makeBoard(officeId, 'Project office')]);
  state.failList = true;
  await page.goto('/home');
  const nav = await navigation(page);
  await expect(nav.getByRole('alert')).toHaveText('Could not load your boards.', {
    timeout: 15_000,
  });
  state.failList = false;
  await nav.getByRole('button', { name: 'Try again' }).click();
  await expect(nav.getByRole('button', { name: 'Project office', exact: true })).toBeVisible();
});

test('logout clears cached boards before the next user signs in', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBoardsApi(page, [makeBoard(officeId, 'Project office')]);
  await page.route('**/api/auth/logout', (route) => route.fulfill({ status: 204 }));
  await page.goto('/home');
  const nav = await navigation(page);
  await expect(nav.getByRole('button', { name: 'Project office', exact: true })).toBeVisible();
  await page.route('**/api/users/me', (route) => route.fulfill({ status: 401, json: {} }));
  await nav.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page).toHaveURL(/127\.0\.0\.1:5175\/$/);

  const other = { ...user, id: 'other-user', username: 'Other user' };
  let releaseList = () => {};
  const listGate = new Promise<void>((resolve) => {
    releaseList = resolve;
  });
  await page.route('**/api/boards', async (route) => {
    await listGate;
    await route.fulfill({ status: 200, json: [] });
  });
  await page.route('**/api/auth/login', (route) => route.fulfill({ status: 200, json: other }));
  await page
    .getByRole('link', { name: /log in/i })
    .first()
    .click();
  await page.getByRole('textbox', { name: 'Email' }).fill('other@example.test');
  await page.getByLabel('Password', { exact: true }).fill('secret123');
  await page.getByRole('button', { name: 'Log In Now' }).click();
  await expect(page.getByText('Other user', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Project office', exact: true })).toHaveCount(0);
  releaseList();
  await expect(page.getByText('Your boards will appear here.')).toBeVisible();
});

for (const { width, asset } of viewports) {
  test(`edit → reload keeps title, icon and background at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await mockBoardsApi(page, [
      makeBoard(officeId, 'Project office', 'star', 'bg-02'),
      makeBoard(plainId, 'Plain board'),
    ]);
    await page.goto('/home?boardId=' + officeId);
    await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();

    const nav = await navigation(page);
    await nav.getByRole('button', { name: 'Edit Project office' }).click();
    const modal = page.getByRole('dialog', { name: 'Edit board' });
    await expect(modal).toBeVisible();
    // On mobile/tablet the drawer gives way to the modal; Edit does not select the board.
    await expect(page.getByRole('dialog', { name: 'Workspace navigation' })).toBeHidden();
    const title = modal.getByRole('textbox', { name: 'Title' });
    await expect(title).toBeFocused();
    await expect(title).toHaveValue('Project office');
    await expect(modal.getByRole('radio', { name: 'Star' })).toBeChecked();
    await expect(modal.getByRole('radio', { name: 'Background 2' })).toBeChecked();

    await title.fill('   ');
    await modal.getByRole('button', { name: 'Edit' }).click();
    await expect(modal.getByText('Title is required')).toBeVisible();
    expect(state.updates).toEqual([]);

    await title.fill('  Launch plan ');
    await modal.getByRole('radio', { name: 'Hexagon' }).check();
    await modal.getByRole('radio', { name: 'Background 9' }).check();
    await modal.getByRole('button', { name: 'Edit' }).click();

    await expect(modal).toBeHidden();
    expect(state.updates).toEqual([{ title: 'Launch plan', icon: 'hexagon', background: 'bg-09' }]);
    await expect(page).toHaveURL(new RegExp(`boardId=${officeId}`));
    await expect(page.getByRole('heading', { level: 1, name: 'Launch plan' })).toBeVisible();
    const board = page.locator('section.workspace-board');
    await expect(board).toHaveCSS('background-image', new RegExp(`bg-09-${asset}`));

    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Launch plan' })).toBeVisible();
    await expect(board).toHaveCSS('background-image', new RegExp(`bg-09-${asset}`));
    const reloadedNav = await navigation(page);
    await expect(reloadedNav.locator('li > button[title]')).toHaveText([
      'Launch plan',
      'Plain board',
    ]);
    await expect(
      reloadedNav.getByRole('button', { name: 'Launch plan', exact: true }),
    ).toHaveAttribute('aria-current', 'true');
  });
}

test('editing another board keeps the open board and updates only the sidebar row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBoardsApi(page, [
    makeBoard(officeId, 'Project office', 'star', 'bg-02'),
    makeBoard(plainId, 'Plain board'),
  ]);
  await page.goto('/home?boardId=' + officeId);
  const nav = await navigation(page);
  await nav.getByRole('button', { name: 'Plain board', exact: true }).hover();
  await nav.getByRole('button', { name: 'Edit Plain board' }).click();
  const modal = page.getByRole('dialog', { name: 'Edit board' });
  await expect(modal.getByRole('textbox', { name: 'Title' })).toHaveValue('Plain board');
  await modal.getByRole('textbox', { name: 'Title' }).fill('Renamed board');
  await modal.getByRole('button', { name: 'Edit' }).click();
  await expect(modal).toBeHidden();
  await expect(nav.getByRole('button', { name: 'Renamed board', exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`boardId=${officeId}`));
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
  // Focus returns to the Edit button the modal was opened from.
  await expect(nav.getByRole('button', { name: 'Edit Renamed board' })).toBeFocused();
});

test('a failed edit keeps the modal open with the entered values', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockBoardsApi(page, [makeBoard(officeId, 'Project office', 'star', 'bg-02')]);
  state.failUpdate = true;
  await page.goto('/home?boardId=' + officeId);
  const nav = await navigation(page);
  await nav.getByRole('button', { name: 'Edit Project office' }).click();
  const modal = page.getByRole('dialog', { name: 'Edit board' });
  await modal.getByRole('textbox', { name: 'Title' }).fill('Launch plan');
  await modal.getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByRole('alert')).toHaveText('Internal server error');
  await expect(modal.getByRole('textbox', { name: 'Title' })).toHaveValue('Launch plan');
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();

  state.failUpdate = false;
  await modal.getByRole('button', { name: 'Edit' }).click();
  await expect(modal).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Launch plan' })).toBeVisible();
});

test('a board read answered before an edit does not bring back the old values', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBoardsApi(page, [makeBoard(officeId, 'Before edit')]);
  // Registered later, so it takes precedence: the first read of the board is answered with
  // the values before the edit, but delivered only after the edit is saved.
  let releaseRead = () => {};
  const readGate = new Promise<void>((resolve) => {
    releaseRead = resolve;
  });
  let held = false;
  await page.route('**/api/boards/' + officeId, async (route) => {
    if (held || route.request().method() !== 'GET') return route.fallback();
    held = true;
    const stale = makeBoard(officeId, 'Before edit');
    await readGate;
    await route.fulfill({ status: 200, json: stale });
  });
  await page.goto('/home?boardId=' + officeId);
  const nav = await navigation(page);
  await nav.getByRole('button', { name: 'Edit Before edit' }).click();
  const modal = page.getByRole('dialog', { name: 'Edit board' });
  await modal.getByRole('textbox', { name: 'Title' }).fill('After edit');
  await modal.getByRole('radio', { name: 'Background 1', exact: true }).check();
  await modal.getByRole('button', { name: 'Edit' }).click();
  await expect(modal).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'After edit' })).toBeVisible();

  const staleDelivered = page.waitForResponse((response) =>
    response.url().endsWith('/api/boards/' + officeId),
  );
  releaseRead();
  await staleDelivered;
  await page.waitForTimeout(500);
  await expect(nav.getByRole('button', { name: 'After edit', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'After edit' })).toBeVisible();
  await expect(page.locator('section.workspace-board')).toHaveCSS(
    'background-image',
    /bg-01-desktop/,
  );
});

test('a board opened by an upper-case id shows its edit right away', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBoardsApi(page, [makeBoard(officeId, 'Project office', 'star', 'bg-02')]);
  await page.goto('/home?boardId=' + officeId.toUpperCase());
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
  const nav = await navigation(page);
  await expect(nav.getByRole('button', { name: 'Project office', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await nav.getByRole('button', { name: 'Edit Project office' }).click();
  const modal = page.getByRole('dialog', { name: 'Edit board' });
  await modal.getByRole('textbox', { name: 'Title' }).fill('Launch plan');
  await modal.getByRole('radio', { name: 'Background 9' }).check();
  await modal.getByRole('button', { name: 'Edit' }).click();
  await expect(modal).toBeHidden();
  await expect(nav.getByRole('button', { name: 'Launch plan', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Launch plan' })).toBeVisible();
  await expect(page.locator('section.workspace-board')).toHaveCSS(
    'background-image',
    /bg-09-desktop/,
  );
});

test('changing only the background in a second tab keeps the title saved in the first', async ({
  context,
}) => {
  const state = await mockBoardsApi(context, [
    makeBoard(officeId, 'Project office', 'star', 'bg-02'),
  ]);
  const tabs = [await context.newPage(), await context.newPage()];
  for (const tab of tabs) {
    await tab.setViewportSize({ width: 1440, height: 900 });
    await tab.goto('/home?boardId=' + officeId);
    await tab.getByRole('button', { name: 'Edit Project office' }).click();
    await expect(tab.getByRole('dialog', { name: 'Edit board' })).toBeVisible();
  }
  const [first, second] = tabs.map((tab) => tab.getByRole('dialog', { name: 'Edit board' }));

  await first.getByRole('textbox', { name: 'Title' }).fill('Renamed in A');
  await first.getByRole('button', { name: 'Edit' }).click();
  await expect(first).toBeHidden();

  await tabs[1].bringToFront();
  await second.getByRole('radio', { name: 'Background 4' }).check();
  await second.getByRole('button', { name: 'Edit' }).click();
  await expect(second).toBeHidden();
  expect(state.updates).toEqual([{ title: 'Renamed in A' }, { background: 'bg-04' }]);
  await expect(tabs[1].getByRole('heading', { level: 1, name: 'Renamed in A' })).toBeVisible();

  await tabs[1].reload();
  await expect(tabs[1].getByRole('heading', { level: 1, name: 'Renamed in A' })).toBeVisible();
  await expect(tabs[1].locator('section.workspace-board')).toHaveCSS(
    'background-image',
    /bg-04-desktop/,
  );
});

const thirdId = 'cccc7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f';
const threeBoards = () => [
  makeBoard(officeId, 'Project office', 'star', 'bg-02'),
  makeBoard(plainId, 'Plain board'),
  makeBoard(thirdId, 'Third board', 'hexagon', 'bg-07'),
];

for (const width of [375, 1440]) {
  test(`deleting the open board opens its neighbour without a dialog at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await mockBoardsApi(page, threeBoards());
    page.on('dialog', () => {
      throw new Error('Deleting a board must not ask for confirmation');
    });
    await page.goto('/home?boardId=' + plainId);
    await expect(page.getByRole('heading', { level: 1, name: 'Plain board' })).toBeVisible();

    const nav = await navigation(page);
    await nav.getByRole('button', { name: 'Delete Plain board' }).click();

    // The next board takes its place in the list and opens; the drawer stays open.
    await expect(page).toHaveURL(new RegExp(`boardId=${thirdId}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Third board' })).toBeVisible();
    await expect(nav.locator('li > button[title]')).toHaveText(['Project office', 'Third board']);
    await expect(nav.getByRole('button', { name: 'Third board', exact: true })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(nav).toBeVisible();
    expect(state.deleted).toEqual([plainId]);

    await page.reload();
    const reloadedNav = await navigation(page);
    await expect(reloadedNav.locator('li > button[title]')).toHaveText([
      'Project office',
      'Third board',
    ]);
  });
}

test('deleting the last board opens the previous one, and the only board leaves the empty workspace', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBoardsApi(page, threeBoards());
  await page.goto('/home?boardId=' + thirdId);
  const nav = await navigation(page);

  await nav.getByRole('button', { name: 'Delete Third board' }).click();
  await expect(page).toHaveURL(new RegExp(`boardId=${plainId}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Plain board' })).toBeVisible();

  await nav.getByRole('button', { name: 'Delete Plain board' }).click();
  await expect(page).toHaveURL(new RegExp(`boardId=${officeId}$`));
  await nav.getByRole('button', { name: 'Delete Project office' }).click();

  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Your workspace' })).toBeAttached();
  await expect(nav.getByText('Your boards will appear here.')).toBeVisible();
  // Focus goes to Create a new board rather than getting lost.
  await expect(nav.getByRole('button', { name: 'Create a new board' })).toBeFocused();
});

test('deleting another board keeps the open one', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockBoardsApi(page, threeBoards());
  await page.goto('/home?boardId=' + officeId);
  const nav = await navigation(page);
  await nav.getByRole('button', { name: 'Plain board', exact: true }).hover();
  await nav.getByRole('button', { name: 'Delete Plain board' }).click();

  await expect(nav.getByRole('button', { name: 'Plain board', exact: true })).toHaveCount(0);
  expect(state.deleted).toEqual([plainId]);
  await expect(page).toHaveURL(new RegExp(`boardId=${officeId}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
});

test('the deleted board is replaced in history, so Back does not lead to it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBoardsApi(page, threeBoards());
  await page.goto('/home');
  const nav = await navigation(page);
  await nav.getByRole('button', { name: 'Project office', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`boardId=${officeId}$`));

  await nav.getByRole('button', { name: 'Delete Project office' }).click();
  await expect(page).toHaveURL(new RegExp(`boardId=${plainId}$`));

  await page.goBack();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Board not found' })).toHaveCount(0);
});

test('a pending delete keeps the board and busies its Delete button', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockBoardsApi(page, threeBoards());
  let release = () => {};
  state.deleteGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.goto('/home?boardId=' + officeId);
  const nav = await navigation(page);
  const remove = nav.getByRole('button', { name: 'Delete Project office' });

  await remove.click();
  await expect(remove).toHaveAttribute('aria-busy', 'true');
  await expect(remove).toBeDisabled();
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`boardId=${officeId}$`));

  release();
  await expect(page).toHaveURL(new RegExp(`boardId=${plainId}$`));
  await expect(nav.getByRole('button', { name: 'Project office', exact: true })).toHaveCount(0);
  expect(state.deleted).toEqual([officeId]);
});

test('a failed delete keeps the board and shows the error under its row', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockBoardsApi(page, threeBoards());
  state.failDelete = true;
  await page.goto('/home?boardId=' + officeId);
  const nav = await navigation(page);

  await nav.getByRole('button', { name: 'Plain board', exact: true }).hover();
  await nav.getByRole('button', { name: 'Delete Plain board' }).click();
  const row = nav.getByRole('listitem').filter({ hasText: 'Plain board' });
  await expect(row.getByRole('alert')).toHaveText('Internal server error');
  await expect(nav.getByRole('alert')).toHaveCount(1);
  await expect(page).toHaveURL(new RegExp(`boardId=${officeId}$`));

  state.failDelete = false;
  // The actions of a row with an error stay visible, so Delete can be retried directly.
  await page.mouse.move(700, 450);
  await nav.getByRole('button', { name: 'Delete Plain board' }).click();
  await expect(row).toHaveCount(0);
  await expect(nav.getByRole('alert')).toHaveCount(0);
});

test('a network error during delete is reported under the row', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBoardsApi(page, threeBoards());
  await page.route('**/api/boards/' + officeId, (route) =>
    route.request().method() === 'DELETE' ? route.abort('failed') : route.fallback(),
  );
  await page.goto('/home?boardId=' + officeId);
  const nav = await navigation(page);
  await nav.getByRole('button', { name: 'Delete Project office' }).click();
  await expect(nav.getByRole('alert')).toHaveText('Could not delete the board. Please try again.');
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
});

test('keyboard delete keeps focus on the board that took the row', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBoardsApi(page, threeBoards());
  await page.goto('/home?boardId=' + officeId);
  const nav = await navigation(page);
  await nav.getByRole('button', { name: 'Plain board', exact: true }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(nav.getByRole('button', { name: 'Delete Plain board' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(nav.getByRole('button', { name: 'Third board', exact: true })).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`boardId=${officeId}$`));
});

test('a failed keyboard delete gives focus back to Delete, so Enter retries', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockBoardsApi(page, threeBoards());
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let failNext = true;
  await page.route('**/api/boards/' + officeId, async (route) => {
    if (route.request().method() !== 'DELETE' || !failNext) return route.fallback();
    failNext = false;
    await gate;
    return route.abort('failed');
  });
  await page.goto('/home?boardId=' + officeId);
  const nav = await navigation(page);
  await nav.getByRole('button', { name: 'Project office', exact: true }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const remove = nav.getByRole('button', { name: 'Delete Project office' });
  await expect(remove).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(remove).toBeDisabled();
  release();
  await expect(nav.getByRole('alert')).toHaveText('Could not delete the board. Please try again.');
  await expect(remove).toBeEnabled();
  await expect(remove).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`boardId=${plainId}$`));
  expect(state.deleted).toEqual([officeId]);
});

test('the open board deleted after its neighbour is gone opens a board that remains', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockBoardsApi(page, threeBoards());
  let release = () => {};
  state.deleteResponseGates[officeId] = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.goto('/home?boardId=' + officeId);
  const nav = await navigation(page);

  await nav.getByRole('button', { name: 'Delete Project office' }).click();
  await expect.poll(() => state.deleted).toEqual([officeId]);
  await nav.getByRole('button', { name: 'Plain board', exact: true }).hover();
  await nav.getByRole('button', { name: 'Delete Plain board' }).click();
  // The refetched list no longer has either board, while the first 204 is still held back.
  await expect(nav.locator('li > button[title]')).toHaveText(['Third board']);
  await expect(page).toHaveURL(new RegExp(`boardId=${officeId}$`));

  release();
  await expect(page).toHaveURL(new RegExp(`boardId=${thirdId}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Third board' })).toBeVisible();
});

test('Back does not show a deleted board first opened by its uppercase id', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBoardsApi(page, threeBoards());
  await page.goto('/home?boardId=' + officeId.toUpperCase());
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
  const nav = await navigation(page);
  await expect(nav.getByRole('button', { name: 'Project office', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await nav.getByRole('button', { name: 'Plain board', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plain board' })).toBeVisible();

  await nav.getByRole('button', { name: 'Project office', exact: true }).hover();
  await nav.getByRole('button', { name: 'Delete Project office' }).click();
  await expect(nav.getByRole('button', { name: 'Project office', exact: true })).toHaveCount(0);

  await page.goBack();
  // The route lower-cases the id, so the address may come back in either case.
  await expect(page).toHaveURL(new RegExp(`boardId=${officeId}$`, 'i'));
  await expect(page.getByRole('heading', { level: 1, name: 'Board not found' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toHaveCount(0);
});

test('a board already deleted elsewhere leaves the list and the workspace on 404', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await mockBoardsApi(page, threeBoards());
  await page.goto('/home?boardId=' + officeId);
  const nav = await navigation(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();

  state.deleteElsewhere(officeId);
  await nav.getByRole('button', { name: 'Delete Project office' }).click();

  await expect(nav.getByRole('button', { name: 'Project office', exact: true })).toHaveCount(0);
  await expect(nav.getByRole('alert')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`boardId=${plainId}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Plain board' })).toBeVisible();
});

for (const theme of ['dark', 'light', 'violet']) {
  test(`board, create and edit modal accessibility in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockBoardsApi(page, [makeBoard(officeId, 'Project office', 'star', 'bg-07')]);
    await page.goto('/home?boardId=' + officeId);
    await page.locator('html').evaluate((element, value) => {
      element.dataset.theme = value;
    }, theme);
    await expect(page.getByRole('heading', { level: 1, name: 'Project office' })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole('button', { name: 'Create a new board' }).click();
    await expect(page.getByRole('dialog', { name: 'New board' })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Edit Project office' }).click();
    await expect(page.getByRole('dialog', { name: 'Edit board' })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test(`failed board delete is accessible in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const state = await mockBoardsApi(page, threeBoards());
    state.failDelete = true;
    await page.goto('/home?boardId=' + officeId);
    await page.locator('html').evaluate((element, value) => {
      element.dataset.theme = value;
    }, theme);
    const nav = await navigation(page);
    await nav.getByRole('button', { name: 'Delete Project office' }).click();
    await nav.getByRole('button', { name: 'Plain board', exact: true }).hover();
    await nav.getByRole('button', { name: 'Delete Plain board' }).click();
    await expect(nav.getByRole('alert')).toHaveCount(2);
    await page.mouse.move(700, 450);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
