import { apiClient } from '../../../lib/api-client';
import type { Column, CreateColumnInput, UpdateColumnInput } from '../types';

const columnsPath = (boardId: string) => `/boards/${encodeURIComponent(boardId)}/columns`;

/** Columns of a board in their stored order (the backend sorts by `position`). */
export const getColumns = async (boardId: string): Promise<Column[]> => {
  const response = await apiClient.get<Column[]>(columnsPath(boardId));
  return response.data;
};

/** Appends a column to the end of the board. */
export const createColumn = async (boardId: string, input: CreateColumnInput): Promise<Column> => {
  const response = await apiClient.post<Column>(columnsPath(boardId), input);
  return response.data;
};

/** Renames a column; its place on the board does not change. */
export const updateColumn = async (
  boardId: string,
  columnId: string,
  input: UpdateColumnInput,
): Promise<Column> => {
  const response = await apiClient.patch<Column>(
    `${columnsPath(boardId)}/${encodeURIComponent(columnId)}`,
    input,
  );
  return response.data;
};

/** Deletes a column together with its cards; the other columns keep their order. */
export const deleteColumn = async (boardId: string, columnId: string): Promise<void> => {
  await apiClient.delete(`${columnsPath(boardId)}/${encodeURIComponent(columnId)}`);
};
