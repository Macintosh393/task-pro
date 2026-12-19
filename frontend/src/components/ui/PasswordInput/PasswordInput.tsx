import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '../cn';
import { IconButton } from '../IconButton';
import { Input, type InputProps } from '../Input';

export type PasswordInputProps = Omit<InputProps, 'type'> & {
  /** Accessible name of the toggle. It stays the same in both states; `aria-pressed` reports visibility. */
  showLabel?: string;
};

/**
 * `Input` with a toggle inside the field that shows or hides the entered text. Hidden by default,
 * and hidden again when the owning form is submitted. `className` targets the input.
 */
export function PasswordInput({
  className,
  disabled,
  ref,
  showLabel = 'Show password',
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const setRef = (node: HTMLInputElement | null) => {
    input.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  };
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    // Hide before the browser reads the field, so the password is submitted as type="password".
    const hide = () => flushSync(() => setVisible(false));
    form.addEventListener('submit', hide);
    return () => form.removeEventListener('submit', hide);
  }, []);
  return (
    <div className="relative w-full min-w-0">
      <Input
        {...props}
        ref={setRef}
        type={visible ? 'text' : 'password'}
        disabled={disabled}
        className={cn(className, 'pr-12')}
      />
      <IconButton
        variant="ghost"
        size="small"
        icon={visible ? 'eye-off' : 'eye'}
        iconSize={18}
        aria-label={showLabel}
        aria-pressed={visible}
        disabled={disabled}
        onClick={() => setVisible((current) => !current)}
        className="absolute top-1/2 right-0.5 min-h-0 -translate-y-1/2 text-control-muted enabled:hover:text-primary disabled:border-transparent disabled:bg-transparent"
      />
    </div>
  );
}
