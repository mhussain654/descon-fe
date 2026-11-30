import type { HTMLAttributes } from 'react';

export interface HelperTextProps extends HTMLAttributes<HTMLParagraphElement> {
  id?: string;
  /** `xs` for a short hint that says what a filter does in a few words. */
  size?: 'sm' | 'xs';
}

/** Neutral guidance text under a field. Pass `id` and wire it to the field's `aria-describedby`. */
export function HelperText({ children, size = 'sm', ...props }: HelperTextProps) {
  return (
    <p {...props} className={size === 'xs' ? 'mt-1 text-xs text-text-tertiary' : 'mt-1.5 text-sm text-text-secondary'}>
      {children}
    </p>
  );
}
