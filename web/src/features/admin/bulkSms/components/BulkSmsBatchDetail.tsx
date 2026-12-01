import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, Card, DataTable, EmptyState, StatTile, type DataTableColumn } from '../../../../design-system';
import type { BulkSmsBatchItem } from '../../../../lib/admin-bulk-sms-client';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useBulkSmsBatch } from '../hooks/useBulkSmsBatches';
import { SMS_STATUS, bulkSmsErrorText, bulkSmsMessageName, bulkSmsStageName } from './bulkSmsLabels';

/** One bulk SMS: how many are waiting, sent, skipped or failed, and each candidate's SMS. Refreshes on its own while SMS are waiting. */
export function BulkSmsBatchDetail({ batchId }: { batchId: string }) {
  const { t, language } = useLanguage();
  const query = useBulkSmsBatch(batchId);
  const batch = query.data;
  const number = (value: number) => formatNumber(value, language);

  const columns: DataTableColumn<BulkSmsBatchItem>[] = [
    { key: 'name', header: t('adminBulkCallColumnName'), render: (item) => <span className="font-medium text-text-primary">{item.candidate.fullName}</span> },
    { key: 'phone', header: t('adminBulkCallColumnPhone'), render: (item) => <span dir="ltr">{item.candidate.mobileNumberMasked}</span> },
    {
      key: 'result',
      header: t('adminBulkCallItemColumnResult'),
      render: (item) => (
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={SMS_STATUS[item.status].tone}>{t(SMS_STATUS[item.status].key)}</Badge>
          {item.errorCode ? <span className="text-xs text-text-secondary">{bulkSmsErrorText(item.errorCode, t)}</span> : null}
        </div>
      ),
    },
    {
      key: 'sent',
      header: t('adminBulkSmsItemColumnSentAt'),
      render: (item) => (item.sentAt ? formatDate(item.sentAt, language, { dateStyle: 'medium', timeStyle: 'short' }) : t('notAvailable')),
    },
  ];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-5 sm:px-6 sm:py-6">
      <Link to="/admin/bulk-sms" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t('adminBulkSmsDetailBack')}
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight text-text-primary">{t('adminBulkSmsDetailTitle')}</h1>
      <QueryStateView query={query}>
        {batch ? (
          <>
            <p className="mb-5 mt-1 text-sm text-text-secondary">
              {bulkSmsMessageName(batch, t, language)} · {bulkSmsStageName(batch, t)} · {formatDate(batch.createdAt, language, { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
            <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatTile value={number(batch.counts.pending)} label={t('adminBulkCallItemQueued')} className="bg-info-subtle/55 text-info-emphasis" />
              <StatTile value={number(batch.counts.sent)} label={t('adminCandidateSmsStatusSent')} className="bg-success-subtle/55 text-success-emphasis" />
              <StatTile value={number(batch.counts.skipped)} label={t('adminBulkCallItemSkipped')} className="bg-warning-subtle/55 text-warning-emphasis" />
              <StatTile value={number(batch.counts.failed)} label={t('adminBulkCallItemFailed')} className="bg-danger-subtle/55 text-danger-emphasis" />
            </div>
            <p className="mb-3 text-xs text-text-secondary">{t('adminBulkSmsDetailHint')}</p>
            {(batch.items ?? []).length === 0 ? (
              <EmptyState title={t('adminBulkCallEmptyTitle')} description={t('adminBulkCallEmptyOther')} />
            ) : (
              <Card noPadding className="min-w-0 overflow-hidden">
                <DataTable columns={columns} rows={batch.items ?? []} getRowId={(item) => item.id} />
              </Card>
            )}
          </>
        ) : null}
      </QueryStateView>
    </div>
  );
}
