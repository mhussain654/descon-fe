import { useId } from 'react';
import { ArrowUpDown, ChevronDown, SlidersHorizontal } from 'lucide-react';

export interface ListSortOption {
  value: string;
  /** Already-translated label. */
  label: string;
}

export interface ListSortControl {
  /** Already-translated label, e.g. "Sort by". */
  label: string;
  value: string;
  options: ListSortOption[];
  onChange: (value: string) => void;
}

export interface ListAdvancedFiltersControl {
  /** Already-translated label, e.g. "Advanced filters". */
  label: string;
  open: boolean;
  onToggle: () => void;
  /** Id of the panel the button opens, for aria-controls. */
  controls?: string;
}

const CONTROL_CLASS =
  'inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm font-medium text-text-secondary transition hover:bg-surface-sunken';

/** The "Sort by" control every admin list shows beside its Advanced filters button. */
export function ListSortSelect({ label, value, options, onChange }: ListSortControl) {
  const id = useId();
  return (
    <div className={`${CONTROL_CLASS} relative w-full min-w-0 pe-8 focus-within:ring-2 focus-within:ring-ring sm:w-auto`}>
      <ArrowUpDown className="h-4 w-4 shrink-0" aria-hidden="true" />
      {/* The colon is drawn by CSS so the label's text, and its accessible name, stay exactly the label. */}
      <label htmlFor={id} className="whitespace-nowrap after:content-[':']">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 flex-1 appearance-none truncate bg-transparent font-semibold text-text-primary focus:outline-none sm:flex-none"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute end-2.5 h-4 w-4" aria-hidden="true" />
    </div>
  );
}

/** The Advanced filters button (the communications log's design), shared by every admin list. */
export function AdvancedFiltersButton({ label, open, onToggle, controls }: ListAdvancedFiltersControl) {
  return (
    <button type="button" onClick={onToggle} className={CONTROL_CLASS} aria-expanded={open} aria-controls={controls}>
      <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
      {label}
      <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
    </button>
  );
}

/**
 * The top of every admin list's filter card: its title (and description) on
 * the left, and the Sort by control and Advanced filters button on the right,
 * so every list looks and works the same.
 */
export function ListFilterHeader({
  title,
  description,
  sort,
  advanced,
}: {
  title: string;
  description?: string;
  sort?: ListSortControl;
  advanced?: ListAdvancedFiltersControl;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-semibold text-text-primary">{title}</h2>
        {description ? <p className="text-xs text-text-secondary">{description}</p> : null}
      </div>
      {sort || advanced ? (
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          {sort ? <ListSortSelect {...sort} /> : null}
          {advanced ? <AdvancedFiltersButton {...advanced} /> : null}
        </div>
      ) : null}
    </div>
  );
}
