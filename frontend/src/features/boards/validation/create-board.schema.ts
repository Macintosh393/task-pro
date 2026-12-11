import { z } from 'zod';
import { boardBackgrounds, boardIcons } from '../../../components/ui';

/** Title, icon and background of a board; shared by the New board and Edit board forms. */
export const boardSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required')
    .max(255, 'Title must be at most 255 characters'),
  icon: z.enum(boardIcons),
  background: z.enum(boardBackgrounds),
});

export type BoardValues = z.input<typeof boardSchema>;

export const createBoardSchema = boardSchema;
export type CreateBoardValues = BoardValues;

export const createBoardDefaults: CreateBoardValues = {
  title: '',
  icon: boardIcons[0],
  background: 'none',
};

// Accepts any 8-4-4-4-12 hex id; the backend answers 400 for anything else.
export const boardIdSchema = z.guid();
