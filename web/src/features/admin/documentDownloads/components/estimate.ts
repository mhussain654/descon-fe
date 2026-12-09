import { formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { Language, TranslationKey } from '../../../../../../shared/i18n/translations';
import type { DocumentDownloadCandidatePage, FileTotals } from '../../../../../../shared/adminDocumentDownloads/types';

/** Even a tiny ZIP waits for the background job to start. */
const MINIMUM_SECONDS = 5;

type Rates = Pick<DocumentDownloadCandidatePage['limits'], 'secondsPerFile' | 'bytesPerSecond'>;

/** How long a ZIP of these files should take: a little per file fetched, plus the bytes written. */
export function preparationSeconds({ fileCount, byteSize }: FileTotals, { secondsPerFile, bytesPerSecond }: Rates): number {
  return Math.max(MINIMUM_SECONDS, Math.ceil(fileCount * secondsPerFile + byteSize / bytesPerSecond));
}

/** "45 sec" or "4 min", rounded up to whole minutes past one. */
export function preparationTime(totals: FileTotals, rates: Rates, t: (key: TranslationKey) => string, language: Language): string {
  const seconds = preparationSeconds(totals, rates);
  if (seconds < 60) return interpolate(t('adminDocumentDownloadsSeconds'), { count: formatNumber(seconds, language) });
  return interpolate(t('adminDocumentDownloadsMinutes'), { count: formatNumber(Math.ceil(seconds / 60), language) });
}
