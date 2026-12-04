import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import classNames from 'classnames';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { HelperText, Label } from '../../../../design-system';
import type { ContactGroup } from '../../../../lib/admin-contact-sms-client';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';

interface GroupMultiSelectProps {
  groups: ContactGroup[];
  value: string[];
  onChange: (groupIds: string[]) => void;
  disabled?: boolean;
  /** What the closed field says with none chosen; "All contacts" when filtering. */
  emptyLabel?: string;
  /** Under the field; `null` for none. */
  hint?: string | null;
}

/**
 * Pick any number of groups from a dropdown with a search box, so the field
 * stays one line however many groups there are. As a filter, none chosen = all contacts.
 */
export function GroupMultiSelect({ groups, value, onChange, disabled, emptyLabel, hint }: GroupMultiSelectProps) {
  const { t, language } = useLanguage();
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

  const chosen = groups.filter((group) => value.includes(group.id));
  const summary =
    chosen.length === 0
      ? emptyLabel ?? t('adminContactSmsAllContacts')
      : chosen.length <= 2
        ? chosen.map((group) => group.name).join(', ')
        : interpolate(t('adminContactSmsGroupsSelected'), { count: formatNumber(chosen.length, language) });
  const needle = filter.trim().toLowerCase();
  const shown = needle ? groups.filter((group) => group.name.toLowerCase().includes(needle)) : groups;
  const toggle = (groupId: string) => onChange(value.includes(groupId) ? value.filter((item) => item !== groupId) : [...value, groupId]);

  return (
    <div>
      <Label htmlFor={`${id}-trigger`}>{t('adminContactSmsColumnGroups')}</Label>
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
          'flex h-12 w-full items-center justify-between gap-2 rounded-xl border bg-background px-4 text-start text-base',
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
              placeholder={t('adminContactSmsGroupSearch')}
              aria-label={t('adminContactSmsGroupSearch')}
              autoFocus
              className="h-10 w-full rounded-lg border border-border bg-background ps-9 pe-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div role="group" aria-label={t('adminContactSmsColumnGroups')} className="max-h-64 overflow-y-auto">
            {shown.length === 0 ? (
              <p className="px-2 py-3 text-sm text-text-secondary">{t('adminContactSmsNoGroupMatch')}</p>
            ) : (
              shown.map((group) => (
                <label key={group.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-text-primary hover:bg-surface-sunken">
                  <input type="checkbox" className="h-4 w-4 accent-brand" checked={value.includes(group.id)} onChange={() => toggle(group.id)} />
                  <span className="min-w-0 flex-1 truncate">{group.name}</span>
                  <span className="text-xs text-text-tertiary">{formatNumber(group.memberCount, language)}</span>
                </label>
              ))
            )}
          </div>
          {chosen.length > 0 ? (
            <div className="mt-2 border-t border-border pt-2">
              <button type="button" onClick={() => onChange([])} className="rounded-md px-2 py-1 text-sm font-medium text-brand hover:underline">
                {t('adminContactSmsClearGroups')}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      </div>
      {hint === null ? null : <HelperText size="xs">{hint ?? t('adminContactSmsGroupsHint')}</HelperText>}
    </div>
  );
}
