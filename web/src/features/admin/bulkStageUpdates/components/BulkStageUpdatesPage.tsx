import { useRef, useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import { ForbiddenState } from '../../../../design-system';
import { BulkStageMover } from './BulkStageMover';
import { BulkStageUpdateHistory } from './BulkStageUpdateHistory';

type TabId = 'move' | 'history';

const TABS: { id: TabId; labelKey: TranslationKey; permission: string }[] = [
  { id: 'move', labelKey: 'adminBulkStageTabMove', permission: 'bulk_update_workflow_stage' },
  { id: 'history', labelKey: 'adminBulkStageTabHistory', permission: 'view_bulk_stage_updates' },
];

/**
 * The Bulk stage update page (developers by default): Move candidates, for
 * staff who may move (`bulk_update_workflow_stage`), and History, for staff
 * who may look (`view_bulk_stage_updates`). Both tabs stay mounted so choices
 * survive a visit to the other.
 */
export function BulkStageUpdatesPage() {
  const { t, language } = useLanguage();
  const { hasPermission } = useStaffAuth();
  const tabs = TABS.filter((tab) => hasPermission(tab.permission));
  const [chosen, setChosen] = useState<TabId>();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const active = chosen && tabs.some((tab) => tab.id === chosen) ? chosen : tabs[0]?.id;

  if (!active) return <ForbiddenState title={t('dsForbiddenTitle')} description={t('dsForbiddenDescription')} />;

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      <div className="admin-page-hero relative mb-5 overflow-hidden rounded-2xl bg-brand shadow-md">
        <div aria-hidden="true" className="absolute -right-14 -top-20 h-52 w-52 rounded-full border-[28px] border-white/10" />
        <div aria-hidden="true" className="absolute -bottom-16 right-40 h-36 w-36 rounded-full bg-white/5" />
        <div className="relative flex items-center gap-4 px-6 py-7 lg:px-8">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white">
            <ArrowRightLeft className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="max-w-3xl">
            <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-white/70">{t('adminBulkStageEyebrow')}</p>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{t('adminBulkStageTitle')}</h1>
            <p className="mt-1 text-sm leading-6 text-white/80">{t('adminBulkStageSubtitle')}</p>
          </div>
        </div>
      </div>

      {tabs.length > 1 ? (
        <div role="tablist" aria-label={t('adminBulkStageTabsLabel')} className="mb-5 inline-flex gap-1 rounded-xl border border-border bg-surface p-1">
          {tabs.map(({ id, labelKey }, index) => (
            <button
              key={id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`bulk-stage-tab-${id}`}
              aria-controls={`bulk-stage-panel-${id}`}
              aria-selected={active === id}
              tabIndex={active === id ? 0 : -1}
              onClick={() => setChosen(id)}
              onKeyDown={(event) => {
                const step = { ArrowRight: language === 'ur' ? -1 : 1, ArrowLeft: language === 'ur' ? 1 : -1 }[event.key];
                if (step === undefined) return;
                event.preventDefault();
                const target = (index + step + tabs.length) % tabs.length;
                setChosen(tabs[target].id);
                tabRefs.current[target]?.focus();
              }}
              className={`rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === id ? 'bg-brand text-white shadow-sm' : 'text-text-secondary hover:bg-surface-sunken'}`}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>
      ) : null}

      {tabs.map(({ id }) => (
        <div key={id} role="tabpanel" id={`bulk-stage-panel-${id}`} aria-labelledby={`bulk-stage-tab-${id}`} hidden={active !== id}>
          {id === 'move' ? <BulkStageMover /> : <BulkStageUpdateHistory active={active === 'history'} />}
        </div>
      ))}
    </div>
  );
}
