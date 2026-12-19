import { useState } from 'react';
import { cn } from '../cn';
import { IconButton } from '../IconButton';
import { Input, type InputProps } from '../Input';

export type PasswordInputProps = Omit<InputProps, 'type'> & {
  /** Accessible name of the toggle while the text is hidden. */
  showLabel?: string;
  /** Accessible name of the toggle while the text is visible. */
  hideLabel?: string;
};

/** `Input` with a toggle inside the field that shows or hides the entered text. Hidden by default. */
export function PasswordInput({
  className,
  disabled,
  showLabel = 'Show password',
  hideLabel = 'Hide password',
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative w-full min-w-0">
      <Input
        {...props}
        type={visible ? 'text' : 'password'}
        disabled={disabled}
        className={cn('pr-12', className)}
      />
      <IconButton
        variant="ghost"
        size="small"
        icon={visible ? 'eye-off' : 'eye'}
        iconSize={18}
        aria-label={visible ? hideLabel : showLabel}
        aria-pressed={visible}
        disabled={disabled}
        onClick={() => setVisible((current) => !current)}
        className="absolute top-1/2 right-0.5 min-h-0 -translate-y-1/2 text-control-muted enabled:hover:text-primary disabled:border-transparent disabled:bg-transparent"
      />
    </div>
  );
}
