import { useEffect, useId, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { Heading } from '../Heading';
import { IconButton } from '../IconButton';
import { cn } from '../cn';
export type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  initialFocusRef?: RefObject<HTMLElement | null>;
  closeLabel?: string;
  size?: 'default' | 'compact';
  variant?: 'default' | 'compact';
  closeDisabled?: boolean;
  /** A press that starts and ends on the backdrop closes the dialog. On by default. */
  closeOnBackdropClick?: boolean;
};
const sizeStyles = {
  default: 'w-[min(480px,calc(100vw-32px))]',
  compact: 'w-[min(335px,calc(100vw-32px))] min-[768px]:w-[350px]',
};
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  initialFocusRef,
  closeLabel = 'Close dialog',
  size = 'default',
  variant = 'default',
  closeDisabled = false,
  closeOnBackdropClick = true,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // The backdrop is the dialog element itself outside its border box. Only a press that also
  // started there counts, so selecting text in a field and releasing outside keeps the dialog.
  const pressedBackdrop = useRef(false);
  const id = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const previous = document.activeElement;
    dialog.showModal();
    const target = initialFocusRef?.current;
    if (target && dialog.contains(target)) target.focus();
    else dialog.querySelector<HTMLElement>('[data-modal-heading]')?.focus();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open, initialFocusRef]);
  return (
    <dialog
      ref={dialogRef}
      className={cn(
        'ui-modal m-auto box-border max-h-[calc(100dvh-32px)] max-w-none overflow-auto rounded-lg border border-control-border bg-surface-filters p-6 font-ui text-primary backdrop:bg-modal-backdrop [&_:focus-visible]:outline-(length:--focus-ring-width) [&_:focus-visible]:outline-solid [&_:focus-visible]:outline-focus-ring [&_:focus-visible]:outline-offset-(--focus-ring-offset)',
        sizeStyles[size],
        variant === 'compact' &&
          'relative w-[min(400px,calc(100vw-40px))] border-border-filters p-[23px] shadow-[0_4px_8px_color-mix(in_srgb,var(--action-neutral)_5%,transparent)]',
      )}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
      onPointerDown={(event) => {
        // A popover inside (e.g. DatePicker) cancels the press that only dismissed it.
        pressedBackdrop.current = !event.defaultPrevented && isBackdrop(event);
      }}
      onClick={(event) => {
        const pressed = pressedBackdrop.current;
        pressedBackdrop.current = false;
        if (pressed && isBackdrop(event) && closeOnBackdropClick && !closeDisabled) onClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!closeDisabled) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab' || event.defaultPrevented) return;
        const dialog = event.currentTarget;
        const focusable = [
          ...dialog.querySelectorAll<HTMLElement>(
            'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]',
          ),
        ].filter(
          (element) =>
            element.tabIndex >= 0 &&
            !element.matches(':disabled, input[type="hidden"]') &&
            !element.closest('[hidden], [inert]') &&
            getComputedStyle(element).visibility === 'visible' &&
            element.getClientRects().length > 0,
        );
        const first = focusable[0];
        const last = focusable.at(-1);
        const active = document.activeElement;
        if (!first) {
          event.preventDefault();
          dialog.querySelector<HTMLElement>('[data-modal-heading]')?.focus();
        } else if (
          event.shiftKey &&
          (active === first || !focusable.includes(active as HTMLElement))
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      {/* The close glyph sits 14px from the top and right edges (source modal frames); its
          24px target overlaps the padding, so the title only keeps clear of the glyph. */}
      <div className="mb-6 pe-5">
        <Heading
          id={`${id}-title`}
          tabIndex={-1}
          data-modal-heading
          className={variant === 'compact' ? 'leading-normal' : undefined}
        >
          {title}
        </Heading>
      </div>
      <IconButton
        icon="close"
        iconSize={18}
        variant="ghost"
        aria-label={closeLabel}
        onClick={onClose}
        disabled={closeDisabled}
        className="absolute top-2.5 right-2.5 size-6 min-h-6 rounded-md border-0 text-primary disabled:bg-transparent"
      />
      {description && (
        <p
          id={`${id}-description`}
          className="mt-0 mb-4 text-sm/normal text-control-muted wrap-anywhere"
        >
          {description}
        </p>
      )}
      {children}
    </dialog>
  );
}

function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  );
}
