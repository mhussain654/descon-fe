import { useSearchParams } from 'react-router';
import { useLanguage } from '../../../../contexts/LanguageContext';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { ContactGroupsTab } from './ContactGroupsTab';
import { ContactSendTab } from './ContactSendTab';
import { ContactsTab } from './ContactsTab';
import { ContactSmsHero } from './ContactSmsHero';
import { ContactImportsTab } from './ContactImportsTab';

type Tab = 'send' | 'contacts' | 'groups' | 'imports';
const TABS: { value: Tab; labelKey: TranslationKey }[] = [
  { value: 'send', labelKey: 'adminContactSmsTabSend' },
  { value: 'contacts', labelKey: 'adminContactSmsTabContacts' },
  { value: 'groups', labelKey: 'adminContactSmsTabGroups' },
  { value: 'imports', labelKey: 'adminContactSmsTabImports' },
];

/**
 * Contact SMS (developers only, `send_contact_sms`): a contact book of people
 * who are not candidates, grouped like WhatsApp groups. Send texts groups,
 * filtered contacts or ticked ones; Contacts adds, edits and deletes them;
 * Groups manages the groups; Imports adds an
 * Excel/CSV file's numbers into a group. The tab and the groups being viewed
 * live in the URL, so a refresh or a shared link keeps them.
 */
export function ContactSmsPage() {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = (TABS.find((item) => item.value === searchParams.get('tab'))?.value ?? 'send') as Tab;
  const groupIds = searchParams.getAll('group');

  const go = (next: Tab, groups: string[] = []) => {
    const params = new URLSearchParams();
    if (next !== 'send') params.set('tab', next);
    groups.forEach((id) => params.append('group', id));
    setSearchParams(params);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      <ContactSmsHero eyebrow={t('adminContactSmsEyebrow')} title={t('adminContactSmsTitle')} subtitle={t('adminContactSmsSubtitle')} />
      <div role="tablist" aria-label={t('adminContactSmsTitle')} className="mb-5 inline-flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1">
        {TABS.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={tab === item.value}
            onClick={() => go(item.value)}
            className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition ${tab === item.value ? 'bg-brand text-brand-on' : 'text-text-secondary hover:bg-surface-sunken'}`}
          >
            {t(item.labelKey)}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'send' ? <ContactSendTab groupIds={groupIds} onGroupsChange={(groups) => go('send', groups)} /> : null}
        {tab === 'contacts' ? <ContactsTab groupIds={groupIds} onGroupsChange={(groups) => go('contacts', groups)} /> : null}
        {tab === 'groups' ? <ContactGroupsTab onOpenGroup={(id) => go('send', [id])} /> : null}
        {tab === 'imports' ? <ContactImportsTab onOpenGroup={(id) => go('send', [id])} /> : null}
      </div>
    </div>
  );
}
