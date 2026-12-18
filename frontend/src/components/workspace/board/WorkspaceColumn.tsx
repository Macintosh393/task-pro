import { Button, IconButton } from '../../ui';
import { BoardCard } from '../cards/BoardCard';
import type { Card } from '../../../features/cards/queries/card-queries';
import type { WorkspaceColumn as Column } from '../workspace-types';

interface WorkspaceColumnProps {
  column: Column;
  onEdit: (column: Column) => void;
  onDelete: (column: Column) => void;
  onAddCard: (column: Column) => void;
  onEditCard: (column: Column, card: Card) => void;
}

const actionClass = 'size-6 min-h-6';

export function WorkspaceColumn({
  column,
  onEdit,
  onDelete,
  onAddCard,
  onEditCard,
}: WorkspaceColumnProps) {
  const cards = column.cards;

  return (
    // --column-width is shared with the cards, so a card is exactly as wide as its column
    // whatever room the scrollbar of the card list takes.
    <li className="workspace-column flex max-h-full w-(--column-width) shrink-0 flex-col gap-3.5 [--column-width:min(335px,calc(100vw-40px))] min-[768px]:[--column-width:334px]">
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
      {/* The list reaches 16px past the column so its scrollbar sits beside the cards. Cards
          keep the column width (never the list width, which depends on the scrollbar), and
          a wider scrollbar than that gap is clipped rather than scrolling the list sideways. */}
      <div className="workspace-column__cards -me-4 flex min-h-0 flex-col gap-2 overflow-x-hidden overflow-y-auto overscroll-y-contain [scrollbar-color:var(--text-caption)_transparent] [scrollbar-gutter:stable] [scrollbar-width:thin] empty:hidden [&>article]:w-(--column-width) [&>article]:shrink-0">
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
              onEdit={() => onEditCard(column, card)}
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
