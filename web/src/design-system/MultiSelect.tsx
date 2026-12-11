// A one-line field that opens a panel with a search box and a checkbox per
// option, for picking any number from a list that may grow long (contact
// groups, campaigns, countries). Options show in the order given. Labels are
// passed in already translated, like the rest of the design system.
import classNames from 'classnames';
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { HelperText } from './HelperText';
import { Label } from './Label';

export interface MultiSelectOption {
  value: string;
  /** Already-translated option label. */
  label: string;
  /** Small text at the end of the row, e.g. a count. */
  meta?: string;
}

export interface MultiSelectProps {
  /** Already-translated label text; also names the list of checkboxes. */
  label: string;
  options: MultiSelectOption[];
  value: string[];
  onChange: (values: string[]) => void;
  disabled?: boolean;
  /** What the closed field says with nothing chosen. */
  placeholder: string;
  /** What the closed field says when more than two are chosen, given how many. */
  countLabel: (count: number) => string;
  searchPlaceholder: string;
  noMatchText: string;
  clearLabel: string;
  /** Shown in the panel when there are no options at all. */
  emptyText?: string;
  helperText?: string;
  /** `sm` for dense panels such as the Team access page. */
  fieldSize?: 'md' | 'sm';
}

/** Pick any number of options from a searchable dropdown; the field stays one line however many there are. */
export function MultiSelect({
  label,
  options,
  value,
  onChange,
  disabled,
  placeholder,
  countLabel,
  searchPlaceholder,
  noMatchText,
  clearLabel,
  emptyText,
  helperText,
  fieldSize = 'md',
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const panelId = `${id}-panel`;

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutside = (event: MouseEvent) => {
      if (container.current && !container.current.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('mousedown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  useEffect(() => {
    if (!open) setFilter('');
  }, [open]);

  const chosen = options.filter((option) => value.includes(option.value));
  const summary =
    chosen.length === 0 ? placeholder : chosen.length <= 2 ? chosen.map((option) => option.label).join(', ') : countLabel(chosen.length);
  const needle = filter.trim().toLowerCase();
  const shown = needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
  const toggle = (optionValue: string) =>
    onChange(value.includes(optionValue) ? value.filter((item) => item !== optionValue) : [...value, optionValue]);
  const small = fieldSize === 'sm';

  return (
    <div>
      <Label htmlFor={`${id}-trigger`}>{label}</Label>
      <div ref={container} className="relative">
        <button
          ref={trigger}
          id={`${id}-trigger`}
          type="button"
          disabled={disabled}
          aria-haspopup="true"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
          className={classNames(
            'flex w-full items-center justify-between gap-2 border bg-background text-start',
            small ? 'h-9 rounded-lg px-3 text-sm' : 'h-12 rounded-xl px-4 text-base',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            'disabled:cursor-not-allowed disabled:opacity-50',
            open ? 'border-brand' : 'border-border',
            chosen.length === 0 ? 'text-text-secondary' : 'text-text-primary'
          )}
        >
          <span className="truncate">{summary}</span>
          <ChevronDown className={classNames('h-4 w-4 shrink-0 text-text-tertiary transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </button>

        {open ? (
          <div id={panelId} className="absolute inset-x-0 top-full z-30 mt-1 rounded-xl border border-border bg-surface-raised p-2 shadow-lg">
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
              <input
                type="search"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                autoFocus
                className="h-10 w-full rounded-lg border border-border bg-background ps-9 pe-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div role="group" aria-label={label} className="max-h-64 overflow-y-auto">
              {shown.length === 0 ? (
                <p className="px-2 py-3 text-sm text-text-secondary">{options.length === 0 && emptyText ? emptyText : noMatchText}</p>
              ) : (
                shown.map((option) => (
                  <label
                    key={option.value}
                    className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-text-primary hover:bg-surface-sunken"
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-brand"
                      checked={value.includes(option.value)}
                      onChange={() => toggle(option.value)}
                    />
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {option.meta ? <span className="text-xs text-text-tertiary">{option.meta}</span> : null}
                  </label>
                ))
              )}
            </div>
            {chosen.length > 0 ? (
              <div className="mt-2 border-t border-border pt-2">
                <button type="button" onClick={() => onChange([])} className="rounded-md px-2 py-1 text-sm font-medium text-brand hover:underline">
                  {clearLabel}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {helperText ? <HelperText size="xs">{helperText}</HelperText> : null}
    </div>
  );
}
