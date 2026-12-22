import type { ReactNode } from 'react';
import { Icon, type Priority } from '../../ui';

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
  moveAction?: ReactNode;
  deleteAction?: ReactNode;
};

export function BoardCard({
  title,
  description,
  priority,
  deadline,
  today,
  moveAction,
  deleteAction,
}: BoardCardProps) {
  const { label, color } = priorityStyles[priority];
  const [year, month, day] = deadline.split('-');

  return (
    <article className="relative w-full min-w-0 overflow-hidden rounded-lg bg-surface-card pt-3.5 pr-5 pb-3.5 pl-6 text-primary">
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

      <div className="mt-3.5 flex flex-wrap items-end justify-between gap-x-2 gap-y-2 border-t border-primary/10 pt-[13px]">
        <dl className="flex min-w-0 flex-wrap gap-x-3.5 gap-y-2">
          <div className="flex flex-col gap-1">
            <dt className="text-[8px] leading-3 tracking-[-0.16px] text-control-muted">Priority</dt>
            <dd className="flex items-center gap-1 text-[10px] leading-[15px] tracking-[-0.2px]">
              <span aria-hidden="true" className={`size-3 shrink-0 rounded-full ${color}`} />
              {label}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-[8px] leading-3 tracking-[-0.16px] text-control-muted">Deadline</dt>
            <dd className="text-[10px] leading-[15px] tracking-[-0.2px]">
              <time dateTime={deadline}>
                {day}/{month}/{year}
              </time>
            </dd>
          </div>
        </dl>

        <div className="ml-auto flex shrink-0 items-start gap-2 text-text-caption">
          {deadline === today && (
            <Icon
              name="bell"
              size={16}
              label="Due today"
              className="text-icon-action-active [html[data-theme=light]_&]:text-icon-action"
            />
          )}
          {moveAction ?? <Icon name="move" size={16} />}
          <Icon name="edit" size={16} />
          {deleteAction ?? <Icon name="trash" size={16} />}
        </div>
      </div>
    </article>
  );
}
