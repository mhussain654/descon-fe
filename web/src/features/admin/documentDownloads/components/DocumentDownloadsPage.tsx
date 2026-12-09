import { useRef, useState } from 'react';
import { FolderDown } from 'lucide-react';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useDocumentDownloadHistory } from '../hooks/useDocumentDownloads';
import { CandidatePicker } from './CandidatePicker';
import { DownloadHistory } from './DownloadHistory';

type TabId = 'prepare' | 'downloads';

const TABS: { id: TabId; labelKey: TranslationKey }[] = [
  { id: 'prepare', labelKey: 'adminDocumentDownloadsTabPrepare' },
  { id: 'downloads', labelKey: 'adminDocumentDownloadsTabDownloads' },
];

/**
 * The Download documents page (`download_candidate_documents`, developers by
 * default), in two tabs: Prepare download (choose candidates and ask for a ZIP)
 * and Downloads (the ZIPs asked for, to download once ready). Asking for a ZIP
 * opens Downloads; a count of ready ZIPs on the tab and a line on the Prepare
 * tab say when something waits. Both tabs stay mounted so choices survive a
 * visit to the other.
 */
export function DocumentDownloadsPage() {
  const { t, language } = useLanguage();
  const [active, setActive] = useState<TabId>('prepare');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // The newest ZIPs: the same first page the Downloads tab shows, kept fresh while any is being prepared.
  const recent = useDocumentDownloadHistory(1);
  const ready = (recent.data?.downloads ?? []).filter((download) => download.status === 'ready').length;

  const select = (index: number) => setActive(TABS[index].id);
  const readyCount = formatNumber(ready, language);

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      <div className="admin-page-hero relative mb-5 overflow-hidden rounded-2xl bg-brand shadow-md">
        <div aria-hidden="true" className="absolute -right-14 -top-20 h-52 w-52 rounded-full border-[28px] border-white/10" />
        <div aria-hidden="true" className="absolute -bottom-16 right-40 h-36 w-36 rounded-full bg-white/5" />
        <div className="relative flex items-center gap-4 px-6 py-7 lg:px-8">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white">
            <FolderDown className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="max-w-3xl">
            <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-white/70">{t('adminDocumentDownloadsEyebrow')}</p>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{t('adminDocumentDownloadsTitle')}</h1>
            <p className="mt-1 text-sm leading-6 text-white/80">{t('adminDocumentDownloadsSubtitle')}</p>
          </div>
        </div>
      </div>

      <div role="tablist" aria-label={t('adminDocumentDownloadsTabsLabel')} className="mb-5 inline-flex gap-1 rounded-xl border border-border bg-surface p-1">
        {TABS.map(({ id, labelKey }, index) => (
          <button
            key={id}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`document-downloads-tab-${id}`}
            aria-controls={`document-downloads-panel-${id}`}
            aria-selected={active === id}
            tabIndex={active === id ? 0 : -1}
            onClick={() => select(index)}
            onKeyDown={(event) => {
              const step = { ArrowRight: language === 'ur' ? -1 : 1, ArrowLeft: language === 'ur' ? 1 : -1 }[event.key];
              let target: number | undefined;
              if (event.key === 'Home') target = 0;
              if (event.key === 'End') target = TABS.length - 1;
              if (step !== undefined) target = (index + step + TABS.length) % TABS.length;
              if (target === undefined) return;
              event.preventDefault();
              select(target);
              tabRefs.current[target]?.focus();
            }}
            className={`rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === id ? 'bg-brand text-white shadow-sm' : 'text-text-secondary hover:bg-surface-sunken'}`}
          >
            {id === 'downloads' && ready > 0 ? interpolate(t('adminDocumentDownloadsTabDownloadsReady'), { count: readyCount }) : t(labelKey)}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="document-downloads-panel-prepare" aria-labelledby="document-downloads-tab-prepare" hidden={active !== 'prepare'}>
        {ready > 0 ? (
          <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success/30 bg-success-subtle px-4 py-3 text-sm text-text-primary">
            <p className="font-semibold">{ready === 1 ? t('adminDocumentDownloadsReadyBannerOne') : interpolate(t('adminDocumentDownloadsReadyBannerMany'), { count: readyCount })}</p>
            <button type="button" onClick={() => setActive('downloads')} className="font-semibold text-brand hover:underline">
              {t('adminDocumentDownloadsViewDownloads')}
            </button>
          </div>
        ) : null}
        <CandidatePicker onStarted={() => setActive('downloads')} />
      </div>
      <div role="tabpanel" id="document-downloads-panel-downloads" aria-labelledby="document-downloads-tab-downloads" hidden={active !== 'downloads'}>
        <DownloadHistory />
      </div>
    </div>
  );
}
