import { CreateColumnDto } from './create-column.dto.js';

/**
 * Renaming takes the same title rules as creation: trimmed, non-empty, at most 255 code
 * points, no null characters. The title stays required, since it is the only field.
 */
export class UpdateColumnDto extends CreateColumnDto {}
