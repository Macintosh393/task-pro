// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { setupDomTest } from '../../../test/setupDomTest';
import * as api from '../api/columns.api';
import { columnKeys, columnsQueryOptions } from '../queries/column-queries';
import type { Column } from '../types';
import { boardKeys } from '../../boards/queries/board-queries';
import { deleteColumnErrorFallback, useColumnDeletion } from './use-delete-column';

vi.mock('../api/columns.api', () => ({
  getColumns: vi.fn(),
  deleteColumn: vi.fn(),
}));

const dom = setupDomTest();
const boardA = '0b1e7f6a-1d2c-4e5f-8a9b-0c1d2e3f4a5b';
const boardB = '1b1e7f6a-1d2c-4e5f-8a9b-0c1d2e3f4a5b';

const column = (id: string, title: string, position: number): Column => ({
  id,
  boardId: boardA,
  title,
  position,
  createdAt: '2026-11-19T10:00:00.000Z',
  updatedAt: '2026-11-19T10:00:00.000Z',
});
const todo = column('c0000000-0000-4000-8000-000000000001', 'To Do', 0);
const doing = column('c0000000-0000-4000-8000-000000000002', 'Doing', 1);
const done = column('c0000000-0000-4000-8000-000000000003', 'Done', 2);

afterEach(() => vi.clearAllMocks());

/** A deferred promise, so a test decides when a request settles. */
function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderHook(boardId = boardA) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(columnKeys.list('u1', boardA), [todo, doing, done]);
  const result: { current: ReturnType<typeof useColumnDeletion> } = {} as never;
  function Probe({ board }: { board: string }) {
    result.current = useColumnDeletion('u1', board);
    return null;
  }
  const render = (board: string) =>
    act(() =>
      dom.root.render(
        <QueryClientProvider client={queryClient}>
          <Probe board={board} />
        </QueryClientProvider>,
      ),
    );
  render(boardId);
  return { result, queryClient, render };
}

const listA = (queryClient: QueryClient) =>
  queryClient.getQueryData<Column[]>(columnKeys.list('u1', boardA));

it('deletes without confirmation and drops only that column from the cache after success', async () => {
  const request = deferred();
  vi.mocked(api.deleteColumn).mockReturnValue(request.promise);
  vi.mocked(api.getColumns).mockResolvedValue([todo, done]);
  const { result, queryClient } = renderHook();

  let removal!: Promise<void>;
  act(() => {
    removal = result.current.remove(doing.id);
  });
  await act(async () => {});
  expect(api.deleteColumn).toHaveBeenCalledExactlyOnceWith(boardA, doing.id);
  expect(result.current.isDeleting(doing.id)).toBe(true);
  expect(result.current.isDeleting(todo.id)).toBe(false);
  // Not optimistic: still on the board while the request is in flight.
  expect(listA(queryClient)).toEqual([todo, doing, done]);

  await act(async () => {
    request.resolve();
    await removal;
  });
  expect(listA(queryClient)).toEqual([todo, done]);
  expect(result.current.isDeleting(doing.id)).toBe(false);
  expect(result.current.errorFor(doing.id)).toBeUndefined();
});

it('ignores a second click while the same column is being deleted', async () => {
  vi.mocked(api.deleteColumn).mockReturnValue(deferred().promise);
  const { result } = renderHook();
  act(() => void result.current.remove(todo.id));
  await act(async () => {});
  act(() => void result.current.remove(todo.id));
  await act(async () => {});
  expect(api.deleteColumn).toHaveBeenCalledOnce();
});

it('keeps the column and reports the error on that column when the server refuses', async () => {
  vi.mocked(api.deleteColumn).mockRejectedValue({
    response: { status: 500, data: { message: 'Internal server error' } },
  });
  const { result, queryClient } = renderHook();
  await act(() => result.current.remove(doing.id));
  expect(listA(queryClient)).toEqual([todo, doing, done]);
  expect(result.current.errorFor(doing.id)).toBe('Internal server error');
  expect(result.current.errorFor(todo.id)).toBeUndefined();
});

it('falls back to a generic message and clears it when the user tries again', async () => {
  vi.mocked(api.deleteColumn).mockRejectedValueOnce(new Error('Network Error'));
  const { result } = renderHook();
  await act(() => result.current.remove(todo.id));
  expect(result.current.errorFor(todo.id)).toBe('Could not delete the column. Please try again.');

  vi.mocked(api.deleteColumn).mockReturnValue(deferred().promise);
  act(() => void result.current.remove(todo.id));
  await act(async () => {});
  expect(result.current.errorFor(todo.id)).toBeUndefined();
});

