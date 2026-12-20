import type { CSSProperties } from 'react';
import { getBoardBackgroundImage } from './board-backgrounds';
import { WorkspaceColumns } from './board/WorkspaceColumns';
import { WorkspaceEmptyState } from './board/WorkspaceEmptyState';
import { Button, Icon } from '../ui';
import { cn } from '../ui/cn';
import type { WorkspaceActiveBoard, WorkspaceBoardActions } from './workspace-types';

export interface WorkspaceBoardProps extends WorkspaceBoardActions {
  activeBoard?: WorkspaceActiveBoard;
  onOpenFilters?: () => void;
}

const idleBoard: WorkspaceActiveBoard = { status: 'idle' };
const noop = () => {};

// Heading and canvas carry the side padding, so the canvas scrolls edge to edge and a
// column's card scrollbar can sit in that padding instead of widening the canvas.
const sidePadding = 'px-5 min-[768px]:px-8 min-[1440px]:px-6';

function headingFor(activeBoard: WorkspaceActiveBoard) {
  switch (activeBoard.status) {
    case 'ready':
      return activeBoard.board.title;
    case 'not-found':
      return 'Board not found';
    case 'error':
      return 'Board unavailable';
    default:
      return 'Your workspace';
  }
}

export function WorkspaceBoard({
  activeBoard = idleBoard,
  onCreateBoard = noop,
  onAddColumn = noop,
  onEditColumn = noop,
  onDeleteColumn = noop,
  onAddCard = noop,
  onEditCard = noop,
  onOpenFilters,
}: WorkspaceBoardProps) {
  const idle = activeBoard.status === 'idle';
  const image =
    activeBoard.status === 'ready' ? getBoardBackgroundImage(activeBoard.board.background) : null;
  // Dynamic per-board values only; the utilities below pick the viewport-sized asset.
  const backgroundVars = image
    ? ({
        '--board-bg-mobile': `url("${image.mobile}")`,
        '--board-bg-tablet': `url("${image.tablet}")`,
        '--board-bg-desktop': `url("${image.desktop}")`,
      } as CSSProperties)
    : undefined;

  return (
    <section
      className={cn(
        'workspace-board flex h-full min-h-0 min-w-0 flex-col pt-3.5 pb-5 min-[768px]:pt-[26px] min-[768px]:pb-8 min-[1440px]:pt-2.5 min-[1440px]:pb-2',
        image &&
          'bg-(image:--board-bg-mobile) bg-cover bg-center bg-no-repeat min-[768px]:bg-(image:--board-bg-tablet) min-[1440px]:bg-(image:--board-bg-desktop)',
      )}
      style={backgroundVars}
      data-board-background={
        activeBoard.status === 'ready' ? activeBoard.board.background : undefined
      }
      aria-label="Board workspace"
      aria-busy={activeBoard.status === 'loading' || undefined}
    >
      {idle ? (
        // No board yet: the design shows only the prompt; the page keeps its heading for AT.
        <h1 className="sr-only">{headingFor(activeBoard)}</h1>
      ) : (
        <div
          className={cn(
            'workspace-board__heading flex min-w-0 items-start justify-between gap-4 shrink-0 pb-[26px] min-[1440px]:pb-2',
            sidePadding,
          )}
        >
          {activeBoard.status === 'loading' ? (
            <div role="status" className="flex h-6 items-center min-[768px]:h-7">
              <span className="sr-only">Loading board…</span>
              <span
                aria-hidden="true"
                className="h-4 w-40 animate-pulse rounded-md bg-surface-card motion-reduce:animate-none"
              />
            </div>
          ) : (
            <h1
              title={headingFor(activeBoard)}
              className="m-0 min-w-0 truncate text-sm/6 font-medium tracking-[-0.02em] min-[768px]:text-lg/7"
            >
              {headingFor(activeBoard)}
            </h1>
          )}
          <Button
            variant="ghost"
            size="small"
            onClick={onOpenFilters}
            disabled={activeBoard.status !== 'ready' || !onOpenFilters}
            className="-mt-2 shrink-0 gap-2 border-0 px-0 text-primary/80 disabled:bg-transparent disabled:text-primary/80"
          >
            <Icon name="filter" size={16} />
            Filters
          </Button>
        </div>
      )}
      <div
        className={cn(
          // -my-1/py-1 keep the 4px focus ring of controls at the canvas edges (Add another
          // column, the first column header) from being clipped by the scroll container.
          'workspace-canvas -my-1 min-h-0 min-w-0 flex-1 overflow-auto py-1 overscroll-x-contain [scrollbar-color:var(--text-caption)_transparent] focus-visible:outline-(length:--focus-ring-width) focus-visible:outline-solid focus-visible:outline-focus-ring focus-visible:outline-offset-[-2px]',
          sidePadding,
        )}
        tabIndex={0}
        role="region"
        aria-label="Board canvas"
      >
        {idle && <WorkspaceEmptyState onCreateBoard={onCreateBoard} />}
        {activeBoard.status === 'ready' && (
          <WorkspaceColumns
            key={activeBoard.board.id}
            state={activeBoard.columns}
            onAddColumn={onAddColumn}
            onEditColumn={onEditColumn}
            onDeleteColumn={onDeleteColumn}
            onAddCard={onAddCard}
            onEditCard={onEditCard}
          />
        )}
        {activeBoard.status === 'not-found' && (
          <div className="flex max-w-[480px] flex-col items-start gap-4 py-6">
            <p className="m-0 text-[14px] text-text-description">
              This board does not exist or you do not have access to it.
            </p>
            <Button variant="secondary" size="small" onClick={activeBoard.onBack}>
              Back to workspace
            </Button>
          </div>
        )}
        {activeBoard.status === 'error' && (
          <div className="flex max-w-[480px] flex-col items-start gap-4 py-6">
            <p role="alert" className="m-0 text-[14px] text-text-description">
              Could not load this board.
            </p>
            <Button variant="secondary" size="small" onClick={activeBoard.onRetry}>
              Try again
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
