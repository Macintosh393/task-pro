// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { setupDomTest } from '../../../test/setupDomTest';
import * as api from '../api/boards.api';
import { boardKeys } from '../queries/board-queries';
import type { Board } from '../types';
import { useBoardDeletion, type BoardDeletedHandler } from './use-delete-board';

vi.mock('../api/boards.api', () => ({
  getBoards: vi.fn(),
  getBoard: vi.fn(),
  createBoard: vi.fn(),
  deleteBoard: vi.fn(),
}));

const dom = setupDomTest();

const board = (id: string, title: string): Board => ({
  id,
  title,
  icon: 'project',
  background: 'none',
  createdAt: '2026-11-13T10:00:00.000Z',
  updatedAt: '2026-11-13T10:00:00.000Z',
});
const first = board('b0000000-0000-4000-8000-000000000001', 'First');
const middle = board('b0000000-0000-4000-8000-000000000002', 'Middle');
const last = board('b0000000-0000-4000-8000-000000000003', 'Last');
const columnsKey = (boardId: string) => [...boardKeys.detail('u1', boardId), 'columns'];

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

function renderHook(onDeleted?: BoardDeletedHandler, boards = [first, middle, last]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(boardKeys.list('u1'), boards);
  for (const item of boards) {
    queryClient.setQueryData(boardKeys.detail('u1', item.id), item);
    queryClient.setQueryData(columnsKey(item.id), []);
  }
  const result: { current: ReturnType<typeof useBoardDeletion> } = {} as never;
  function Probe({ handler }: { handler?: BoardDeletedHandler }) {
    result.current = useBoardDeletion('u1', handler);
    return null;
  }
  const render = (handler?: BoardDeletedHandler) =>
    act(() =>
      dom.root.render(
        <QueryClientProvider client={queryClient}>
          <Probe handler={handler} />
        </QueryClientProvider>,
      ),
    );
  render(onDeleted);
  return { result, queryClient, render };
}

const list = (queryClient: QueryClient) => queryClient.getQueryData<Board[]>(boardKeys.list('u1'));

it('deletes without confirmation and drops the board, its detail and columns after success', async () => {
  const request = deferred();
  vi.mocked(api.deleteBoard).mockReturnValue(request.promise);
  vi.mocked(api.getBoards).mockResolvedValue([first, last]);
  const { result, queryClient } = renderHook();

  let removal!: Promise<void>;
  act(() => {
    removal = result.current.remove(middle.id);
  });
  await act(async () => {});
  expect(api.deleteBoard).toHaveBeenCalledExactlyOnceWith(middle.id);
  expect(result.current.isDeleting(middle.id)).toBe(true);
  expect(result.current.isDeleting(first.id)).toBe(false);
  // Not optimistic: the board is still there while the request runs.
  expect(list(queryClient)).toEqual([first, middle, last]);

  await act(async () => {
    request.resolve();
    await removal;
  });
  expect(result.current.isDeleting(middle.id)).toBe(false);
  expect(list(queryClient)).toEqual([first, last]);
  expect(queryClient.getQueryData(boardKeys.detail('u1', middle.id))).toBeUndefined();
  expect(queryClient.getQueryData(columnsKey(middle.id))).toBeUndefined();
  expect(queryClient.getQueryData(boardKeys.detail('u1', first.id))).toEqual(first);
  expect(queryClient.getQueryData(columnsKey(first.id))).toEqual([]);
});

it.each([
  ['the next board', middle, last],
  ['the previous board when the last one is deleted', last, middle],
  ['the next board when the first one is deleted', first, middle],
])('reports %s as the neighbour', async (_label, deleted, neighbour) => {
  vi.mocked(api.deleteBoard).mockResolvedValue();
  vi.mocked(api.getBoards).mockResolvedValue([]);
  const onDeleted = vi.fn();
  const { result } = renderHook(onDeleted);

  await act(() => result.current.remove(deleted.id));

  expect(onDeleted).toHaveBeenCalledExactlyOnceWith(deleted.id, neighbour);
});

it('reports no neighbour when the only board is deleted', async () => {
  vi.mocked(api.deleteBoard).mockResolvedValue();
  vi.mocked(api.getBoards).mockResolvedValue([]);
  const onDeleted = vi.fn();
  const { result } = renderHook(onDeleted, [first]);

  await act(() => result.current.remove(first.id));

  expect(onDeleted).toHaveBeenCalledExactlyOnceWith(first.id, undefined);
});

it('reports the nearest board still listed when a refetch already dropped the deleted one', async () => {
  const slow = deferred();
  vi.mocked(api.deleteBoard).mockReturnValueOnce(slow.promise).mockResolvedValueOnce();
  const onDeleted = vi.fn();
  const { result, queryClient } = renderHook(onDeleted);

  let removal!: Promise<void>;
  act(() => {
    removal = result.current.remove(first.id);
  });
  await act(() => result.current.remove(middle.id));
  // The list refetched after the second delete: the server already dropped both boards.
  act(() => queryClient.setQueryData(boardKeys.list('u1'), [last]));

  await act(async () => {
    slow.resolve();
    await removal;
  });
  expect(onDeleted).toHaveBeenLastCalledWith(first.id, last);
});

