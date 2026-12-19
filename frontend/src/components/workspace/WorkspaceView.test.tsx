// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setupDomTest } from '../../test/setupDomTest';
import { StaticThemeProvider } from '../../test/StaticThemeProvider';
import { WorkspaceView } from './WorkspaceView';

const dom = setupDomTest({ wrapper: StaticThemeProvider });

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it('closes the drawer after a board is selected and keeps selection in the container', () => {
  const onSelectBoard = vi.fn();
  const board = { id: 'a', title: 'Project office', icon: 'project' as const };
  act(() =>
    dom.root.render(
      <WorkspaceView
        user={{ username: 'User', email: 'user@example.test' }}
        boards={[board]}
        activeBoardId="a"
        onSelectBoard={onSelectBoard}
      />,
    ),
  );
  const menu = dom.host.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')!;
  act(() => menu.click());
  expect(menu.getAttribute('aria-expanded')).toBe('true');
  const dialog = dom.host.querySelector('dialog')!;
  expect(dialog.hasAttribute('open')).toBe(true);
  act(() => dialog.querySelector<HTMLButtonElement>('button[aria-current="true"]')!.click());
  expect(onSelectBoard).toHaveBeenCalledExactlyOnceWith(board);
  expect(menu.getAttribute('aria-expanded')).toBe('false');
  expect(dialog.hasAttribute('open')).toBe(false);
});

it('keeps the drawer open when delete is used', () => {
  const board = { id: 'a', title: 'Project office', icon: 'project' as const };
  act(() =>
    dom.root.render(
      <WorkspaceView user={{ username: 'User', email: 'user@example.test' }} boards={[board]} />,
    ),
  );
  const menu = dom.host.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')!;
  act(() => menu.click());
  const dialog = dom.host.querySelector('dialog')!;
  act(() => dialog.querySelector<HTMLButtonElement>('button[aria-label^="Delete"]')!.click());
  expect(menu.getAttribute('aria-expanded')).toBe('true');
});

it('closes the drawer before asking the container to open the edit modal', () => {
  const onEditBoard = vi.fn();
  const onSelectBoard = vi.fn();
  const board = { id: 'a', title: 'Project office', icon: 'project' as const };
  act(() =>
    dom.root.render(
      <WorkspaceView
        user={{ username: 'User', email: 'user@example.test' }}
        boards={[board]}
        onEditBoard={onEditBoard}
        onSelectBoard={onSelectBoard}
      />,
    ),
  );
  const menu = dom.host.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')!;
  act(() => menu.click());
  const dialog = dom.host.querySelector('dialog')!;
  act(() =>
    dialog.querySelector<HTMLButtonElement>('button[aria-label="Edit Project office"]')!.click(),
  );
  expect(onEditBoard).toHaveBeenCalledExactlyOnceWith(board);
  expect(onSelectBoard).not.toHaveBeenCalled();
  expect(menu.getAttribute('aria-expanded')).toBe('false');
  expect(dialog.hasAttribute('open')).toBe(false);
});

it('closes the drawer before asking the container to open the create modal', () => {
  const onCreateBoard = vi.fn();
  act(() =>
    dom.root.render(
      <WorkspaceView
        user={{ username: 'User', email: 'user@example.test' }}
        onCreateBoard={onCreateBoard}
      />,
    ),
  );
  const menu = dom.host.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')!;
  act(() => menu.click());
  const dialog = dom.host.querySelector('dialog')!;
  act(() =>
    dialog.querySelector<HTMLButtonElement>('button[aria-label="Create a new board"]')!.click(),
  );
  expect(onCreateBoard).toHaveBeenCalledOnce();
  expect(menu.getAttribute('aria-expanded')).toBe('false');
  expect(dialog.hasAttribute('open')).toBe(false);
});

it('closes the drawer before asking the container to open the Need help modal', () => {
  const onOpenHelp = vi.fn();
  act(() =>
    dom.root.render(
      <WorkspaceView
        user={{ username: 'User', email: 'user@example.test' }}
        onOpenHelp={onOpenHelp}
      />,
    ),
  );
  const menu = dom.host.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')!;
  act(() => menu.click());
  const dialog = dom.host.querySelector('dialog')!;
  const help = [...dialog.querySelectorAll('button')].find(
    (button) => button.textContent === 'Need help?',
  )!;
  act(() => help.click());
  expect(onOpenHelp).toHaveBeenCalledOnce();
  expect(menu.getAttribute('aria-expanded')).toBe('false');
  expect(dialog.hasAttribute('open')).toBe(false);
});

it('keeps sidebar selection and board header in sync with controlled data', () => {
  const boards = [
    { id: 'a', title: 'Project office', icon: 'project' as const },
    { id: 'b', title: 'Second project', icon: 'puzzle' as const },
  ];
  const filters = vi.fn();
  const render = (activeBoardId: string | null) => {
    act(() =>
      dom.root.render(
        <WorkspaceView
          user={{ username: 'User', email: 'user@example.test' }}
          boards={boards}
          activeBoardId={activeBoardId}
          activeBoard={
            boards.find((board) => board.id === activeBoardId)
              ? {
                  status: 'ready',
                  board: {
                    id: activeBoardId!,
                    title: boards.find((board) => board.id === activeBoardId)!.title,
                    background: 'none',
                  },
                  columns: { status: 'ready', columns: [] },
                }
              : { status: 'idle' }
          }
          onOpenFilters={filters}
        />,
      ),
    );
  };
  render('a');
  expect(dom.host.querySelector('h1')?.textContent).toBe('Project office');
  expect(dom.host.querySelector('[aria-current="true"]')?.textContent).toBe('Project office');
  render('b');
  expect(dom.host.querySelector('h1')?.textContent).toBe('Second project');
  expect(dom.host.querySelector('[aria-current="true"]')?.textContent).toBe('Second project');
  const filterButton = dom.host.querySelector<HTMLButtonElement>(
    '.workspace-board__heading button',
  )!;
  act(() => filterButton.click());
  expect(filters).toHaveBeenCalledOnce();
  render('missing');
  expect(dom.host.querySelector('h1')?.textContent).toBe('Your workspace');
  expect(dom.host.querySelector('[aria-current="true"]')).toBeNull();
  expect(dom.host.querySelector('.workspace-board__heading')).toBeNull();
});
