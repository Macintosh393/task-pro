import type { BoardBackground, BoardIcon } from '../ui';
import type { Card, CardColumnScope } from '../../features/cards/queries/card-queries';

export interface WorkspaceUser {
  username: string;
  email: string;
  avatarUrl?: string | null;
}

export interface WorkspaceBoard {
  id: string;
  title: string;
  icon: BoardIcon;
  /** A delete request for this board is in flight. */
  deleting?: boolean;
  /** Why the last delete of this board failed; the board stays in the list. */
  deleteError?: string;
}

export type WorkspaceBoardsStatus = 'loading' | 'ready' | 'error';

type WorkspaceCardsState =
  | { status: 'loading' }
  | { status: 'error'; onRetry: () => void }
  | {
      status: 'ready';
      cards: readonly Card[];
      today: string;
      scope: CardColumnScope;
      destinations?: readonly Pick<WorkspaceColumn, 'id' | 'title'>[];
      filtered: boolean;
    };

export interface WorkspaceColumn {
  id: string;
  title: string;
  cards?: WorkspaceCardsState;
  /** A delete request for this column is in flight. */
  deleting?: boolean;
  /** Why the last delete of this column failed; the column stays on the board. */
  deleteError?: string;
}

/** Columns of the active board, already in their stored order. */
export type WorkspaceColumnsState =
  | { status: 'loading' }
  | { status: 'error'; onRetry: () => void }
  | { status: 'ready'; columns: readonly WorkspaceColumn[] };

export interface WorkspaceBoardActions {
  onCreateBoard?: () => void;
  onAddColumn?: () => void;
  onEditColumn?: (column: WorkspaceColumn) => void;
  onDeleteColumn?: (column: WorkspaceColumn) => void;
  onAddCard?: (column: WorkspaceColumn) => void;
}

/** What the board area shows; title and background always come from the active board. */
export type WorkspaceActiveBoard =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'not-found'; onBack: () => void }
  | { status: 'error'; onRetry: () => void }
  | {
      status: 'ready';
      /** `id` scopes per-board UI state, such as focus after a column delete. */
      board: { id: string; title: string; background: BoardBackground };
      columns: WorkspaceColumnsState;
    };

export interface WorkspaceSidebarProps {
  boards: readonly WorkspaceBoard[];
  status: WorkspaceBoardsStatus;
  activeBoardId?: string | null;
  onCreateBoard: () => void;
  onSelectBoard: (board: WorkspaceBoard) => void;
  onEditBoard: (board: WorkspaceBoard) => void;
  onDeleteBoard: (board: WorkspaceBoard) => void;
  onRetryBoards: () => void;
  onOpenHelp: () => void;
  onLogout: () => void | Promise<void>;
  logoutPending?: boolean;
}

export interface WorkspaceViewProps extends Omit<WorkspaceBoardActions, 'onCreateBoard'> {
  user: WorkspaceUser;
  boards?: readonly WorkspaceBoard[];
  boardsStatus?: WorkspaceBoardsStatus;
  activeBoardId?: string | null;
  activeBoard?: WorkspaceActiveBoard;
  onCreateBoard?: () => void;
  onSelectBoard?: (board: WorkspaceBoard) => void;
  onEditBoard?: (board: WorkspaceBoard) => void;
  onDeleteBoard?: (board: WorkspaceBoard) => void;
  onRetryBoards?: () => void;
  onOpenHelp?: () => void;
  onLogout?: () => void | Promise<void>;
  logoutPending?: boolean;
  onEditProfile?: () => void;
  onOpenFilters?: () => void;
}
