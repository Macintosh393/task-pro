import { Icon, IconButton, type Priority } from '../../ui';

const priorityStyles = {
  none: { label: 'Without priority', color: 'bg-priority-none' },
  low: { label: 'Low', color: 'bg-priority-low' },
  medium: { label: 'Medium', color: 'bg-priority-medium' },
  high: { label: 'High', color: 'bg-priority-high' },
} satisfies Record<Priority, { label: string; color: string }>;

type BoardCardProps = {
  title: string;
  description: string;
  priority: Priority;
  deadline: string;
  today: string;
  /** Opens Edit card; without it the edit glyph is only decorative. */
  onEdit?: () => void;
};

export function BoardCard({
  title,
  description,
  priority,
  deadline,
  today,
  onEdit,
}: BoardCardProps) {
  const { label, color } = priorityStyles[priority];
  const [year, month, day] = deadline.split('-');

  return (
    // Source frame 334×154: the height is fixed, so neither long text nor the bell can change it.
    <article className="relative box-border h-[154px] w-full min-w-0 shrink-0 overflow-hidden rounded-lg bg-surface-card pt-3.5 pr-5 pb-3.5 pl-6 text-primary">
      <div aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${color}`} />

      <h3
        className="truncate text-sm leading-[21px] font-semibold tracking-[-0.28px]"
        title={title}
      >
        {title}
      </h3>
      <p
        className="mt-2 h-[38px] text-xs leading-4 tracking-[-0.24px] wrap-anywhere text-text-description"
        title={description}
      >
        <span className="line-clamp-2">{description}</span>
      </p>

      {/* One row at every width: the priority label gives way first, so the footer never
          wraps onto a second line and pushes the card past its height. */}
      <div className="mt-3.5 flex items-end justify-between gap-2 border-t border-primary/10 pt-[13px]">
        <dl className="flex min-w-0 gap-3.5">
          <div className="flex min-w-0 flex-col gap-1">
            <dt className="text-[8px] leading-3 tracking-[-0.16px] text-control-muted">Priority</dt>
            <dd className="flex min-w-0 items-center gap-1 text-[10px] leading-[15px] tracking-[-0.2px]">
              <span aria-hidden="true" className={`size-3 shrink-0 rounded-full ${color}`} />
              <span className="truncate">{label}</span>
            </dd>
          </div>
          <div className="flex shrink-0 flex-col gap-1">
            <dt className="text-[8px] leading-3 tracking-[-0.16px] text-control-muted">Deadline</dt>
            <dd className="text-[10px] leading-[15px] tracking-[-0.2px]">
              <time dateTime={deadline}>
                {day}/{month}/{year}
              </time>
            </dd>
          </div>
        </dl>

        <div className="ml-auto flex shrink-0 items-center gap-2 text-text-caption">
          {deadline === today && (
            <Icon
              name="bell"
              size={16}
              label="Due today"
              className="text-icon-action-active [html[data-theme=light]_&]:text-icon-action"
            />
          )}
          <Icon name="move" size={16} />
          {onEdit ? (
            // 24px target around the 16px glyph; the negative margin keeps the 8px rhythm.
            <IconButton
              variant="ghost"
              icon="edit"
              iconSize={16}
              aria-label={`Edit card ${title}`}
              className="-m-1 size-6 min-h-6 rounded-md border-0 text-text-caption enabled:hover:text-icon-action-active"
              onClick={onEdit}
            />
          ) : (
            <Icon name="edit" size={16} />
          )}
          <Icon name="trash" size={16} />
        </div>
      </div>
    </article>
  );
}
