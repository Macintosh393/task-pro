import { Modal, type Priority } from '../../../components/ui';

export type CardPriorityFilter = Priority | 'all';

const options = {
  all: 'Show all',
  none: 'Without priority',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
} satisfies Record<CardPriorityFilter, string>;

export function CardFilters({
  value,
  onChange,
  onClose,
}: {
  value: CardPriorityFilter;
  onChange: (value: CardPriorityFilter) => void;
  onClose: () => void;
}) {
  return (
    <Modal open title="Filters" size="compact" onClose={onClose}>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Priority</legend>
        {(Object.keys(options) as CardPriorityFilter[]).map((priority) => (
          <label key={priority} className="flex min-h-8 items-center gap-3 text-sm">
            <input
              type="radio"
              name="card-priority-filter"
              className="size-4 accent-action-primary"
              checked={value === priority}
              onChange={() => onChange(priority)}
            />
            {options[priority]}
          </label>
        ))}
      </fieldset>
    </Modal>
  );
}