it('treats a board that is already gone (404) as deleted', async () => {
  vi.mocked(api.deleteBoard).mockRejectedValue({
    response: { status: 404, data: { message: 'Board not found' } },
  });
  vi.mocked(api.getBoards).mockResolvedValue([first, last]);
  const onDeleted = vi.fn();
  const { result, queryClient } = renderHook(onDeleted);

  await act(() => result.current.remove(middle.id));

  expect(onDeleted).toHaveBeenCalledExactlyOnceWith(middle.id, last);
  expect(result.current.errorFor(middle.id)).toBeUndefined();
  expect(list(queryClient)).toEqual([first, last]);
  expect(queryClient.getQueryData(boardKeys.detail('u1', middle.id))).toBeUndefined();
  expect(queryClient.getQueryData(columnsKey(middle.id))).toBeUndefined();
});

it('lets the handler finish (e.g. navigate away) before the board leaves the cache', async () => {
  vi.mocked(api.deleteBoard).mockResolvedValue();
  vi.mocked(api.getBoards).mockResolvedValue([first, last]);
  const navigation = deferred();
  const seen: (Board[] | undefined)[] = [];
  const { result, queryClient } = renderHook(() => {
    seen.push(list(queryClient));
    return navigation.promise;
  });

  let removal!: Promise<void>;
  act(() => {
    removal = result.current.remove(middle.id);
  });
  await act(async () => {});
  expect(seen).toEqual([[first, middle, last]]);
  expect(queryClient.getQueryData(boardKeys.detail('u1', middle.id))).toEqual(middle);

  await act(async () => {
    navigation.resolve();
    await removal;
  });
  expect(list(queryClient)).toEqual([first, last]);
  expect(queryClient.getQueryData(boardKeys.detail('u1', middle.id))).toBeUndefined();
});

it('calls the handler of the latest render', async () => {
  const request = deferred();
  vi.mocked(api.deleteBoard).mockReturnValue(request.promise);
  vi.mocked(api.getBoards).mockResolvedValue([first, last]);
  const stale = vi.fn();
  const current = vi.fn();
  const { result, render } = renderHook(stale);

  let removal!: Promise<void>;
  act(() => {
    removal = result.current.remove(middle.id);
  });
  render(current);
  await act(async () => {
    request.resolve();
    await removal;
  });

  expect(stale).not.toHaveBeenCalled();
  expect(current).toHaveBeenCalledExactlyOnceWith(middle.id, last);
});

it('ignores a second delete of the same board while the first is in flight', async () => {
  const request = deferred();
  vi.mocked(api.deleteBoard).mockReturnValue(request.promise);
  vi.mocked(api.getBoards).mockResolvedValue([first, last]);
  const { result } = renderHook();

  let removal!: Promise<void>;
  act(() => {
    removal = result.current.remove(middle.id);
  });
  await act(async () => {});
  await act(() => result.current.remove(middle.id));
  expect(api.deleteBoard).toHaveBeenCalledOnce();

  await act(async () => {
    request.resolve();
    await removal;
  });
});

it('keeps the board after a failure and reports the server message for that board only', async () => {
  vi.mocked(api.deleteBoard).mockRejectedValue({
    response: { status: 500, data: { message: 'Internal server error' } },
  });
  const onDeleted = vi.fn();
  const { result, queryClient } = renderHook(onDeleted);

  await act(() => result.current.remove(middle.id));

  expect(result.current.errorFor(middle.id)).toBe('Internal server error');
  expect(result.current.errorFor(first.id)).toBeUndefined();
  expect(result.current.isDeleting(middle.id)).toBe(false);
  expect(list(queryClient)).toEqual([first, middle, last]);
  expect(queryClient.getQueryData(boardKeys.detail('u1', middle.id))).toEqual(middle);
  expect(onDeleted).not.toHaveBeenCalled();
});

it('falls back to a generic message on a network error and clears it on retry', async () => {
  vi.mocked(api.deleteBoard).mockRejectedValueOnce(new Error('Network Error'));
  const { result } = renderHook();

  await act(() => result.current.remove(middle.id));
  expect(result.current.errorFor(middle.id)).toBe(
    'Could not delete the board. Please try again.',
  );

  const retry = deferred();
  vi.mocked(api.deleteBoard).mockReturnValue(retry.promise);
  vi.mocked(api.getBoards).mockResolvedValue([first, last]);
  let removal!: Promise<void>;
  act(() => {
    removal = result.current.remove(middle.id);
  });
  expect(result.current.errorFor(middle.id)).toBeUndefined();
  await act(async () => {
    retry.resolve();
    await removal;
  });
});

it('deletes several boards at once and tracks each one', async () => {
  const one = deferred();
  const two = deferred();
  vi.mocked(api.deleteBoard).mockReturnValueOnce(one.promise).mockReturnValueOnce(two.promise);
  vi.mocked(api.getBoards).mockResolvedValue([middle]);
  const { result, queryClient } = renderHook();

  let removals!: Promise<void>[];
  act(() => {
    removals = [result.current.remove(first.id), result.current.remove(last.id)];
  });
  await act(async () => {});
  expect(result.current.isDeleting(first.id)).toBe(true);
  expect(result.current.isDeleting(last.id)).toBe(true);

  await act(async () => {
    two.resolve();
    await removals[1];
  });
  expect(result.current.isDeleting(first.id)).toBe(true);
  expect(list(queryClient)?.map((item) => item.id)).not.toContain(last.id);

  await act(async () => {
    one.resolve();
    await removals[0];
  });
  expect(list(queryClient)).toEqual([middle]);
});
