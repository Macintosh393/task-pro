import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { IconButton } from '../IconButton';
import { cn } from '../cn';
import { focusRing } from '../control-styles';
import {
  addDays,
  addMonths,
  clampDate,
  endOfMonth,
  formatFullDate,
  formatMonth,
  monthWeeks,
  startOfMonth,
  isIsoDate,
  weekdayIndex,
  type IsoDate,
} from './calendar-dates';

const weekdays = [
  ['Mo', 'Monday'],
  ['Tu', 'Tuesday'],
  ['We', 'Wednesday'],
  ['Th', 'Thursday'],
  ['Fr', 'Friday'],
  ['Sa', 'Saturday'],
  ['Su', 'Sunday'],
] as const;

export type CalendarProps = {
  /** Selected day as `YYYY-MM-DD`; the calendar opens on its month. */
  value?: IsoDate;
  onChange: (value: IsoDate) => void;
  /** Earliest day that can be chosen; earlier days are shown but disabled. */
  min?: IsoDate;
  /** Latest day that can be chosen; later days are shown but disabled. */
  max?: IsoDate;
  /** Marked with `aria-current="date"`; the month shown when there is no `value`. */
  today?: IsoDate;
  /** Moves focus to the selected (or first available) day when the calendar mounts. */
  autoFocus?: boolean;
  /** Keys the calendar does not handle itself, e.g. Escape for a popover to close on. */
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  className?: string;
};

/**
 * Month grid with Monday-first weeks. Arrow keys move by day and week, Home/End to the
 * week's ends, PageUp/PageDown by month (with Shift by year); Enter or Space chooses.
 * Only one day is in the Tab order, so Tab leaves the grid instead of walking every day.
 */
export function Calendar({
  value,
  onChange,
  min,
  max,
  today,
  autoFocus = false,
  onKeyDown,
  className,
}: CalendarProps) {
  const id = useId();
  const gridRef = useRef<HTMLDivElement>(null);
  // Anything but a real YYYY-MM-DD date is ignored, so a half-typed or malformed value
  // shows today's (or the first allowed) month instead of breaking the grid.
  const shownDate = [value, today, min].find(isIsoDate);
  const [active, setActive] = useState(() => (shownDate ? clampDate(shownDate, min, max) : ''));
  // Set by keyboard moves (and autoFocus), so focus follows the active day only when the
  // user is driving the grid, never on a re-render or a click on the month arrows.
  const moveFocus = useRef(autoFocus);

  // A new value from outside (e.g. a reset) shows its month.
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    if (isIsoDate(value)) setActive(clampDate(value, min, max));
  }

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${active}"]`)?.focus();
  }, [active]);

  if (!active) return null;

  const weeks = monthWeeks(active);
  const month = active.slice(0, 7);
  const canGoBack = !min || startOfMonth(active) > min;
  const canGoForward = !max || endOfMonth(active) < max;

  function showMonth(months: number) {
    const next = clampDate(addMonths(active, months), min, max);
    // The arrow that was pressed turns disabled at the first or last month and would drop
    // focus to the page; the day the calendar moved to takes it instead.
    const atEdge = months < 0 ? min && startOfMonth(next) <= min : max && endOfMonth(next) >= max;
    if (atEdge) moveFocus.current = true;
    setActive(next);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, () => IsoDate> = {
      ArrowLeft: () => addDays(active, -1),
      ArrowRight: () => addDays(active, 1),
      ArrowUp: () => addDays(active, -7),
      ArrowDown: () => addDays(active, 7),
      Home: () => addDays(active, -weekdayIndex(active)),
      End: () => addDays(active, 6 - weekdayIndex(active)),
      PageUp: () => addMonths(active, event.shiftKey ? -12 : -1),
      PageDown: () => addMonths(active, event.shiftKey ? 12 : 1),
    };
    const move = moves[event.key];
    if (!move || !(event.target instanceof HTMLButtonElement) || !event.target.dataset.date) {
      onKeyDown?.(event);
      return;
    }
    event.preventDefault();
    moveFocus.current = true;
    setActive(clampDate(move(), min, max));
  }

  return (
    <div
      className={cn(
        'box-border w-[233px] rounded-lg border border-field-accent bg-surface-filters p-[17px] font-ui text-primary',
        className,
      )}
      onKeyDown={handleKeyDown}
    >
      <div className="flex items-center justify-between gap-2">
        <IconButton
          icon="chevron-left"
          iconSize={18}
          variant="ghost"
          aria-label="Previous month"
          className="-m-1 size-[26px] min-h-[26px] border-0 text-primary disabled:bg-transparent disabled:text-primary/20"
          disabled={!canGoBack}
          onClick={() => showMonth(-1)}
        />
        <h3
          id={`${id}-month`}
          aria-live="polite"
          className="m-0 text-base/[1.5] font-medium tracking-[-0.02em]"
        >
          {formatMonth(active)}
        </h3>
        <IconButton
          icon="chevron-right"
          iconSize={18}
          variant="ghost"
          aria-label="Next month"
          className="-m-1 size-[26px] min-h-[26px] border-0 text-primary disabled:bg-transparent disabled:text-primary/20"
          disabled={!canGoForward}
          onClick={() => showMonth(1)}
        />
      </div>
      <div aria-hidden="true" className="-mx-[17px] my-3.5 h-px bg-border-subtle" />
      <div
        ref={gridRef}
        role="grid"
        aria-labelledby={`${id}-month`}
        className="flex flex-col gap-1"
      >
        <div role="row" className="grid grid-cols-7">
          {weekdays.map(([short, full]) => (
            <span
              key={short}
              role="columnheader"
              aria-label={full}
              className="grid h-6 place-items-center text-sm font-medium tracking-[-0.02em] text-control-muted"
            >
              {short}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]} role="row" className="grid grid-cols-7">
            {week.map((day) => {
              const inMonth = day.slice(0, 7) === month;
              const selected = day === value;
              const disabled = (min !== undefined && day < min) || (max !== undefined && day > max);
              return (
                <span
                  key={day}
                  role="gridcell"
                  aria-selected={inMonth ? selected : undefined}
                  className="grid h-6 place-items-center"
                >
                  {inMonth ? (
                    <button
                      type="button"
                      data-date={day}
                      tabIndex={day === active ? 0 : -1}
                      aria-label={formatFullDate(day)}
                      aria-current={day === today ? 'date' : undefined}
                      disabled={disabled}
                      className={cn(
                        'grid size-6 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 font-ui text-sm/none tracking-[-0.02em] text-primary enabled:hover:bg-primary/10',
                        'disabled:cursor-not-allowed disabled:text-primary/20',
                        selected &&
                          'bg-action-primary text-action-on-primary enabled:hover:bg-action-hover disabled:text-action-on-primary/60',
                        focusRing,
                      )}
                      onClick={() => onChange(day)}
                    >
                      {Number(day.slice(8))}
                    </button>
                  ) : (
                    // Days of the neighbouring months are shown dimmed, as in the source, but
                    // never chosen: a disabled, hidden button keeps them out of the Tab order
                    // and of the accessibility tree.
                    <button
                      type="button"
                      disabled
                      tabIndex={-1}
                      aria-hidden="true"
                      className="grid size-6 place-items-center border-0 bg-transparent p-0 font-ui text-sm/none tracking-[-0.02em] text-primary/20"
                    >
                      {Number(day.slice(8))}
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
