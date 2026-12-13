import { Link } from 'react-router';
import { approvalSkipReasonKey } from '../../../../../../shared/adminDocumentApprovals/labels';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, Button, Card, ProgressBar, RetryBanner } from '../../../../design-system';
import { useApprovalBatch } from '../hooks/useReadyForApproval';

/** The progress of "Approve N candidates", then who was not approved and why. */
export function ApprovalBatchResult({ batchId, onDismiss }: { batchId: string; onDismiss: () => void }) {
  const { t, language } = useLanguage();
  const query = useApprovalBatch(batchId);
  const batch = query.data;
  const number = (value: number) => formatNumber(value, language);

  if (!batch) {
    return query.isError ? (
      <RetryBanner message={query.error.message || t('somethingWentWrong')} retryLabel={t('retry')} onRetry={() => query.refetch()} />
    ) : null;
  }

  const done = batch.status === 'completed';
  const skipped = batch.items.filter((item) => item.status === 'skipped');
  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-text-primary">
            {interpolate(t(done ? 'adminDocumentApprovalResultDoneTitle' : 'adminDocumentApprovalResultTitle'), {
              count: number(batch.candidateCount),
            })}
          </h2>
          <Badge tone={done ? 'success' : 'info'}>{t(done ? 'adminBulkStageStatusCompleted' : 'adminDocumentApprovalResultRunning')}</Badge>
        </div>
        {done ? (
          <Button type="button" variant="outline" size="sm" onClick={onDismiss}>
            {t('adminDocumentApprovalResultDismiss')}
          </Button>
        ) : null}
      </div>
      <ProgressBar
        value={batch.candidateCount ? Math.round((batch.processedCount / batch.candidateCount) * 100) : 0}
        label={t('adminDocumentApprovalResultProgressLabel')}
        displayText={interpolate(t('adminDocumentApprovalResultProgress'), {
          approved: number(batch.approvedCount),
          skipped: number(batch.skippedCount),
          total: number(batch.candidateCount),
        })}
      />
      {skipped.length > 0 ? (
        <div>
          <p className="mb-1 text-sm font-semibold text-text-primary">{t('adminDocumentApprovalResultSkippedTitle')}</p>
          <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border text-sm">
            {skipped.map((item) => (
              <li key={item.candidate.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <Link to={`/admin/candidates/${encodeURIComponent(item.candidate.id)}?tab=documents`} className="font-semibold text-brand hover:underline">
                  {item.candidate.fullName}
                </Link>
                <span className="text-text-secondary">{t(approvalSkipReasonKey(item.skipReason ?? ''))}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
