import { useLanguage } from '../../../../contexts/LanguageContext';
import { MultiSelect } from '../../../../design-system';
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
  return (
    <MultiSelect
      label={t('adminContactSmsColumnGroups')}
      options={groups.map((group) => ({ value: group.id, label: group.name, meta: formatNumber(group.memberCount, language) }))}
      value={value}
      onChange={onChange}
      disabled={disabled}
      placeholder={emptyLabel ?? t('adminContactSmsAllContacts')}
      countLabel={(count) => interpolate(t('adminContactSmsGroupsSelected'), { count: formatNumber(count, language) })}
      searchPlaceholder={t('adminContactSmsGroupSearch')}
      noMatchText={t('adminContactSmsNoGroupMatch')}
      clearLabel={t('adminContactSmsClearGroups')}
      helperText={hint === null ? undefined : hint ?? t('adminContactSmsGroupsHint')}
    />
  );
}
