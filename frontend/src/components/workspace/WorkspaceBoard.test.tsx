// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { setupDomTest } from '../../test/setupDomTest';
import { WorkspaceBoard } from './WorkspaceBoard';
import type { WorkspaceColumnsState } from './workspace-types';

const dom = setupDomTest();
const section = () => dom.host.querySelector<HTMLElement>('section.workspace-board')!;
const heading = () => dom.host.querySelector('h1')?.textContent;
const buttons = () => [...dom.host.querySelectorAll('button')];
const button = (name: string) =>
  buttons().find((item) => (item.getAttribute('aria-label') ?? item.textContent) === name)!;
const noColumns: WorkspaceColumnsState = { status: 'ready', columns: [] };
const plain = { id: 'b-plain', title: 'Plain', background: 'none' } as const;

it('prompts to create a board when nothing is selected', () => {
  const onCreateBoard = vi.fn();
  act(() => dom.root.render(<WorkspaceBoard onCreateBoard={onCreateBoard} />));
  const h1 = dom.host.querySelector('h1')!;
  expect(h1.textContent).toBe('Your workspace');
  expect(h1.classList.contains('sr-only')).toBe(true);
  expect(dom.host.querySelector('.workspace-board__heading')).toBeNull();
  expect(dom.host.textContent).toContain('Before starting your project, it is essential');
  expect(section().style.getPropertyValue('--board-bg-desktop')).toBe('');
  act(() => button('to create a board').click());
  expect(onCreateBoard).toHaveBeenCalledOnce();
});

it('shows the active board title and its viewport backgrounds', () => {
  act(() =>
    dom.root.render(
      <WorkspaceBoard
        activeBoard={{
          status: 'ready',
          board: { id: 'b-roadmap', title: 'Roadmap', background: 'bg-03' },
          columns: noColumns,
        }}
      />,
    ),
  );
  expect(heading()).toBe('Roadmap');
  expect(section().dataset.boardBackground).toBe('bg-03');
  expect(section().style.getPropertyValue('--board-bg-mobile')).toMatch(/bg-03-mobile\.jpg/);
  expect(section().style.getPropertyValue('--board-bg-tablet')).toMatch(/bg-03-tablet\.jpg/);
  expect(section().style.getPropertyValue('--board-bg-desktop')).toMatch(/bg-03-desktop\.jpg/);
});

it('keeps the theme surface for a board without background', () => {
  act(() =>
    dom.root.render(
      <WorkspaceBoard activeBoard={{ status: 'ready', board: plain, columns: noColumns }} />,
    ),
  );
  expect(heading()).toBe('Plain');
  expect(section().getAttribute('style')).toBeNull();
});

it('shows an empty board canvas with only Add another column', () => {
  const onAddColumn = vi.fn();
  act(() =>
    dom.root.render(
      <WorkspaceBoard
        activeBoard={{ status: 'ready', board: plain, columns: noColumns }}
        onAddColumn={onAddColumn}
      />,
    ),
  );
  expect(dom.host.querySelectorAll('.workspace-column')).toHaveLength(0);
  expect(
    [...dom.host.querySelectorAll('.workspace-canvas button')].map((item) => item.textContent),
  ).toEqual(['Add another column']);
  act(() => button('Add another column').click());
  expect(onAddColumn).toHaveBeenCalledOnce();
});

it('renders columns in the given order with Add another column last', () => {
  const onEditColumn = vi.fn();
  const onDeleteColumn = vi.fn();
  const onAddCard = vi.fn();
  const todo = { id: 'c1', title: 'To Do' };
  const done = { id: 'c2', title: 'Done' };
  act(() =>
    dom.root.render(
      <WorkspaceBoard
        activeBoard={{
          status: 'ready',
          board: plain,
          columns: { status: 'ready', columns: [todo, done] },
        }}
        onEditColumn={onEditColumn}
        onDeleteColumn={onDeleteColumn}
        onAddCard={onAddCard}
      />,
    ),
  );
  const titles = [...dom.host.querySelectorAll('.workspace-column h2')].map(
    (title) => title.textContent,
  );
  expect(titles).toEqual(['To Do', 'Done']);
  expect(dom.host.querySelector('h2')!.getAttribute('title')).toBe('To Do');
  expect(buttons().at(-1)!.textContent).toBe('Add another column');

  act(() => button('Edit column Done').click());
  act(() => button('Delete column To Do').click());
  act(() => button('Add another card to Done').click());
  expect(onEditColumn).toHaveBeenCalledWith(done);
  expect(onDeleteColumn).toHaveBeenCalledWith(todo);
  expect(onAddCard).toHaveBeenCalledWith(done);
});

