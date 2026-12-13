import { useRef } from 'react';
import { useSearchParams } from 'react-router';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useDocumentApprovalAccess } from '../hooks/useDocumentApprovalAccess';
import { useReadyForApprovalCount } from '../hooks/useReadyForApproval';
import { activeReviewTab, reviewTabs, type ReviewTab } from '../reviewTabs';
import { DocumentReviewHero } from './DocumentReviewHero';
import { DocumentReviewQueue } from './DocumentReviewQueue';
import { ReadyForApproval } from './ReadyForApproval';

const TAB_KEYS: Record<ReviewTab, TranslationKey> = {
  check: 'adminDocumentReviewTabToCheck',
  ready: 'adminDocumentReviewTabReady',
  all: 'adminDocumentReviewTabAll',
};

/**
 * Document reviews. With two-step approval on it has tabs: All submitted (with
 * the summary), To check (documents nobody has marked ready) and Ready for
 * approval (approvers only).
 * Off, it is the one list it always was.
 */
export function DocumentReviewsWorkspace() {
  const { isTwoStep } = useDocumentApprovalAccess();
  return isTwoStep ? (
    <TwoStepReviews />
  ) : (
    <ReviewsPage>
      <DocumentReviewQueue />
    </ReviewsPage>
  );
}

function ReviewsPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      <DocumentReviewHero />
      {children}
    </div>
  );
}

function TwoStepReviews() {
  const { t, language } = useLanguage();
  const { isApprover } = useDocumentApprovalAccess();
  const [searchParams, setSearchParams] = useSearchParams();
  const readyCount = useReadyForApprovalCount(isApprover);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabs = reviewTabs(isApprover);
  const active = activeReviewTab(searchParams, isApprover);
  const select = (index: number) => setSearchParams({ tab: tabs[index] });

  return (
    <ReviewsPage>
      <div role="tablist" aria-label={t('adminDocumentReviewTabsLabel')} className="mb-5 flex flex-wrap gap-2 rounded-xl border border-border bg-surface p-2">
        {tabs.map((tab, index) => (
          <button
            key={tab}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`document-reviews-tab-${tab}`}
            aria-controls="document-reviews-panel"
            aria-selected={active === tab}
            tabIndex={active === tab ? 0 : -1}
            onClick={() => select(index)}
            onKeyDown={(event) => {
              const step = { ArrowRight: language === 'ur' ? -1 : 1, ArrowLeft: language === 'ur' ? 1 : -1 }[event.key];
              if (step === undefined) return;
              event.preventDefault();
              const target = (index + step + tabs.length) % tabs.length;
              select(target);
              tabRefs.current[target]?.focus();
            }}
            className={`rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === tab ? 'bg-brand text-white shadow-sm' : 'text-text-secondary hover:bg-surface-sunken'}`}
          >
            {t(TAB_KEYS[tab])}
            {tab === 'ready' && readyCount !== undefined ? ` (${formatNumber(readyCount, language)})` : null}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="document-reviews-panel" aria-labelledby={`document-reviews-tab-${active}`}>
        {active === 'ready' ? <ReadyForApproval /> : <DocumentReviewQueue key={active} tab={active} />}
      </div>
    </ReviewsPage>
  );
}
