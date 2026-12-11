import { useLayoutEffect, useRef } from 'react';
import { Logo, LogoutButton } from '../../ui';
import type { WorkspaceSidebarProps } from '../workspace-types';
import { WorkspaceBoardList } from './WorkspaceBoardList';
import { WorkspaceCreateBoard } from './WorkspaceCreateBoard';
import { WorkspaceHelpCard } from './WorkspaceHelpCard';

export function WorkspaceSidebar({
  boards,
  status,
  activeBoardId,
  onCreateBoard,
  onSelectBoard,
  onEditBoard,
  onDeleteBoard,
  onRetryBoards,
  onOpenHelp,
  onLogout,
  logoutPending = false,
}: WorkspaceSidebarProps) {
  const navRef = useRef<HTMLElement>(null);
  const shownIds = useRef<string[]>([]);
  const idsKey = status === 'ready' ? boards.map((board) => board.id).join() : '';

  // A deleted board takes its focused Delete button with it. Keep keyboard users in place:
  // focus the board that moved into its row, else the new last one, else Create a new board.
  useLayoutEffect(() => {
    const ids = idsKey ? idsKey.split(',') : [];
    const previous = shownIds.current;
    shownIds.current = ids;
    // Only a pure removal counts; a refetch that brings other boards does not.
    const removedAt = ids.every((id) => previous.includes(id))
      ? previous.findIndex((id) => !ids.includes(id))
      : -1;
    const nav = navRef.current;
    if (removedAt === -1 || !nav || document.activeElement !== document.body) return;
    const rows = nav.querySelectorAll<HTMLButtonElement>('.workspace-board-list li > button[title]');
    const next =
      rows[Math.min(removedAt, rows.length - 1)] ??
      nav.querySelector<HTMLButtonElement>('button[aria-label="Create a new board"]');
    next?.focus();
  }, [idsKey]);

  return (
    <div className="workspace-sidebar flex h-full min-h-0 flex-1 flex-col overflow-y-auto p-5 min-[768px]:p-6">
      <Logo className="shrink-0" />
      <nav ref={navRef} aria-label="My boards" className="mt-[60px] flex min-h-56 flex-1 flex-col">
        <h2 className="m-0 mb-2 text-xs font-normal text-sidebar-label">My boards</h2>
        <WorkspaceCreateBoard onCreateBoard={onCreateBoard} />
        <WorkspaceBoardList
          boards={boards}
          status={status}
          activeBoardId={activeBoardId}
          onSelectBoard={onSelectBoard}
          onEditBoard={onEditBoard}
          onDeleteBoard={onDeleteBoard}
          onRetryBoards={onRetryBoards}
        />
      </nav>
      <div className="workspace-sidebar__footer mt-6 flex shrink-0 flex-col gap-4">
        <WorkspaceHelpCard onOpenHelp={onOpenHelp} />
        <LogoutButton
          className="self-start"
          loading={logoutPending}
          onClick={() => void onLogout()}
        />
      </div>
    </div>
  );
}
