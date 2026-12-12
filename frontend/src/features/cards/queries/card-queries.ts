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

export function cardsQueryOptions(userId: string, boardId: string, columnId: string) {
  return queryOptions({
    queryKey: [...columnKeys.list(userId, boardId), columnId, 'cards'],
    queryFn: async ({ signal }) => {
      const path = `/boards/${encodeURIComponent(boardId)}/columns/${encodeURIComponent(columnId)}/cards`;
      const response = await apiClient.get<Card[]>(path, { signal });
      return response.data;
    },
    retry: retryUnlessClientError,
  });
}
