import { useRef } from 'react';
import { Modal } from '../../../components/ui';
import { useCreateColumn } from '../hooks/use-create-column';
import type { Column } from '../types';
import { createColumnDefaults } from '../validation/create-column.schema';
import { ColumnTitleForm } from './ColumnTitleForm';

export interface AddColumnModalProps {
  open: boolean;
  userId: string;
  boardId: string;
  onClose: () => void;
  onCreated: (column: Column) => void;
}

export function AddColumnModal({ open, userId, boardId, onClose, onCreated }: AddColumnModalProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  const createColumn = useCreateColumn(userId);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add column"
      size="compact"
      initialFocusRef={titleRef}
    >
      {open && (
        <ColumnTitleForm
          initialTitle={createColumnDefaults.title}
          submitLabel="Add"
          errorFallback="Could not add the column. Please try again."
          titleRef={titleRef}
          save={(input) => createColumn.mutateAsync({ boardId, input })}
          onSaved={onCreated}
        />
      )}
    </Modal>
  );
}
