import { Button, IconButton } from '../../ui';
import { DeleteCardAction } from '../../../features/cards/components/DeleteCardAction';
import { MoveCardAction } from '../../../features/cards/components/MoveCardAction';
import { BoardCard } from '../cards/BoardCard';
import type { WorkspaceColumn as Column } from '../workspace-types';

interface WorkspaceColumnProps {
  column: Column;
  onEdit: (column: Column) => void;
  onDelete: (column: Column) => void;
  onAddCard: (column: Column) => void;
}

const actionClass = 'size-6 min-h-6';

export function WorkspaceColumn({ column, onEdit, onDelete, onAddCard }: WorkspaceColumnProps) {
  const cards = column.cards;

  return (
    <li className="workspace-column flex max-h-full w-[min(335px,calc(100vw-40px))] shrink-0 flex-col gap-3.5 min-[768px]:w-[334px]">
      <div className="workspace-column__header flex min-h-14 shrink-0 items-center gap-2 rounded-lg bg-surface-column-heading py-2 ps-5 pe-5 text-primary">
        <h2
          title={column.title}
          className="m-0 min-w-0 flex-1 truncate text-sm/normal font-medium tracking-[-0.02em]"
        >
          {column.title}
        </h2>
        <IconButton
          variant="ghost"
          icon="edit"
          iconSize={16}
          aria-label={`Edit column ${column.title}`}
          className={actionClass}
          onClick={() => onEdit(column)}
        />
        <IconButton
          variant="ghost"
          icon="trash"
          iconSize={16}
          aria-label={`Delete column ${column.title}`}
          loading={column.deleting}
          className={`workspace-column__delete ${actionClass}`}
          onClick={() => onDelete(column)}
        />
      </div>
      {column.deleteError && (
        <p
          role="alert"
          className="workspace-column__error m-0 shrink-0 rounded-lg border border-action-danger bg-action-danger/10 p-3 text-xs font-medium wrap-anywhere text-action-danger"
        >
          {column.deleteError}
        </p>
      )}
      <div className="workspace-column__cards -me-4 flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-y-contain pe-1.5 [scrollbar-color:var(--text-caption)_transparent] [scrollbar-gutter:stable] [scrollbar-width:thin] empty:hidden [&>article]:shrink-0">
        {cards?.status === 'loading' && (
          <p role="status" className="text-sm text-text-description">
            Loading cards…
          </p>
        )}
        {cards?.status === 'error' && (
          <div className="flex shrink-0 flex-col items-start gap-2">
            <p role="alert" className="text-sm text-text-description">
              Could not load cards for {column.title}.
            </p>
            <Button variant="secondary" size="small" onClick={cards.onRetry}>
              Try again
            </Button>
          </div>
        )}
        {cards?.status === 'ready' && cards.filtered && cards.cards.length === 0 && (
          <p className="text-sm text-text-description">No cards match this priority.</p>
        )}
        {cards?.status === 'ready' &&
          cards.cards.map((card) => (
            <BoardCard
              key={card.id}
              {...card}
              today={cards.today}
              moveAction={
                cards.destinations && (
                  <MoveCardAction
                    card={card}
                    scope={cards.scope}
                    destinations={cards.destinations}
                  />
                )
              }
              deleteAction={<DeleteCardAction card={card} scope={cards.scope} />}
            />
          ))}
      </div>
      <Button
        size="large"
        fullWidth
        leadingIcon="boxed-plus"
        aria-label={`Add another card to ${column.title}`}
        className="workspace-column__add-card shrink-0"
        onClick={() => onAddCard(column)}
      >
        Add another card
      </Button>
    </li>
  );
}
