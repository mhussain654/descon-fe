import { useRef } from 'react';
import { KeyRound } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { useLanguage } from '../../../../contexts/LanguageContext';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { readAuthenticationLogState, writeAuthenticationLogState, type AuthenticationLogTab } from '../authenticationLogsUrlState';
import { CandidateSignInPanel } from './CandidateSignInPanel';
import { StaffSignInPanel } from './StaffSignInPanel';

const TABS: Array<{ id: AuthenticationLogTab; labelKey: TranslationKey }> = [
  { id: 'candidates', labelKey: 'adminAuthLogsTabCandidates' },
  { id: 'staff', labelKey: 'adminAuthLogsTabStaff' },
];

/**
 * Developer-only Authentication page: a Candidates tab (OTPs sent, sign-ins,
 * last app use) and a Staff tab (sign-ins, last activity, wrong passwords).
 * The open tab and its search, filter, sort and page live in the URL. The
 * backend (view_authentication_logs) is the real boundary; the route and nav
 * link are hidden from everyone else.
 */
export function AuthenticationLogsPage() {
  const { t, language } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const state = readAuthenticationLogState(searchParams);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectTab = (tab: AuthenticationLogTab) => setSearchParams(writeAuthenticationLogState(tab, {}));

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      <div className="admin-page-hero relative mb-5 overflow-hidden rounded-2xl bg-brand shadow-md">
        <div aria-hidden="true" className="absolute -right-14 -top-20 h-52 w-52 rounded-full border-[28px] border-white/10" />
        <div className="relative flex items-center gap-4 px-5 py-6 sm:px-6 lg:px-8">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white">
            <KeyRound className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-white/70">{t('adminAuthLogsEyebrow')}</p>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{t('adminAuthLogsTitle')}</h1>
            <p className="mt-1 text-sm text-white/80">{t('adminAuthLogsSubtitle')}</p>
          </div>
        </div>
      </div>

      <div role="tablist" aria-label={t('adminAuthLogsTabsLabel')} className="mb-5 flex flex-wrap gap-2 rounded-xl border border-border bg-surface p-2">
        {TABS.map((tab, index) => {
          const selected = state.tab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`auth-logs-tab-${tab.id}`}
              aria-controls={`auth-logs-panel-${tab.id}`}
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(tab.id)}
              onKeyDown={(event) => {
                const step = { ArrowRight: language === 'ur' ? -1 : 1, ArrowLeft: language === 'ur' ? 1 : -1 }[event.key];
                let target: number | undefined;
                if (event.key === 'Home') target = 0;
                if (event.key === 'End') target = TABS.length - 1;
                if (step !== undefined) target = (index + step + TABS.length) % TABS.length;
                if (target === undefined) return;
                event.preventDefault();
                selectTab(TABS[target].id);
                tabRefs.current[target]?.focus();
              }}
              className={`flex-1 rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none ${selected ? 'bg-brand text-white shadow-sm' : 'text-text-secondary hover:bg-surface-sunken'}`}
            >
              {t(tab.labelKey)}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`auth-logs-panel-${state.tab}`} aria-labelledby={`auth-logs-tab-${state.tab}`}>
        {state.tab === 'staff' ? (
          <StaffSignInPanel query={state.staff} onQueryChange={(query) => setSearchParams(writeAuthenticationLogState('staff', query))} />
        ) : (
          <CandidateSignInPanel query={state.candidates} onQueryChange={(query) => setSearchParams(writeAuthenticationLogState('candidates', query))} />
        )}
      </div>
    </div>
  );
}

