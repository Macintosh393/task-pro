// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setupDomTest } from '../../../test/setupDomTest';
import * as api from '../api/columns.api';
import { columnKeys, columnsQueryOptions } from '../queries/column-queries';
import type { Column } from '../types';
import { EditColumnModal } from './EditColumnModal';

vi.mock('../api/columns.api', () => ({
  getColumns: vi.fn(),
  createColumn: vi.fn(),
  updateColumn: vi.fn(),
}));

const dom = setupDomTest();
const boardId = '0b1e7f6a-1d2c-4e5f-8a9b-0c1d2e3f4a5b';

const column = (id: string, title: string, position: number): Column => ({
  id,
  boardId,
  title,
  position,
  createdAt: '2026-11-19T10:00:00.000Z',
  updatedAt: '2026-11-19T10:00:00.000Z',
});
const todo = column('c0000000-0000-4000-8000-000000000001', 'To Do', 0);
const done = column('c0000000-0000-4000-8000-000000000002', 'Done', 1);

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});

// Reset, not just clear: some tests leave getColumns pending forever.
afterEach(() => vi.resetAllMocks());

function renderModal(props: Partial<Parameters<typeof EditColumnModal>[0]> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(columnKeys.list('u1', boardId), [todo, done]);
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const render = (overrides: Partial<Parameters<typeof EditColumnModal>[0]> = {}) =>
    act(() =>
      dom.root.render(
        <QueryClientProvider client={queryClient}>
          <EditColumnModal
            column={todo}
            userId="u1"
            boardId={boardId}
            onClose={onClose}
            onSaved={onSaved}
            {...props}
            {...overrides}
          />
        </QueryClientProvider>,
      ),
    );
  render();
  return { onSaved, onClose, queryClient, render };
}

const titleInput = () => dom.host.querySelector<HTMLInputElement>('input[name="title"]')!;

function typeTitle(value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setValue.call(titleInput(), value);
    titleInput().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function submit() {
  await act(async () => {
    dom.host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
  });
}

it('opens with the current title and an Edit button', () => {
  renderModal();
  expect(dom.host.querySelector('dialog')?.hasAttribute('open')).toBe(true);
  expect(dom.host.querySelector('h2')?.textContent).toBe('Edit column');
  expect(titleInput().value).toBe('To Do');
  expect(dom.host.querySelector('button[type="submit"]')?.textContent).toBe('Edit');
});

it('stays closed without a column', () => {
  renderModal({ column: null });
  expect(dom.host.querySelector('dialog')?.hasAttribute('open')).toBe(false);
  expect(dom.host.querySelector('input[name="title"]')).toBeNull();
});

it('starts from the title of whichever column it is opened for', () => {
  const { render } = renderModal();
  typeTitle('Draft that was abandoned');
  render({ column: null });
  render({ column: done });
  expect(titleInput().value).toBe('Done');
});

it('does not save an empty title', async () => {
  const { onSaved } = renderModal();
  typeTitle('   ');
  await submit();
  expect(dom.host.textContent).toContain('Title is required');
  expect(api.updateColumn).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});

it('sends the trimmed title and replaces the column in the board cache in place', async () => {
  const renamed = { ...todo, title: 'Backlog' };
  vi.mocked(api.updateColumn).mockResolvedValue(renamed);
  vi.mocked(api.getColumns).mockResolvedValue([renamed, done]);
  const { onSaved, queryClient } = renderModal();
  typeTitle('  Backlog ');
  await submit();
  expect(api.updateColumn).toHaveBeenCalledExactlyOnceWith(boardId, todo.id, { title: 'Backlog' });
  expect(onSaved).toHaveBeenCalledExactlyOnceWith(renamed);
  expect(queryClient.getQueryData(columnKeys.list('u1', boardId))).toEqual([renamed, done]);
});

it('keeps the entered title and the old title on the board when the server refuses', async () => {
  vi.mocked(api.updateColumn).mockRejectedValue({
    response: { status: 404, data: { message: 'Column not found' } },
  });
  const { onSaved, queryClient } = renderModal();
  typeTitle('Backlog');
  await submit();
  expect(dom.host.querySelector('[role="alert"]')?.textContent).toBe('Column not found');
  expect(titleInput().value).toBe('Backlog');
  expect(onSaved).not.toHaveBeenCalled();
  expect(queryClient.getQueryData(columnKeys.list('u1', boardId))).toEqual([todo, done]);
});

it('falls back to a generic message when the server gives none', async () => {
  vi.mocked(api.updateColumn).mockRejectedValue(new Error('Network Error'));
  renderModal();
  typeTitle('Backlog');
  await submit();
  expect(dom.host.querySelector('[role="alert"]')?.textContent).toBe(
    'Could not rename the column. Please try again.',
  );
});

it('closes as soon as the rename is saved, without waiting for the list refetch', async () => {
  const renamed = { ...todo, title: 'Backlog' };
  vi.mocked(api.updateColumn).mockResolvedValue(renamed);
  vi.mocked(api.getColumns).mockReturnValue(new Promise(() => {}));
  const { onSaved, queryClient } = renderModal();
  // The board is on screen, so its column list is an active query that saving refetches.
  const unsubscribe = new QueryObserver(queryClient, {
    ...columnsQueryOptions('u1', boardId),
    staleTime: Infinity,
  }).subscribe(() => {});
  typeTitle('Backlog');
  await submit();
  expect(api.getColumns).toHaveBeenCalledOnce();
  expect(onSaved).toHaveBeenCalledExactlyOnceWith(renamed);
  expect(queryClient.getQueryData(columnKeys.list('u1', boardId))).toEqual([renamed, done]);
  unsubscribe();
});

it('renames the column on the board it was opened from after the user switches boards', async () => {
  const otherBoardId = '1b2c3d4e-0000-4000-8000-000000000002';
  const otherColumns = [
    { ...done, id: 'c0000000-0000-4000-8000-000000000009', boardId: otherBoardId },
  ];
  const renamed = { ...todo, title: 'Backlog' };
  let respond!: (column: Column) => void;
  vi.mocked(api.updateColumn).mockReturnValue(new Promise((resolve) => (respond = resolve)));
  vi.mocked(api.getColumns).mockReturnValue(new Promise(() => {}));
  const { onSaved, queryClient, render } = renderModal();
  queryClient.setQueryData(columnKeys.list('u1', otherBoardId), otherColumns);
  typeTitle('Backlog');
  await submit();
  // Escape, then another board while the request is still pending.
  render({ column: null, boardId: otherBoardId });
  await act(async () => respond(renamed));
  expect(api.updateColumn).toHaveBeenCalledExactlyOnceWith(boardId, todo.id, { title: 'Backlog' });
  expect(queryClient.getQueryData(columnKeys.list('u1', boardId))).toEqual([renamed, done]);
  expect(queryClient.getQueryData(columnKeys.list('u1', otherBoardId))).toEqual(otherColumns);
  expect(queryClient.getQueryState(columnKeys.list('u1', boardId))?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(columnKeys.list('u1', otherBoardId))?.isInvalidated).toBe(false);
  expect(onSaved).not.toHaveBeenCalled();
});
