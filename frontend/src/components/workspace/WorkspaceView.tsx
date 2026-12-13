import { AppShell } from './AppShell';
import { WorkspaceHeader } from './WorkspaceHeader';
import { WorkspaceSidebar } from './sidebar/WorkspaceSidebar';
import { WorkspaceBoard } from './WorkspaceBoard';
import type {
  WorkspaceActiveBoard,
  WorkspaceBoard as Board,
  WorkspaceViewProps,
} from './workspace-types';

const noop = () => {};
const noBoards: readonly Board[] = [];
const idleBoard: WorkspaceActiveBoard = { status: 'idle' };

export function WorkspaceView({
  user,
  boards = noBoards,
  boardsStatus = 'ready',
  activeBoardId,
  activeBoard = idleBoard,
  onCreateBoard = noop,
  onSelectBoard = noop,
  onEditBoard = noop,
  onDeleteBoard = noop,
  onRetryBoards = noop,
  onOpenHelp = noop,
  onLogout = noop,
  logoutPending,
  onAddColumn,
  onEditColumn,
  onDeleteColumn,
  onAddCard,
  onEditProfile,
  onOpenFilters,
}: WorkspaceViewProps) {
  return (
    <AppShell
      header={({ menuButtonProps }) => (
        <WorkspaceHeader
          user={user}
          menuButtonProps={menuButtonProps}
          onEditProfile={onEditProfile}
        />
      )}
      sidebar={({ closeNavigation }) => (
        <WorkspaceSidebar
          boards={boards}
          status={boardsStatus}
          activeBoardId={activeBoardId}
          onCreateBoard={() => {
            // On mobile/tablet the drawer gives way to the create modal.
            closeNavigation();
            onCreateBoard();
          }}
          onSelectBoard={(board) => {
            onSelectBoard(board);
            closeNavigation();
          }}
          onEditBoard={(board) => {
            // Like Create, the drawer gives way to the Edit board modal.
            closeNavigation();
            onEditBoard(board);
          }}
          onDeleteBoard={onDeleteBoard}
          onRetryBoards={onRetryBoards}
          onOpenHelp={() => {
            // Like Create, the drawer gives way to the Need help modal.
            closeNavigation();
            onOpenHelp();
          }}
          onLogout={onLogout}
          logoutPending={logoutPending}
        />
      )}
    >
      <WorkspaceBoard
        activeBoard={activeBoard}
        onCreateBoard={onCreateBoard}
        onAddColumn={onAddColumn}
        onEditColumn={onEditColumn}
        onDeleteColumn={onDeleteColumn}
        onAddCard={onAddCard}
        onOpenFilters={onOpenFilters}
      />
    </AppShell>
  );
}
