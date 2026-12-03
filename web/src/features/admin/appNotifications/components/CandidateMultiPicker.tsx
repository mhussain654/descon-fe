import { useState } from 'react';
import classNames from 'classnames';
import { useCombobox, useMultipleSelection } from 'downshift';
import { Check, ChevronDown, X } from 'lucide-react';
import { APP_ANNOUNCEMENT_LIMITS } from '../../../../../../shared/adminAppNotifications/types';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import { displayRegistrationNumber } from '../../../../../../shared/registrationNumber';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { HelperText, Label, ValidationMessage } from '../../../../design-system';
import type { AdminCandidateDetail } from '../../../../lib/admin-candidates-client';
import { useCandidateList } from '../../candidates/hooks/useCandidateList';
import { useDebouncedValue } from '../../documentReviews/hooks/useDebouncedValue';

const LISTED = 50;

export interface ChosenCandidate {
  id: string;
  name: string;
  /** Name, file number and CNIC, to tell namesakes apart in the list. */
  label: string;
}

function toOption(candidate: AdminCandidateDetail): ChosenCandidate {
  const fileNumber = displayRegistrationNumber(candidate.assignment?.registrationNumber ?? null);
  return {
    id: candidate.id,
    name: candidate.fullName,
    label: [candidate.fullName, fileNumber, candidate.cnic].filter(Boolean).join(' · '),
  };
}

/**
 * One searchable box for picking any number of candidates: type to search, pick
 * from the list, remove a pick by its tag. The search runs on the server, since
 * there are far more candidates than one list can hold, and lists the staff
 * member's selected campaign like the candidate list itself.
 */
export function CandidateMultiPicker({
  value,
  onChange,
}: {
  value: ChosenCandidate[];
  /** Takes an updater, so that picks made in quick succession all count. */
  onChange: (update: (current: ChosenCandidate[]) => ChosenCandidate[]) => void;
}) {
  const { t, language } = useLanguage();
  const [typed, setTyped] = useState('');
  const search = useDebouncedValue(typed.trim(), 400);
  const query = useCandidateList({ search: search || undefined }, 'full_name', { number: 1, size: LISTED });

  const options = (query.data?.items ?? []).filter((candidate) => candidate.active).map(toOption);
  const more = (query.data?.pagination.totalCount ?? 0) > LISTED;
  const full = value.length >= APP_ANNOUNCEMENT_LIMITS.chosenCandidates;
  const isChosen = (id: string) => value.some((item) => item.id === id);

  const without = (id: string) => (current: ChosenCandidate[]) => current.filter((item) => item.id !== id);
  const toggle = (option: ChosenCandidate) => {
    onChange((current) => {
      if (current.some((item) => item.id === option.id)) return without(option.id)(current);
      return current.length < APP_ANNOUNCEMENT_LIMITS.chosenCandidates ? [...current, option] : current;
    });
  };

  // Backspace in the empty box (or on a tag) removes a tag.
  const { getSelectedItemProps, getDropdownProps } = useMultipleSelection<ChosenCandidate>({
    selectedItems: value,
    onSelectedItemsChange: ({ selectedItems }) => onChange(() => selectedItems ?? []),
  });

  const { isOpen, highlightedIndex, getLabelProps, getInputProps, getMenuProps, getItemProps, getToggleButtonProps } =
    useCombobox<ChosenCandidate>({
      items: options,
      itemToString: (item) => item?.label ?? '',
      selectedItem: null,
      inputValue: typed,
      // The list stays open after a pick, so several can be picked in a row.
      stateReducer: (state, { type, changes }) =>
        type === useCombobox.stateChangeTypes.ItemClick || type === useCombobox.stateChangeTypes.InputKeyDownEnter
          ? { ...changes, isOpen: true, highlightedIndex: state.highlightedIndex }
          : changes,
    });

  const note = full
    ? interpolate(t('adminAppNotificationsCandidateLimit'), {
        count: formatNumber(APP_ANNOUNCEMENT_LIMITS.chosenCandidates, language),
      })
    : more
      ? t('adminAppNotificationsCandidateMore')
      : undefined;

  return (
    <div>
      <Label {...getLabelProps()}>{t('adminAppNotificationsCandidateLabel')}</Label>
      <div className="relative">
        <div className="flex min-h-12 w-full flex-wrap items-center gap-1.5 rounded-xl border border-border bg-background py-1.5 ps-3 pe-10 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
          {value.map((item, index) => (
            <span
              key={item.id}
              {...getSelectedItemProps({ selectedItem: item, index })}
              className="flex max-w-full items-center gap-1 rounded-lg bg-surface-sunken py-1 ps-2 pe-1 text-sm text-text-primary"
            >
              <span className="truncate">{item.name}</span>
              <button
                type="button"
                aria-label={interpolate(t('adminAppNotificationsCandidateRemove'), { name: item.name })}
                onClick={(event) => {
                  event.stopPropagation();
                  onChange(without(item.id));
                }}
                className="rounded p-0.5 text-text-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </span>
          ))}
          <input
            {...getInputProps(
              getDropdownProps({
                // Enter picks the highlighted candidate; it must not send the form.
                onKeyDown: (event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  const highlighted = isOpen ? options[highlightedIndex] : undefined;
                  if (highlighted) toggle(highlighted);
                },
                onChange: (event) => setTyped((event.target as HTMLInputElement).value),
                // A half-typed search is not a choice, so it does not stay behind.
                onBlur: () => setTyped(''),
              })
            )}
            placeholder={value.length === 0 ? t('adminAppNotificationsCandidatePlaceholder') : undefined}
            className="h-8 min-w-40 flex-1 bg-transparent text-base text-text-primary outline-none placeholder:text-text-secondary"
          />
        </div>
        <button
          type="button"
          {...getToggleButtonProps()}
          aria-label={t('adminAppNotificationsCandidateShowList')}
          className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-text-tertiary"
        >
          <ChevronDown className={classNames('h-4 w-4 transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
        </button>

        <ul
          {...getMenuProps()}
          aria-multiselectable="true"
          className={classNames(
            'absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-border bg-surface-raised p-2 shadow-lg',
            !isOpen && 'hidden'
          )}
        >
          {isOpen && query.isLoading ? <li className="px-2 py-3 text-sm text-text-secondary">{t('loading')}</li> : null}
          {isOpen && query.data && options.length === 0 ? (
            <li className="px-2 py-3 text-sm text-text-secondary">{t('adminAppNotificationsCandidateNone')}</li>
          ) : null}
          {isOpen
            ? options.map((option, index) => (
                <li
                  key={option.id}
                  {...getItemProps({ item: option, index, onClick: () => toggle(option) })}
                  aria-selected={isChosen(option.id)}
                  className={classNames(
                    'flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-text-primary',
                    highlightedIndex === index && 'bg-surface-sunken',
                    full && !isChosen(option.id) && 'opacity-50'
                  )}
                >
                  <Check className={classNames('h-4 w-4 shrink-0 text-brand', !isChosen(option.id) && 'invisible')} aria-hidden="true" />
                  <span className="min-w-0 flex-1 break-words">{option.label}</span>
                </li>
              ))
            : null}
        </ul>
      </div>
      {note ? <HelperText size="xs">{note}</HelperText> : null}
      {query.isError ? <ValidationMessage>{query.error.message || t('somethingWentWrong')}</ValidationMessage> : null}
    </div>
  );
}
