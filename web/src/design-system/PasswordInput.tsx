import { forwardRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input, type InputProps } from './Input';

export interface PasswordInputProps extends Omit<InputProps, 'type' | 'trailingIcon' | 'trailingAction'> {
  /** Already-translated name of the button that shows the typed password. */
  showLabel: string;
  /** Already-translated name of the button that hides it again. */
  hideLabel: string;
}

/** An Input for a password, hidden until the eye button is pressed. */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(
  { showLabel, hideLabel, disabled, ...props },
  ref
) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <Input
      {...props}
      ref={ref}
      disabled={disabled}
      type={visible ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      trailingAction={
        <button
          type="button"
          aria-label={visible ? hideLabel : showLabel}
          onClick={() => setVisible((current) => !current)}
          disabled={disabled}
          className="flex h-10 w-10 items-center justify-center rounded-lg text-text-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon aria-hidden="true" className="h-5 w-5" />
        </button>
      }
    />
  );
});
