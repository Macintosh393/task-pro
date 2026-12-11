import type { BoardBackground, BoardIcon } from '../../../components/ui';

export interface Board {
  id: string;
  title: string;
  icon: BoardIcon;
  background: BoardBackground;
  createdAt: string;
  updatedAt: string;
}

/** What the New board and Edit board forms send: every editable field. */
export interface BoardInput {
  title: string;
  icon: BoardIcon;
  background: BoardBackground;
}

export type CreateBoardInput = BoardInput;
/** Only the sent fields change; the Edit board form sends just the ones the user changed. */
export type UpdateBoardInput = Partial<BoardInput>;
