import { useRef } from 'react';
import { Modal } from '../../../components/ui';
import { useUpdateColumn } from '../hooks/use-update-column';
import type { Column } from '../types';
import { ColumnTitleForm } from './ColumnTitleForm';

export interface EditColumnModalProps {
  /** The column being renamed; `null` keeps the modal closed. */
  column: Pick<Column, 'id' | 'title'> | null;
  userId: string;
  boardId: string;
  onClose: () => void;
  onSaved: (column: Column) => void;
}

export function EditColumnModal({
  column,
  userId,
  boardId,
  onClose,
  onSaved,
}: EditColumnModalProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  const updateColumn = useUpdateColumn(userId, boardId);
  return (
    <Modal
      open={column !== null}
      onClose={onClose}
      title="Edit column"
      size="compact"
      initialFocusRef={titleRef}
    >
      {column && (
        <ColumnTitleForm
          // A fresh form per column, so it always starts from that column's current title.
          key={column.id}
          initialTitle={column.title}
          submitLabel="Edit"
          errorFallback="Could not rename the column. Please try again."
          titleRef={titleRef}
          save={(input) => updateColumn.mutateAsync({ columnId: column.id, input })}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}
