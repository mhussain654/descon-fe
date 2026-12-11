import { Link } from 'react-router';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { bulkReasonLabelKey } from '../../../../../../shared/adminBulkStageUpdates/labels';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, ProgressBar } from '../../../../design-system';
import type { BulkStageUpdate, BulkStageUpdateStatus } from '../../../../lib/admin-bulk-stage-updates-client';

const STATUS_KEYS: Record<BulkStageUpdateStatus, TranslationKey> = {
  queued: 'adminBulkStageStatusQueued',
  running: 'adminBulkStageStatusRunning',
  completed: 'adminBulkStageStatusCompleted',
};

export function BulkStageStatusBadge({ status }: { status: BulkStageUpdateStatus }) {
  const { t } = useLanguage();
  return <Badge tone={status === 'completed' ? 'success' : 'info'}>{t(STATUS_KEYS[status])}</Badge>;
}

/** One move's progress, then who was skipped and why (moved candidates are counted, not listed). */
export function BulkStageUpdateResult({ update }: { update: BulkStageUpdate }) {
  const { t, language } = useLanguage();
  const number = (value: number) => formatNumber(value, language);
  const percent = update.candidateCount ? Math.round((update.processedCount / update.candidateCount) * 100) : 0;
  const skipped = (update.items ?? []).filter((item) => item.status === 'skipped');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <BulkStageStatusBadge status={update.status} />
        <span className="font-semibold text-text-primary">
          {update.fromStage.name} → {update.toStage.name}
        </span>
      </div>
      <ProgressBar
        value={percent}
        label={t('adminBulkStageProgressLabel')}
        displayText={interpolate(t('adminBulkStageProgress'), {
          moved: number(update.movedCount),
          skipped: number(update.skippedCount),
          total: number(update.candidateCount),
        })}
      />
      {skipped.length > 0 ? (
        <div>
          <p className="mb-1 text-sm font-semibold text-text-primary">{t('adminBulkStageSkippedTitle')}</p>
          <ul className="divide-y divide-border rounded-xl border border-border text-sm">
            {skipped.map((item) => (
              <li key={item.candidate.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>
                  <Link to={`/admin/candidates/${encodeURIComponent(item.candidate.id)}`} className="font-semibold text-brand hover:underline">
                    {item.candidate.fullName}
                  </Link>{' '}
                  <span dir="ltr" className="text-text-secondary">
                    {item.candidate.cnic}
                  </span>
                </span>
                <span className="text-text-secondary">{t(bulkReasonLabelKey(item.skipReason ?? '') as TranslationKey)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
