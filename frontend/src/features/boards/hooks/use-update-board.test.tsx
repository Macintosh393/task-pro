// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { setupDomTest } from '../../../test/setupDomTest';
import * as api from '../api/boards.api';
import { boardKeys, boardQueryOptions } from '../queries/board-queries';
import type { Board } from '../types';
import { useUpdateBoard } from './use-update-board';

vi.mock('../api/boards.api', () => ({
  getBoards: vi.fn(),
  getBoard: vi.fn(),
  createBoard: vi.fn(),
  updateBoard: vi.fn(),
}));

const dom = setupDomTest();

const before: Board = {
  id: '3f0d6a52-8a0e-4c4f-9f3b-2d6f4a1e9c11',
  title: 'Before edit',
  icon: 'project',
  background: 'none',
  createdAt: '2026-11-13T10:00:00.000Z',
  updatedAt: '2026-11-13T10:00:00.000Z',
};
const after: Board = {
  ...before,
  title: 'After edit',
  background: 'bg-01',
  updatedAt: '2026-11-14T10:00:00.000Z',
};

afterEach(() => vi.clearAllMocks());

/** Query results reach observers on the next macrotask. */
const flushQueryUpdates = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

it('keeps the saved board when a read started before the save answers late', async () => {
  // The board is opened by a direct link: its read is in flight before the list arrives.
  let answerStaleRead: (board: Board) => void = () => {};
  vi.mocked(api.getBoard).mockReturnValueOnce(
    new Promise<Board>((resolve) => {
      answerStaleRead = resolve;
    }),
  );
  vi.mocked(api.getBoard).mockResolvedValue(after);
  vi.mocked(api.getBoards).mockResolvedValue([after]);
  vi.mocked(api.updateBoard).mockResolvedValue(after);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  let detail: Board | undefined;
  let update: ReturnType<typeof useUpdateBoard> | undefined;
  function Probe() {
    detail = useQuery(boardQueryOptions(queryClient, 'u1', before.id)).data;
    update = useUpdateBoard('u1');
    return null;
  }
  act(() =>
    dom.root.render(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
  queryClient.setQueryData(boardKeys.list('u1'), [before]);

  await act(async () => {
    await update!.mutateAsync({
      boardId: before.id,
      input: { title: 'After edit', background: 'bg-01' },
    });
  });
  await flushQueryUpdates();
  expect(detail).toEqual(after);

  // The read was answered by the server before the save; its response arrives only now.
  await act(async () => {
    answerStaleRead(before);
  });
  await flushQueryUpdates();
  expect(detail).toEqual(after);
  expect(queryClient.getQueryData(boardKeys.detail('u1', before.id))).toEqual(after);
});

it('does not cancel loading the columns of the edited board', async () => {
  vi.mocked(api.updateBoard).mockResolvedValue(after);
  vi.mocked(api.getBoards).mockResolvedValue([after]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(boardKeys.list('u1'), [before]);
  const columnsKey = [...boardKeys.detail('u1', before.id), 'columns'];
  let answerColumns: (columns: unknown[]) => void = () => {};
  const columns = queryClient.fetchQuery({
    queryKey: columnsKey,
    queryFn: () =>
      new Promise<unknown[]>((resolve) => {
        answerColumns = resolve;
      }),
  });

  let update: ReturnType<typeof useUpdateBoard> | undefined;
  function Probe() {
    update = useUpdateBoard('u1');
    return null;
  }
  act(() =>
    dom.root.render(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
  await act(async () => {
    await update!.mutateAsync({ boardId: before.id, input: { title: 'After edit' } });
  });
  answerColumns([]);
  await expect(columns).resolves.toEqual([]);
});
