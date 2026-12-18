import { useEffect, useLayoutEffect, useRef } from 'react';
import { Button } from '../../ui';
import type { Card } from '../../../features/cards/queries/card-queries';
import type { WorkspaceColumn as Column, WorkspaceColumnsState } from '../workspace-types';
import { WorkspaceColumn } from './WorkspaceColumn';

interface WorkspaceColumnsProps {
  state: WorkspaceColumnsState;
  onAddColumn: () => void;
  onEditColumn: (column: Column) => void;
  onDeleteColumn: (column: Column) => void;
  onAddCard: (column: Column) => void;
  onEditCard: (column: Column, card: Card) => void;
}

const columnWidth = 'w-[min(335px,calc(100vw-40px))] shrink-0 min-[768px]:w-[334px]';

export function WorkspaceColumns({
  state,
  onAddColumn,
  onEditColumn,
  onDeleteColumn,
  onAddCard,
  onEditCard,
}: WorkspaceColumnsProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const shown = useRef<{ id: string; deleting: boolean }[]>([]);
  // Ids in order, each marked while its delete is in flight (ids are UUIDs: no ',' or '*').
  const shownKey =
    state.status === 'ready'
      ? state.columns.map((column) => column.id + (column.deleting ? '*' : '')).join()
      : '';
  // Where focus waits when the Delete it should go to is busy; it still counts as lost there.
  const standIn = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const forget = (event: FocusEvent) => {
      if (event.target !== standIn.current) standIn.current = null;
    };
    document.addEventListener('focusin', forget);
    return () => document.removeEventListener('focusin', forget);
  }, []);

  // A busy Delete is disabled, so the browser drops its focus to the page, and a deleted
  // column takes its Delete with it. Once a delete settles, bring keyboard users back:
  // to the Delete that failed (Enter retries), or after a removal to the nearest Delete that
  // is not busy, starting at the column that took the removed one's slot, else to
  // Add another column. If the Delete focus belongs on is busy itself, focus waits on that
  // stand-in and moves on once that delete settles too. Only a column whose delete was in
  // flight counts as removed, so a refetch or a board change never moves focus (the parent
  // also remounts this per board).
  useLayoutEffect(() => {
    const now = shownKey
      ? shownKey
          .split(',')
          .map((item) => ({ id: item.replace('*', ''), deleting: item.endsWith('*') }))
      : [];
    const previous = shown.current;
    shown.current = now;
    const row = rowRef.current;
    const focused = document.activeElement;
    const focusLost =
      !focused ||
      focused === document.body ||
      focused === standIn.current ||
      (row?.contains(focused) && focused.matches(':disabled'));
    if (!row || !focusLost) return;
    const deletes = [...row.querySelectorAll<HTMLButtonElement>('.workspace-column__delete')];
    const wasDeleting = new Set(previous.filter((item) => item.deleting).map((item) => item.id));

    const failed = now.findIndex((item) => !item.deleting && wasDeleting.has(item.id));
    if (failed !== -1) {
      deletes[failed]?.focus();
      standIn.current = null;
      return;
    }

    const ids = new Set(now.map((item) => item.id));
    const removedAt = previous.findIndex((item) => item.deleting && !ids.has(item.id));
    if (removedAt === -1) return;
    const slot = previous.slice(0, removedAt).filter((item) => ids.has(item.id)).length;
    const order = now.map((_, index) => index);
    const nearest = [...order.slice(slot), ...order.slice(0, slot).reverse()].find(
      (index) => !now[index].deleting,
    );
    const next =
      (nearest === undefined ? undefined : deletes[nearest]) ??
      row.querySelector<HTMLButtonElement>('.workspace-columns__add');
    next?.focus();
    const own = now[Math.min(slot, now.length - 1)];
    standIn.current = own?.deleting && next ? next : null;
  }, [shownKey]);

  if (state.status === 'loading') {
    return (
      <div role="status" className="flex gap-[34px]">
        <span className="sr-only">Loading columns…</span>
        {[0, 1].map((index) => (
          <span
            key={index}
            aria-hidden="true"
            className={`${columnWidth} h-14 animate-pulse rounded-lg bg-surface-column-heading motion-reduce:animate-none`}
          />
        ))}
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="flex max-w-[480px] flex-col items-start gap-4 py-6">
        <p role="alert" className="m-0 text-[14px] text-text-description">
          Could not load the columns of this board.
        </p>
        <Button variant="secondary" size="small" onClick={state.onRetry}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div ref={rowRef} className="workspace-columns flex h-full w-max items-start gap-[34px]">
      <ol
        aria-label="Columns"
        className="workspace-columns__list m-0 flex h-full list-none items-start gap-[34px] p-0 empty:hidden"
      >
        {state.columns.map((column) => (
          <WorkspaceColumn
            key={column.id}
            column={column}
            onEdit={onEditColumn}
            onDelete={onDeleteColumn}
            onAddCard={onAddCard}
            onEditCard={onEditCard}
          />
        ))}
      </ol>
      {/* Always last on the right, after every column. Same surface as a column header;
          the plus tile inverts it (white on Dark, #161616 on Light, accent on Violet). */}
      <Button
        variant="secondary"
        size="large"
        leadingIcon="boxed-plus"
        className={`workspace-columns__add border-transparent bg-surface-column-heading [--button-icon-ink:var(--surface-column-heading)] [--button-icon-surface:var(--text-primary)] in-data-[theme=violet]:[--button-icon-surface:var(--action-primary)] ${columnWidth}`}
        onClick={onAddColumn}
      >
        Add another column
      </Button>
    </div>
  );
}
