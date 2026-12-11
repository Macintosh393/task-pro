import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { EditProfileModal } from '../../features/auth/components/EditProfileModal';
import { useAuth } from '../../features/auth';
import {
  boardIdSchema,
  boardQueryOptions,
  boardsQueryOptions,
  CreateBoardModal,
  EditBoardModal,
  isBoardNotFound,
} from '../../features/boards';
import {
  AddColumnModal,
  columnsQueryOptions,
  EditColumnModal,
  useColumnDeletion,
} from '../../features/columns';
import { WorkspaceView } from '../../components/workspace/WorkspaceView';
import type {
  WorkspaceActiveBoard,
  WorkspaceBoardsStatus,
  WorkspaceColumn,
  WorkspaceColumnsState,
} from '../../components/workspace/workspace-types';

const homeRoute = getRouteApi('/_authenticated/home');

export function HomePage() {
  const { user, logout } = useAuth();
  const userId = user?.id ?? '';
  const { boardId } = homeRoute.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [loggingOut, setLoggingOut] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [creating, setCreating] = useState(false);
  // Only the id: the modal always edits the board as it is in the list now, and closes
  // by itself if that board disappears.
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  // Remembers the board the modal was opened for, so switching boards closes it.
  const [addingColumnTo, setAddingColumnTo] = useState<string | null>(null);
  // Same for Edit column: the column is only edited on the board it was opened from.
  const [editingColumn, setEditingColumn] = useState<{
    boardId: string;
    column: WorkspaceColumn;
  } | null>(null);
  // Leaving the board (a board link, Back or Forward) dismisses its modals for good: coming back
  // through browser history must not reopen a modal the user never confirmed or closed.
  if (addingColumnTo !== null && addingColumnTo !== boardId) setAddingColumnTo(null);
  if (editingColumn !== null && editingColumn.boardId !== boardId) setEditingColumn(null);

  const boardsQuery = useQuery({ ...boardsQueryOptions(userId), enabled: Boolean(userId) });
  const validBoardId = boardId !== undefined && boardIdSchema.safeParse(boardId).success;
  // Keyed by boardId: a late response for a previous selection lands in its own cache entry
  // and never replaces the board the route points at now.
  const boardQuery = useQuery({
    ...boardQueryOptions(queryClient, userId, validBoardId ? boardId : ''),
    enabled: Boolean(userId) && validBoardId,
  });
  // Fetched alongside the board; a missing board is reported by the board query.
  const columnsQuery = useQuery({
    ...columnsQueryOptions(userId, validBoardId ? boardId : ''),
    enabled: Boolean(userId) && validBoardId,
  });
  // Deleting needs no confirmation; the column stays until the server confirms the delete.
  const columnDeletion = useColumnDeletion(userId, validBoardId ? boardId : '');

  const editingBoard = boardsQuery.data?.find((board) => board.id === editingBoardId) ?? null;

  const boardsStatus: WorkspaceBoardsStatus =
    boardsQuery.status === 'pending'
      ? 'loading'
      : boardsQuery.status === 'error'
        ? 'error'
        : 'ready';

  const openWorkspace = () => void navigate({ to: '/home', search: {} });

  let activeBoard: WorkspaceActiveBoard = { status: 'idle' };
  if (boardId !== undefined) {
    if (!validBoardId || (boardQuery.isError && isBoardNotFound(boardQuery.error))) {
      activeBoard = { status: 'not-found', onBack: openWorkspace };
    } else if (boardQuery.data) {
      const columns: WorkspaceColumnsState = columnsQuery.data
        ? {
            status: 'ready',
            columns: columnsQuery.data.map((column) => ({
              ...column,
              deleting: columnDeletion.isDeleting(column.id),
              deleteError: columnDeletion.errorFor(column.id),
            })),
          }
        : columnsQuery.isError
          ? { status: 'error', onRetry: () => void columnsQuery.refetch() }
          : { status: 'loading' };
      activeBoard = {
        status: 'ready',
        board: {
          id: boardQuery.data.id,
          title: boardQuery.data.title,
          background: boardQuery.data.background,
        },
        columns,
      };
    } else if (boardQuery.isError) {
      activeBoard = { status: 'error', onRetry: () => void boardQuery.refetch() };
    } else {
      activeBoard = { status: 'loading' };
    }
  }

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      await navigate({ to: '/', replace: true });
    } catch {
      setLoggingOut(false);
    }
  };

  return (
    <>
      <WorkspaceView
        user={{
          username: user?.username || 'User',
          email: user?.email ?? '',
          avatarUrl: user?.avatarUrl,
        }}
        boards={boardsQuery.data ?? []}
        boardsStatus={boardsStatus}
        activeBoardId={boardId ?? null}
        activeBoard={activeBoard}
        onCreateBoard={() => setCreating(true)}
        onSelectBoard={(board) => void navigate({ to: '/home', search: { boardId: board.id } })}
        onEditBoard={(board) => setEditingBoardId(board.id)}
        onRetryBoards={() => void boardsQuery.refetch()}
        onAddColumn={() => {
          if (validBoardId) setAddingColumnTo(boardId);
        }}
        onEditColumn={(column) => {
          if (validBoardId) setEditingColumn({ boardId, column });
        }}
        onDeleteColumn={(column) => {
          if (validBoardId) void columnDeletion.remove(column.id);
        }}
        onLogout={handleLogout}
        logoutPending={loggingOut}
        onEditProfile={() => setEditingProfile(true)}
      />
      {/* Rendered after WorkspaceView so the drawer closes before the modal opens. */}
      <CreateBoardModal
        open={creating}
        userId={userId}
        onClose={() => setCreating(false)}
        onCreated={(board) => {
          setCreating(false);
          void navigate({ to: '/home', search: { boardId: board.id } });
        }}
      />
      <EditBoardModal
        board={editingBoard}
        userId={userId}
        onClose={() => setEditingBoardId(null)}
        onSaved={() => setEditingBoardId(null)}
      />
      {validBoardId && (
        <AddColumnModal
          open={addingColumnTo === boardId}
          userId={userId}
          boardId={boardId}
          onClose={() => setAddingColumnTo(null)}
          onCreated={() => setAddingColumnTo(null)}
        />
      )}
      {validBoardId && (
        <EditColumnModal
          column={editingColumn?.boardId === boardId ? editingColumn.column : null}
          userId={userId}
          boardId={boardId}
          onClose={() => setEditingColumn(null)}
          onSaved={() => setEditingColumn(null)}
        />
      )}
      {editingProfile && user && (
        <EditProfileModal user={user} onClose={() => setEditingProfile(false)} />
      )}
    </>
  );
}
