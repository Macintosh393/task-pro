import { z } from 'zod';
import { isIsoDate } from '../../../components/ui';

const titleMessage = 'Enter a title between 1 and 255 characters.';
const descriptionMessage = 'Enter a description.';
const deadlineMessage = 'Choose today or a later date.';

export interface CardSchemaOptions {
  /** Today's date in UTC, the earliest deadline the API accepts. */
  today: string;
  /**
   * A deadline that may stay even though it is before `today`: the stored deadline of the
   * card being edited. The API keeps an overdue deadline that is not changed.
   */
  keptDeadline?: string;
}

/**
 * Title, description, priority and deadline of a card; shared by Add card and Edit card.
 * The rules mirror the cards API: trimmed text, a title of at most 255 code points (as
 * PostgreSQL counts them), no null characters, and a deadline from today (UTC) on.
 */
export function cardSchema({ today, keptDeadline }: CardSchemaOptions) {
  return z.object({
    title: z
      .string()
      .trim()
      .min(1, titleMessage)
      .refine((title) => Array.from(title).length <= 255 && !title.includes('\0'), titleMessage),
    description: z
      .string()
      .trim()
      .min(1, descriptionMessage)
      .refine((description) => !description.includes('\0'), descriptionMessage),
    priority: z.enum(['none', 'low', 'medium', 'high']),
    deadline: z
      .string()
      .refine(isIsoDate, deadlineMessage)
      .refine((deadline) => deadline >= today || deadline === keptDeadline, deadlineMessage),
  });
}

export type CardValues = z.input<ReturnType<typeof cardSchema>>;
