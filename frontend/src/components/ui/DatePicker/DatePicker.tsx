import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent } from 'react';
import { Calendar } from '../Calendar';
import { formatDeadline, isIsoDate, utcToday, type IsoDate } from '../Calendar/calendar-dates';
import { useFieldContext, useFieldProps } from '../FormField/field-context';
import { Icon } from '../Icon';
import { cn } from '../cn';
import { focusRing } from '../control-styles';

export type DatePickerProps = {
  /** Chosen day as `YYYY-MM-DD`. */
  value: IsoDate;
  onChange: (value: IsoDate) => void;
  /** Earliest day the calendar offers. A `value` before it is still shown as it is. */
  min?: IsoDate;
  max?: IsoDate;
  /** The day labelled "Today". Defaults to today's date in UTC. */
  today?: IsoDate;
  disabled?: boolean;
  id?: string;
  /** Name of the field when it is not inside a FormField, whose label names it otherwise. */
  'aria-label'?: string;
  'aria-describedby'?: string;
  /** Accessible name of the calendar popup. */
  calendarLabel?: string;
  className?: string;
};

const gap = 4;
const viewportMargin = 8;

/**
 * A text button showing the chosen day ("Today, March 8") that opens a Calendar below it,
 * or above it when there is no room below. The popup is `position: fixed`, so a scrolling
 * container such as Modal does not clip it. Choosing a day, Escape, a click outside or
 * moving focus away close it; Escape and choosing return focus to the button.
 */
export function DatePicker({
  value,
  onChange,
  min,
  max,
  today,
  disabled = false,
  id,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  calendarLabel = 'Choose a date',
  className,
}: DatePickerProps) {
  const generatedId = useId();
  const field = useFieldContext();
  const fieldProps = useFieldProps({ id, 'aria-describedby': ariaDescribedBy });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  if (open && disabled) setOpen(false);

  const shownToday = today ?? utcToday();
  const text = isIsoDate(value) ? formatDeadline(value, shownToday) : 'Choose a date';
  const valueId = `${generatedId}-value`;
  const popupId = `${generatedId}-calendar`;
  const labelledBy = field?.labelId ? `${field.labelId} ${valueId}` : undefined;

  // Placed before the first paint and again whenever the page or a container scrolls or the
  // window resizes, so the popup stays attached to the button.
  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const popup = popupRef.current;
    if (!open || !trigger || !popup) return;
    function place() {
      if (!trigger || !popup) return;
      const anchor = trigger.getBoundingClientRect();
      const { width, height } = popup.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = document.documentElement.clientHeight;
      const below = anchor.bottom + gap;
      const above = anchor.top - gap - height;
      const fitsBelow = below + height <= viewportHeight - viewportMargin;
      const top = fitsBelow || above < viewportMargin ? below : above;
      const maxTop = Math.max(viewportMargin, viewportHeight - viewportMargin - height);
      const maxLeft = Math.max(viewportMargin, viewportWidth - viewportMargin - width);
      popup.style.top = `${Math.min(Math.max(top, viewportMargin), maxTop)}px`;
      popup.style.left = `${Math.min(Math.max(anchor.left, viewportMargin), maxLeft)}px`;
    }
    place();
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!(event.target instanceof Node) || rootRef.current?.contains(event.target)) return;
      setOpen(false);
      // A press on a dialog's own box or backdrop only closes the calendar; marking it lets
      // Modal tell it apart from a press meant to close the dialog.
      if (event.target instanceof HTMLDialogElement) event.preventDefault();
    }
    // Listened on the document, not the popup: while the calendar is open focus can also be on
    // the trigger or on the surrounding dialog, and Escape there must not close that dialog.
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      // Cancelling the key keeps a surrounding native dialog open: only the calendar closes.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('keydown', handleEscape, true);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('keydown', handleEscape, true);
    };
  }, [open]);

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (open && next instanceof Node && !event.currentTarget.contains(next)) setOpen(false);
  }

  return (
    <div ref={rootRef} className={cn('relative flex min-w-0', className)} onBlur={handleBlur}>
      <button
        ref={triggerRef}
        type="button"
        id={fieldProps.id}
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : ariaLabel ? `${ariaLabel}, ${text}` : undefined}
        aria-describedby={fieldProps['aria-describedby']}
        aria-invalid={fieldProps['aria-invalid']}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popupId : undefined}
        disabled={disabled}
        className={cn(
          'inline-flex max-w-full cursor-pointer items-center gap-1 rounded border-0 bg-transparent p-0 font-ui text-sm/[21px] font-medium tracking-[-0.02em] text-icon-action-active',
          // Source #bedbb0 on Light is 1.46:1; the documented AA Light accent (#4f7042) replaces it.
          'in-data-[theme=light]:enabled:not-aria-invalid:text-sidebar-help-accent',
          'aria-invalid:text-text-error disabled:cursor-not-allowed disabled:text-control-disabled-text',
          focusRing,
        )}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span id={valueId} className="truncate">
          {text}
        </span>
        <Icon name="chevron-down" size={18} />
      </button>
      {open && (
        <div
          ref={popupRef}
          id={popupId}
          role="dialog"
          aria-label={calendarLabel}
          // A press on a part of the calendar that takes no focus of its own (e.g. a weekday)
          // focuses the popup, so it does not count as focus moving away; the current day
          // takes that focus over, so the keyboard carries on from the grid.
          tabIndex={-1}
          onFocus={(event) => {
            if (event.target !== event.currentTarget) return;
            event.currentTarget.querySelector<HTMLElement>('[data-date][tabindex="0"]')?.focus();
          }}
          className="fixed z-20 rounded-lg shadow-field"
        >
          <Calendar
            value={value}
            min={min}
            max={max}
            today={shownToday}
            autoFocus
            onChange={(day) => {
              onChange(day);
              setOpen(false);
              triggerRef.current?.focus();
            }}
          />
        </div>
      )}
    </div>
  );
}
