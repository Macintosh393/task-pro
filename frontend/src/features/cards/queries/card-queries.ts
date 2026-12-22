import { queryOptions } from '@tanstack/react-query';
import type { Priority } from '../../../components/ui';
import { apiClient } from '../../../lib/api-client';
import { retryUnlessClientError } from '../../boards/queries/board-queries';
import { columnKeys } from '../../columns/queries/column-queries';

export interface Card {
  id: string;
  title: string;
  description: string;
  priority: Priority;
  deadline: string;
}

export interface CardColumnScope {
  userId: string;
  boardId: string;
  columnId: string;
}

export type CreateCardInput = Omit<Card, 'id'>;

function cardsPath(boardId: string, columnId: string) {
  return `/boards/${encodeURIComponent(boardId)}/columns/${encodeURIComponent(columnId)}/cards`;
}

export function cardsKey({ userId, boardId, columnId }: CardColumnScope) {
  return [...columnKeys.list(userId, boardId), columnId, 'cards'] as const;
}

export async function createCard({ boardId, columnId }: CardColumnScope, input: CreateCardInput) {
  const response = await apiClient.post<Card>(cardsPath(boardId, columnId), input);
  return response.data;
}

export async function deleteCard({ boardId, columnId }: CardColumnScope, cardId: string) {
  await apiClient.delete(`${cardsPath(boardId, columnId)}/${encodeURIComponent(cardId)}`);
}

export async function moveCard(
  { boardId, columnId }: CardColumnScope,
  cardId: string,
  targetColumnId: string,
) {
  await apiClient.patch(`${cardsPath(boardId, columnId)}/${encodeURIComponent(cardId)}/move`, {
    targetColumnId,
  });
}

export function cardsQueryOptions(userId: string, boardId: string, columnId: string) {
  return queryOptions({
    queryKey: cardsKey({ userId, boardId, columnId }),
    queryFn: async ({ signal }) => {
      const response = await apiClient.get<Card[]>(cardsPath(boardId, columnId), { signal });
      return response.data;
    },
    retry: retryUnlessClientError,
  });
}
