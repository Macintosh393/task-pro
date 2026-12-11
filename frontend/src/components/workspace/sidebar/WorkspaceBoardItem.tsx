import { useLayoutEffect, useRef } from 'react';
import { Icon, IconButton } from '../../ui';
import { cn } from '../../ui/cn';
import type { WorkspaceBoard } from '../workspace-types';

interface WorkspaceBoardItemProps {
  board: WorkspaceBoard;
  active: boolean;
  onSelect: (board: WorkspaceBoard) => void;
  onEdit: (board: WorkspaceBoard) => void;
  onDelete: (board: WorkspaceBoard) => void;
}

export function WorkspaceBoardItem({
  board,
  active,
  onSelect,
  onEdit,
  onDelete,
}: WorkspaceBoardItemProps) {
  const deleteRef = useRef<HTMLButtonElement>(null);
  // Delete was activated while it had focus, so focus belongs back on it if the delete fails.
  const refocusDelete = useRef(false);
  // A pending Delete is disabled, so the browser drops its focus to the page. Once the
  // failure shows (the error keeps the row's actions visible), give focus back so the
  // keyboard user can retry with Enter, unless focus has moved on meanwhile.
  useLayoutEffect(() => {
    if (board.deleting || !board.deleteError || !refocusDelete.current) return;
    refocusDelete.current = false;
    if (!document.activeElement || document.activeElement === document.body) {
      deleteRef.current?.focus();
    }
  }, [board.deleting, board.deleteError]);

  const actionClass = cn(
    'size-6 min-h-6 text-sidebar-label enabled:hover:text-sidebar focus-visible:outline-focus-ring-sidebar',
    // Collapsed to zero width (the negative margin cancels the row gap) rather than removed
    // with display:none, so the buttons stay focusable: the Edit board modal returns focus
    // to its Edit button when it closes, and focus-within then shows the actions again.
    // A pending or failed delete keeps them shown: the spinner, then Delete to retry.
    !active &&
      !board.deleting &&
      !board.deleteError &&
      '[@media(hover:hover)]:-ms-1 [@media(hover:hover)]:w-0 [@media(hover:hover)]:overflow-hidden [@media(hover:hover)]:border-x-0 [@media(hover:hover)]:opacity-0 group-focus-within/row:ms-0 group-focus-within/row:w-6 group-focus-within/row:border-x group-focus-within/row:opacity-100 group-hover/row:ms-0 group-hover/row:w-6 group-hover/row:border-x group-hover/row:opacity-100',
  );

  return (
    <li
      className={cn(
        'group/row relative flex min-h-12 flex-wrap items-center gap-1 px-5 min-[768px]:px-6',
        active
          ? 'bg-surface-sidebar-selected'
          : 'focus-within:bg-surface-sidebar-hover hover:bg-surface-sidebar-hover',
      )}
    >
      <button
        type="button"
        title={board.title}
        aria-current={active ? 'true' : undefined}
        onClick={() => onSelect(board)}
        className={cn(
          'flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left font-ui text-sm font-medium tracking-[-0.02em]',
          'focus-visible:-outline-offset-2 focus-visible:outline-(length:--focus-ring-width) focus-visible:outline-solid focus-visible:outline-focus-ring-sidebar',
          active
            ? 'text-sidebar'
            : 'text-sidebar-label group-focus-within/row:text-sidebar group-hover/row:text-sidebar',
        )}
      >
        <Icon name={board.icon} size={18} />
        <span className="min-w-0 truncate">{board.title}</span>
      </button>
      <IconButton
        variant="ghost"
        icon="edit"
        iconSize={16}
        aria-label={`Edit ${board.title}`}
        className={actionClass}
        onClick={() => onEdit(board)}
      />
      <IconButton
        ref={deleteRef}
        variant="ghost"
        icon="trash"
        iconSize={16}
        aria-label={`Delete ${board.title}`}
        loading={board.deleting}
        className={actionClass}
        onClick={(event) => {
          refocusDelete.current = document.activeElement === event.currentTarget;
          onDelete(board);
        }}
      />
      {board.deleteError && (
        <p
          role="alert"
          className="workspace-board-item__error m-0 mb-3 basis-full rounded-lg border border-action-danger bg-surface-sidebar-help p-2 text-xs font-medium wrap-anywhere text-sidebar-help"
        >
          {board.deleteError}
        </p>
      )}
      {active && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 right-0 w-1 rounded-l-sm bg-sidebar-active-indicator"
        />
      )}
    </li>
  );
}
