// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setupDomTest } from '../../../test/setupDomTest';
import * as api from '../api/boards.api';
import { boardKeys } from '../queries/board-queries';
import type { Board } from '../types';
import { EditBoardModal, type EditBoardModalProps } from './EditBoardModal';

vi.mock('../api/boards.api', () => ({
  getBoards: vi.fn(),
  getBoard: vi.fn(),
  createBoard: vi.fn(),
  updateBoard: vi.fn(),
}));

const dom = setupDomTest();

const office: Board = {
  id: '3f0d6a52-8a0e-4c4f-9f3b-2d6f4a1e9c11',
  title: 'Project office',
  icon: 'star',
  background: 'bg-03',
  createdAt: '2026-11-13T10:00:00.000Z',
  updatedAt: '2026-11-13T10:00:00.000Z',
};
const other: Board = {
  ...office,
  id: '7a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  title: 'Plain board',
  icon: 'project',
  background: 'none',
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});

afterEach(() => vi.clearAllMocks());

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(boardKeys.list('u1'), [office, other]);
  queryClient.setQueryData(boardKeys.detail('u1', office.id), office);
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const render = (props: Partial<EditBoardModalProps> = {}) =>
    act(() =>
      dom.root.render(
        <QueryClientProvider client={queryClient}>
          <EditBoardModal
            board={office}
            userId="u1"
            onClose={onClose}
            onSaved={onSaved}
            {...props}
          />
        </QueryClientProvider>,
      ),
    );
  render();
  return { queryClient, onSaved, onClose, render };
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

const checked = (name: string) =>
  dom.host.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value;

it('opens with the current title, icon and background of the board', () => {
  setup();
  expect(dom.host.querySelector('dialog')?.hasAttribute('open')).toBe(true);
  expect(dom.host.querySelector('h2')?.textContent).toBe('Edit board');
  expect(titleInput().value).toBe('Project office');
  expect(checked('board-icon')).toBe('star');
  expect(checked('board-background')).toBe('bg-03');
  expect(dom.host.querySelector('button[type="submit"]')?.textContent).toContain('Edit');
});

it('stays closed without a board', () => {
  setup().render({ board: null });
  expect(dom.host.querySelector('dialog')?.hasAttribute('open')).toBe(false);
  expect(dom.host.querySelector('form')).toBeNull();
});

it('requires a title before sending a request', async () => {
  const { onSaved } = setup();
  typeTitle('   ');
  await submit();
  expect(dom.host.textContent).toContain('Title is required');
  expect(api.updateBoard).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});

it('sends the trimmed title with the chosen icon and background, and updates the cache', async () => {
  const saved: Board = {
    ...office,
    title: 'Launch',
    icon: 'hexagon',
    background: 'bg-15',
    updatedAt: '2026-11-14T10:00:00.000Z',
  };
  vi.mocked(api.updateBoard).mockResolvedValue(saved);
  vi.mocked(api.getBoards).mockResolvedValue([saved, other]);
  const { queryClient, onSaved } = setup();
  typeTitle('  Launch ');
  act(() => dom.host.querySelector<HTMLInputElement>('input[value="hexagon"]')!.click());
  act(() => dom.host.querySelector<HTMLInputElement>('input[value="bg-15"]')!.click());
  await submit();
  expect(api.updateBoard).toHaveBeenCalledExactlyOnceWith(office.id, {
    title: 'Launch',
    icon: 'hexagon',
    background: 'bg-15',
  });
  expect(onSaved).toHaveBeenCalledExactlyOnceWith(saved);
  // The list keeps the board in place; the open board shows the new values right away.
  expect(queryClient.getQueryData(boardKeys.list('u1'))).toEqual([saved, other]);
  expect(queryClient.getQueryData(boardKeys.detail('u1', office.id))).toEqual(saved);
});

it('sends only the fields changed in this form, so it keeps a title saved elsewhere', async () => {
  const saved: Board = { ...office, title: 'Renamed in another tab', background: 'bg-15' };
  vi.mocked(api.updateBoard).mockResolvedValue(saved);
  vi.mocked(api.getBoards).mockResolvedValue([saved, other]);
  const { render, onSaved } = setup();
  // The list catches up with a title saved in another tab while this form is open.
  render({ board: { ...office, title: 'Renamed in another tab' } });
  // The untouched title follows, so the form shows what saving keeps.
  expect(titleInput().value).toBe('Renamed in another tab');
  act(() => dom.host.querySelector<HTMLInputElement>('input[value="bg-15"]')!.click());
  await submit();
  expect(api.updateBoard).toHaveBeenCalledExactlyOnceWith(office.id, { background: 'bg-15' });
  expect(onSaved).toHaveBeenCalledExactlyOnceWith(saved);
});

it('keeps and sends a title the user typed when the board changes meanwhile', async () => {
  vi.mocked(api.updateBoard).mockResolvedValue({ ...office, title: 'Typed here' });
  vi.mocked(api.getBoards).mockResolvedValue([office, other]);
  const { render } = setup();
  typeTitle('Typed here');
  render({ board: { ...office, title: 'Renamed in another tab', icon: 'hexagon' } });
  expect(titleInput().value).toBe('Typed here');
  expect(checked('board-icon')).toBe('hexagon');
  await submit();
  expect(api.updateBoard).toHaveBeenCalledExactlyOnceWith(office.id, { title: 'Typed here' });
});

it('sends an empty update when nothing was changed', async () => {
  vi.mocked(api.updateBoard).mockResolvedValue(office);
  vi.mocked(api.getBoards).mockResolvedValue([office, other]);
  const { onSaved } = setup();
  typeTitle(' Project office ');
  await submit();
  expect(api.updateBoard).toHaveBeenCalledExactlyOnceWith(office.id, {});
  expect(onSaved).toHaveBeenCalledExactlyOnceWith(office);
});

it('shows the server error and keeps the entered values', async () => {
  vi.mocked(api.updateBoard).mockRejectedValue({
    response: { status: 404, data: { message: 'Board not found' } },
  });
  const { queryClient, onSaved } = setup();
  typeTitle('Launch');
  await submit();
  expect(dom.host.querySelector('[role="alert"]')?.textContent).toBe('Board not found');
  expect(titleInput().value).toBe('Launch');
  expect(onSaved).not.toHaveBeenCalled();
  expect(queryClient.getQueryData(boardKeys.detail('u1', office.id))).toEqual(office);
});

it('falls back to a generic message on a network error', async () => {
  vi.mocked(api.updateBoard).mockRejectedValue(new Error('Network Error'));
  setup();
  await submit();
  expect(dom.host.querySelector('[role="alert"]')?.textContent).toBe(
    'Could not save the board. Please try again.',
  );
});

it('starts from the values of whichever board it is opened for', () => {
  const { render } = setup();
  typeTitle('Unsaved edit');
  render({ board: other });
  expect(titleInput().value).toBe('Plain board');
  expect(checked('board-icon')).toBe('project');
  expect(checked('board-background')).toBe('none');
});
