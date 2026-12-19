import { useEffect, useId, useRef, useState } from 'react';
import { THEMES, useTheme } from '../../features/theme';
import { Button, IconButton } from '../ui';

export function ThemePicker() {
  const { theme, setTheme, error, clearError } = useTheme();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  // The error has no timeout, so it must be dismissible: Escape (unless something else already used it or a
  // modal dialog/drawer is open, whose own Escape must not also clear it) or a press outside it, which also
  // keeps the controls under the overlay (such as Filters) reachable.
  useEffect(() => {
    if (!error) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || open || event.defaultPrevented) return;
      if (document.querySelector('dialog[open]')) return;
      clearError();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!alert.current?.contains(event.target as Node)) clearError();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [error, open, clearError]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      ref={container}
      className="shrink-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <div className="relative">
        <Button
          ref={trigger}
          variant="ghost"
          size="small"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              if (open) menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
              else setOpen(true);
            }
          }}
          className="gap-1 border-0 px-0 text-primary/80 enabled:hover:text-primary"
        >
          Theme
          <span
            aria-hidden="true"
            className="size-4 bg-current [mask-image:url(/src/assets/workspace/chevron-down.svg)] [mask-position:center] [mask-size:contain] [mask-repeat:no-repeat]"
          />
        </Button>
        {open && (
          <div
            ref={menu}
            id={id}
            role="menu"
            aria-label="Theme"
            className="absolute top-full right-0 z-20 w-[100px] rounded-lg border border-field-accent bg-surface-filters px-4 py-[15px] shadow-field [html[data-theme=violet]_&]:border-avatar-surface"
            onKeyDown={(event) => {
              if (event.key === 'Tab') {
                if (event.shiftKey) event.preventDefault();
                close();
                return;
              }
              const items = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>('button'),
              );
              const index = items.indexOf(document.activeElement as HTMLButtonElement);
              let next: number;
              if (event.key === 'ArrowDown') next = (index + 1) % items.length;
              else if (event.key === 'ArrowUp') next = (index + items.length - 1) % items.length;
              else if (event.key === 'Home') next = 0;
              else if (event.key === 'End') next = items.length - 1;
              else return;
              event.preventDefault();
              items[next]?.focus();
            }}
          >
            {THEMES.map((value) => (
              <Button
                key={value}
                variant="ghost"
                size="small"
                role="menuitemradio"
                aria-checked={theme === value}
                tabIndex={theme === value ? 0 : -1}
                className="min-h-[25px] w-full justify-start rounded-sm border-0 p-0 leading-[21px] font-normal aria-checked:text-icon-action-active aria-checked:underline aria-checked:decoration-2 aria-checked:underline-offset-4 [html[data-theme=light]_&]:aria-checked:text-primary"
                onClick={() => {
                  setTheme(value);
                  close();
                }}
              >
                {value[0].toUpperCase() + value.slice(1)}
              </Button>
            ))}
          </div>
        )}
      </div>
      {error && (
        <div
          ref={alert}
          role="alert"
          // Mounted while the menu is open too (visually hidden), so closing the menu does not announce it again.
          className={
            open
              ? 'sr-only'
              : 'absolute top-full right-5 z-20 mt-1 flex w-max max-w-[min(18rem,calc(100%-2.5rem))] items-start gap-2 rounded-lg border border-field-accent bg-surface-filters py-2 pr-2 pl-3 text-sm text-text-error shadow-field min-[768px]:right-8 min-[768px]:max-w-[min(18rem,calc(100%-4rem))] min-[1440px]:right-6 min-[1440px]:max-w-[min(18rem,calc(100%-3rem))] [html[data-theme=violet]_&]:border-avatar-surface'
          }
        >
          <p className="min-w-0 py-px wrap-anywhere">{error}</p>
          <IconButton
            variant="ghost"
            icon="close"
            iconSize={16}
            aria-label="Dismiss theme error"
            tabIndex={open ? -1 : undefined}
            className="size-6 min-h-6 text-text-error"
            onClick={() => {
              clearError();
              trigger.current?.focus();
            }}
          />
        </div>
      )}
    </div>
  );
}
