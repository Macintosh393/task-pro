import { cn } from '../cn';
import { fieldStyles, subtleFieldStyles } from '../control-styles';
import type { ComponentPropsWithRef } from 'react';
import { useFieldProps } from '../FormField/field-context';
export type TextareaProps = ComponentPropsWithRef<'textarea'> & { variant?: 'default' | 'subtle' };
export function Textarea({
  className = '',
  placeholder = ' ',
  variant = 'default',
  ...props
}: TextareaProps) {
  const fieldProps = useFieldProps(props);
  return (
    <textarea
      {...props}
      {...fieldProps}
      placeholder={placeholder}
      className={cn(
        fieldStyles,
        'min-h-[120px] resize-y',
        variant === 'subtle' && subtleFieldStyles,
        className,
      )}
    />
  );
}
