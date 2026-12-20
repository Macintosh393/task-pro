import { useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { EditProfileModal } from '../../features/auth/components/EditProfileModal';
import { useAuth } from '../../features/auth';
import { AddCardModal } from '../../features/cards/components/AddCardModal';
import { CardFilters, type CardPriorityFilter } from '../../features/cards/components/CardFilters';
import { EditCardModal } from '../../features/cards/components/EditCardModal';
import { useUtcToday } from '../../features/cards/hooks/use-utc-today';
import { cardsQueryOptions } from '../../features/cards/queries/card-queries';
import {
  boardIdSchema,
  boardQueryOptions,
  boardsQueryOptions,
  CreateBoardModal,
  EditBoardModal,
  isBoardNotFound,
  useBoardDeletion,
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
  const today = useUtcToday();
  const userId = user?.id ?? '';
  const { boardId } = homeRoute.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [loggingOut, setLoggingOut] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [addingCard, setAddingCard] = useState<{ boardId: string; columnId: string } | null>(null);
  // The card is looked up in its column's list on every render, so Edit card shows the card
  // as the board knows it now and closes by itself if the card or its column disappears.
  const [editingCard, setEditingCard] = useState<{
    boardId: string;
    columnId: string;
    cardId: string;
  } | null>(null);
  const [filterBoardId, setFilterBoardId] = useState(boardId);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<CardPriorityFilter>('all');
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
  // Card modals remember the board in the lower case the server uses (see openBoardId), so an
  // address typed in upper case does not count as leaving the board.
  const routeBoardId = boardId?.toLowerCase();
  if (addingCard !== null && addingCard.boardId !== routeBoardId) setAddingCard(null);
  if (editingCard !== null && editingCard.boardId !== routeBoardId) setEditingCard(null);
  if (filterBoardId !== boardId) {
    setFilterBoardId(boardId);
    setFiltersOpen(false);
    setPriorityFilter('all');
  }

  const boardsQuery = useQuery({ ...boardsQueryOptions(userId), enabled: Boolean(userId) });
  const validBoardId = boardId !== undefined && boardIdSchema.safeParse(boardId).success;
  // UUIDs are case-insensitive and the server answers with lowercase ids. Caching the open
  // board under that same id lets a delete drop it however its address was typed.
  const openBoardId = validBoardId ? boardId.toLowerCase() : '';
  // Keyed by boardId: a late response for a previous selection lands in its own cache entry
  // and never replaces the board the route points at now.
  const boardQuery = useQuery({
    ...boardQueryOptions(queryClient, userId, openBoardId),
    enabled: Boolean(userId) && validBoardId,
  });
  // Fetched alongside the board; a missing board is reported by the board query.
  const columnsQuery = useQuery({
    ...columnsQueryOptions(userId, openBoardId),
    enabled: Boolean(userId) && validBoardId,
  });
  const boardColumns = boardQuery.data ? (columnsQuery.data ?? []) : [];
  const cardQueries = useQueries({
    queries: boardColumns.map((column) => ({
      ...cardsQueryOptions(userId, openBoardId, column.id),
      enabled: Boolean(userId) && validBoardId,
    })),
  });
  // Deleting needs no confirmation; the column stays until the server confirms the delete.
  const columnDeletion = useColumnDeletion(userId, validBoardId ? boardId : '');

  const editingBoard = boardsQuery.data?.find((board) => board.id === editingBoardId) ?? null;
  // Unfiltered: a card hidden by the priority filter after saving still belongs to the form.
  const editedCard =
    (editingCard &&
      cardQueries[
        boardColumns.findIndex((column) => column.id === editingCard.columnId)
      ]?.data?.find((card) => card.id === editingCard.cardId)) ??
    null;

  // Deleting needs no confirmation; the board stays until the server confirms the delete.
  // If it is the open board, the one that takes its place in the list opens instead.
  const boardDeletion = useBoardDeletion(userId, async (deletedId, neighbour) => {
    if (openBoardId !== deletedId.toLowerCase()) return;
    await navigate({
      to: '/home',
      search: neighbour ? { boardId: neighbour.id } : {},
      // The deleted board's address would only lead to "not found" from history.
      replace: true,
    });
  });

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
            columns: boardColumns.map((column, index) => {
              const cardsQuery = cardQueries[index];
              return {
                ...column,
                deleting: columnDeletion.isDeleting(column.id),
                deleteError: columnDeletion.errorFor(column.id),
                cards: cardsQuery.data
                  ? {
                      status: 'ready',
                      cards: cardsQuery.data.filter(
                        (card) => priorityFilter === 'all' || card.priority === priorityFilter,
                      ),
                      today,
                      filtered: priorityFilter !== 'all',
                    }
                  : cardsQuery.isError
                    ? { status: 'error', onRetry: () => void cardsQuery.refetch() }
                    : { status: 'loading' },
              };
            }),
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
        boards={(boardsQuery.data ?? []).map((board) => ({
          ...board,
          deleting: boardDeletion.isDeleting(board.id),
          deleteError: boardDeletion.errorFor(board.id),
        }))}
        boardsStatus={boardsStatus}
        activeBoardId={validBoardId ? openBoardId : (boardId ?? null)}
        activeBoard={activeBoard}
        onCreateBoard={() => setCreating(true)}
        onSelectBoard={(board) => void navigate({ to: '/home', search: { boardId: board.id } })}
        onEditBoard={(board) => setEditingBoardId(board.id)}
        onDeleteBoard={(board) => void boardDeletion.remove(board.id)}
        onRetryBoards={() => void boardsQuery.refetch()}
        onAddColumn={() => {
          if (validBoardId) setAddingColumnTo(openBoardId);
        }}
        onEditColumn={(column) => {
          if (validBoardId) setEditingColumn({ boardId, column });
        }}
        onDeleteColumn={(column) => {
          if (validBoardId) void columnDeletion.remove(column.id);
        }}
        onAddCard={(column) => {
          if (validBoardId) setAddingCard({ boardId: openBoardId, columnId: column.id });
        }}
        onEditCard={(column, card) => {
          if (validBoardId) {
            setEditingCard({ boardId: openBoardId, columnId: column.id, cardId: card.id });
          }
        }}
        onOpenFilters={() => setFiltersOpen(true)}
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
          open={addingColumnTo === openBoardId}
          userId={userId}
          boardId={openBoardId}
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
      {addingCard && addingCard.boardId === openBoardId && (
        <AddCardModal
          key={addingCard.columnId}
          scope={{ userId, ...addingCard }}
          today={today}
          onClose={() => setAddingCard((current) => (current === addingCard ? null : current))}
        />
      )}
      {editingCard && editedCard && editingCard.boardId === openBoardId && (
        <EditCardModal
          key={editedCard.id}
          card={editedCard}
          scope={{ userId, boardId: editingCard.boardId, columnId: editingCard.columnId }}
          today={today}
          onClose={() => setEditingCard((current) => (current === editingCard ? null : current))}
        />
      )}
      {filtersOpen && (
        <CardFilters
          value={priorityFilter}
          onChange={setPriorityFilter}
          onClose={() => setFiltersOpen(false)}
        />
      )}
    </>
  );
}