it('tracks deletes of several columns at once, each with its own outcome', async () => {
  const first = deferred();
  const second = deferred();
  vi.mocked(api.deleteColumn)
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  vi.mocked(api.getColumns).mockResolvedValue([doing, done]);
  const { result, queryClient } = renderHook();
  let removals: Promise<void>[] = [];
  act(() => {
    removals = [result.current.remove(todo.id), result.current.remove(done.id)];
  });
  await act(async () => {});
  expect(result.current.isDeleting(todo.id)).toBe(true);
  expect(result.current.isDeleting(done.id)).toBe(true);

  await act(async () => {
    first.resolve();
    second.reject(new Error('Network Error'));
    await Promise.all(removals);
  });
  expect(listA(queryClient)?.map((item) => item.id)).not.toContain(todo.id);
  expect(result.current.errorFor(done.id)).toBe('Could not delete the column. Please try again.');
});

it('does not carry errors over to another board', async () => {
  vi.mocked(api.deleteColumn).mockRejectedValue(new Error('Network Error'));
  const { result, render } = renderHook();
  await act(() => result.current.remove(todo.id));
  expect(result.current.errorFor(todo.id)).toBeDefined();
  render(boardB);
  expect(result.current.errorFor(todo.id)).toBeUndefined();
});

it('drops a column that is already gone on the server (404) instead of showing an error', async () => {
  vi.mocked(api.deleteColumn).mockRejectedValue({
    response: { status: 404, data: { message: 'Column not found' } },
  });
  vi.mocked(api.getColumns).mockResolvedValue([todo, done]);
  const { result, queryClient } = renderHook();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  await act(() => result.current.remove(doing.id));
  expect(listA(queryClient)).toEqual([todo, done]);
  expect(result.current.errorFor(doing.id)).toBeUndefined();
  expect(result.current.isDeleting(doing.id)).toBe(false);
  // The board may be gone as well; its detail (and the columns under it) is fetched again.
  expect(invalidate).toHaveBeenCalledWith({ queryKey: boardKeys.detail('u1', boardA) });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: boardKeys.list('u1') });
});

it('keeps a 404 that is not the API answer for a missing column as an error', async () => {
  vi.mocked(api.deleteColumn).mockRejectedValue({
    response: { status: 404, data: { message: 'Cannot DELETE /api/wrong' } },
  });
  const { result, queryClient } = renderHook();
  await act(() => result.current.remove(doing.id));
  expect(listA(queryClient)).toEqual([todo, doing, done]);
  expect(result.current.errorFor(doing.id)).toBe('Cannot DELETE /api/wrong');
});

it('does not let a list response that was in flight bring a deleted column back', async () => {
  const staleList = deferred();
  vi.mocked(api.getColumns).mockReturnValueOnce(
    staleList.promise.then(() => [todo, doing, done]) as Promise<Column[]>,
  );
  vi.mocked(api.deleteColumn).mockResolvedValue(undefined);
  const { result, queryClient } = renderHook();
  // A refetch answered before the delete: its body still lists the deleted column.
  void queryClient.fetchQuery(columnsQueryOptions('u1', boardA)).catch(() => {});
  await act(async () => {});
  expect(api.getColumns).toHaveBeenCalledOnce();

  await act(() => result.current.remove(doing.id));
  expect(listA(queryClient)).toEqual([todo, done]);
  await act(async () => {
    staleList.resolve();
    await staleList.promise;
  });
  expect(listA(queryClient)).toEqual([todo, done]);
  // Still marked for a fresh fetch, so the next visit of the board asks the server again.
  expect(queryClient.getQueryState(columnKeys.list('u1', boardA))?.isInvalidated).toBe(true);
});

it('does not show an old error again when the user comes back to the board', async () => {
  vi.mocked(api.deleteColumn).mockRejectedValue(new Error('Network Error'));
  const { result, render } = renderHook();
  await act(() => result.current.remove(todo.id));
  expect(result.current.errorFor(todo.id)).toBe(deleteColumnErrorFallback);
  render(boardB);
  render(boardA);
  expect(result.current.errorFor(todo.id)).toBeUndefined();
});
