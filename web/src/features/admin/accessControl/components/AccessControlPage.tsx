import { useSearchParams } from 'react-router';
import { KeyRound } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { ErrorState, LoadingState } from '../../../../design-system';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { accessControlErrorText, useAccessControlSnapshot } from '../hooks/useAccessControl';
import { DefaultsSection } from './DefaultsSection';
import { ModulesSection } from './ModulesSection';
import { RulesSection } from './RulesSection';
import { TiersSection } from './TiersSection';

const TABS = ['tiers', 'defaults', 'modules', 'rules'] as const;
type Tab = (typeof TABS)[number];

const TAB_LABEL_KEYS: Record<Tab, TranslationKey> = {
  tiers: 'adminAccessControlTabTiers',
  defaults: 'adminAccessControlTabDefaults',
  modules: 'adminAccessControlTabModules',
  rules: 'adminAccessControlTabRules',
};

function isTab(value: string | null): value is Tab {
  return (TABS as readonly string[]).includes(value ?? '');
}

/** The developer's access control page: tiers, tier defaults, parts of the app and the access rules. */
export function AccessControlPage() {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const tab: Tab = isTab(requested) ? requested : 'tiers';
  const query = useAccessControlSnapshot();

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 sm:py-6">
      <div className="flex items-start gap-3">
        <KeyRound className="mt-0.5 h-6 w-6 shrink-0 text-brand" aria-hidden="true" />
        <div>
          <h1 className="text-xl font-semibold text-text-primary">{t('adminAccessControlTitle')}</h1>
          <p className="text-sm text-text-secondary">{t('adminAccessControlIntro')}</p>
        </div>
      </div>

      <div role="tablist" aria-label={t('adminAccessControlSectionsLabel')} className="flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            id={`access-control-tab-${item}`}
            aria-selected={tab === item}
            aria-controls="access-control-panel"
            onClick={() => setSearchParams({ tab: item })}
            className={`-mb-px shrink-0 border-b-2 px-4 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              tab === item ? 'border-brand text-brand' : 'border-transparent text-text-secondary hover:text-text-primary'
            }`}
          >
            {t(TAB_LABEL_KEYS[item])}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="access-control-panel" aria-labelledby={`access-control-tab-${tab}`}>
        {query.isPending ? <LoadingState message={t('loading')} /> : null}
        {query.isError ? (
          <ErrorState message={accessControlErrorText(query.error, t)} retryLabel={t('retry')} onRetry={() => query.refetch()} />
        ) : null}
        {query.data ? (
          <>
            {tab === 'tiers' ? <TiersSection snapshot={query.data} /> : null}
            {tab === 'defaults' ? <DefaultsSection snapshot={query.data} /> : null}
            {tab === 'modules' ? <ModulesSection snapshot={query.data} /> : null}
            {tab === 'rules' ? <RulesSection key={JSON.stringify(query.data.rules)} snapshot={query.data} /> : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