it('shows a pending delete on its column and a failed delete inside that column', () => {
  const columns = (todo: object, done: object): WorkspaceColumnsState => ({
    status: 'ready',
    columns: [
      { id: 'c1', title: 'To Do', ...todo },
      { id: 'c2', title: 'Done', ...done },
    ],
  });
  const render = (state: WorkspaceColumnsState) =>
    act(() =>
      dom.root.render(
        <WorkspaceBoard activeBoard={{ status: 'ready', board: plain, columns: state }} />,
      ),
    );

  render(columns({ deleting: true }, {}));
  expect(button('Delete column To Do').getAttribute('aria-busy')).toBe('true');
  expect(button('Delete column To Do').disabled).toBe(true);
  expect(button('Delete column Done').disabled).toBe(false);
  expect(dom.host.querySelector('[role="alert"]')).toBeNull();

  render(columns({}, { deleteError: 'Could not delete the column. Please try again.' }));
  const [todoColumn, doneColumn] = dom.host.querySelectorAll('.workspace-column');
  expect(todoColumn.querySelector('[role="alert"]')).toBeNull();
  expect(doneColumn.querySelector('[role="alert"]')?.textContent).toBe(
    'Could not delete the column. Please try again.',
  );
  expect(button('Delete column To Do').disabled).toBe(false);
});

describe('focus after a column delete settles', () => {
  type Shown = [id: string, title: string, deleting?: boolean][];
  const show = (columns: Shown, board: { id: string; title: string } = plain) =>
    act(() =>
      dom.root.render(
        <WorkspaceBoard
          activeBoard={{
            status: 'ready',
            board: { ...board, background: 'none' },
            columns: {
              status: 'ready',
              columns: columns.map(([id, title, deleting]) => ({ id, title, deleting })),
            },
          }}
        />,
      ),
    );
  // A busy Delete is disabled; browsers then drop its focus to the page.
  const dropFocus = () => (document.activeElement as HTMLElement | null)?.blur();
  const focused = () =>
    document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent;

  it('gives focus back to Delete after a failed delete, so Enter retries', () => {
    show([['c1', 'To Do']]);
    button('Delete column To Do').focus();
    // jsdom keeps focus on a button that becomes disabled, so drop it first.
    dropFocus();
    show([['c1', 'To Do', true]]);
    show([['c1', 'To Do']]);
    expect(focused()).toBe('Delete column To Do');
  });

  it('waits on an available action while the neighbouring Delete is still busy', () => {
    show([
      ['c1', 'To Do', true],
      ['c2', 'Done', true],
    ]);
    dropFocus();
    show([['c2', 'Done', true]]);
    expect(focused()).toBe('Add another column');
    // The neighbouring delete fails: focus goes back to its Delete, now available again.
    show([['c2', 'Done']]);
    expect(focused()).toBe('Delete column Done');
  });

  it('moves to the nearest Delete that is not busy', () => {
    show([
      ['c1', 'To Do'],
      ['c2', 'Doing', true],
      ['c3', 'Review', true],
      ['c4', 'Done'],
    ]);
    dropFocus();
    show([
      ['c1', 'To Do'],
      ['c3', 'Review', true],
      ['c4', 'Done'],
    ]);
    expect(focused()).toBe('Delete column Done');
  });

  it('leaves focus alone when columns disappear without a delete', () => {
    const other = { id: 'b-other', title: 'Other' };
    show([], other);
    show([['c1', 'To Do']]);
    dropFocus();
    // Back to the empty board, and a refetch without a column, move nothing.
    show([], other);
    expect(document.activeElement).toBe(document.body);
    show([['c1', 'To Do']]);
    show([]);
    expect(document.activeElement).toBe(document.body);
  });

  it('does not carry a pending delete over to another board', () => {
    show([['c1', 'To Do', true]]);
    dropFocus();
    show([['c9', 'Elsewhere']], { id: 'b-other', title: 'Other' });
    expect(document.activeElement).toBe(document.body);
  });
});

it('announces loading columns and offers a retry when they fail', () => {
  act(() =>
    dom.root.render(
      <WorkspaceBoard
        activeBoard={{ status: 'ready', board: plain, columns: { status: 'loading' } }}
      />,
    ),
  );
  expect(dom.host.querySelector('[role="status"]')?.textContent).toContain('Loading columns');
  expect(heading()).toBe('Plain');

  const onRetry = vi.fn();
  act(() =>
    dom.root.render(
      <WorkspaceBoard
        activeBoard={{ status: 'ready', board: plain, columns: { status: 'error', onRetry } }}
      />,
    ),
  );
  expect(dom.host.querySelector('[role="alert"]')?.textContent).toContain('columns');
  expect(dom.host.textContent).not.toContain('Add another column');
  act(() => button('Try again').click());
  expect(onRetry).toHaveBeenCalledOnce();
});

it('announces loading without a stale title', () => {
  act(() => dom.root.render(<WorkspaceBoard activeBoard={{ status: 'loading' }} />));
  expect(dom.host.querySelector('[role="status"]')?.textContent).toContain('Loading board');
  expect(dom.host.querySelector('h1')).toBeNull();
});

it('offers a way back for an unknown board and a retry for failures', () => {
  const onBack = vi.fn();
  act(() => dom.root.render(<WorkspaceBoard activeBoard={{ status: 'not-found', onBack }} />));
  expect(heading()).toBe('Board not found');
  act(() => button('Back to workspace').click());
  expect(onBack).toHaveBeenCalledOnce();

  const onRetry = vi.fn();
  act(() => dom.root.render(<WorkspaceBoard activeBoard={{ status: 'error', onRetry }} />));
  expect(dom.host.querySelector('[role="alert"]')).not.toBeNull();
  act(() => button('Try again').click());
  expect(onRetry).toHaveBeenCalledOnce();
});
