import { useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { formatFileSize } from '../../../../../../shared/candidateDocuments/formatting';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, Button, Card, DataTable, EmptyState, Pagination, ProgressBar, toast, ValidationMessage, type DataTableColumn } from '../../../../design-system';
import type { DocumentDownload } from '../../../../lib/admin-document-downloads-client';
import { resolveDocumentAccessUrl } from '../../../../lib/resolveDocumentAccessUrl';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useDocumentDownloadAccess, useDocumentDownloadHistory, useRetryDocumentDownload } from '../hooks/useDocumentDownloads';
import { openDownloadLink } from './downloadLink';

/** Two shades, taken in turn, so two split requests next to each other still read as two. */
const GROUP_SHADES = ['bg-brand-subtle/45 hover:bg-brand-subtle/60', 'bg-warning-subtle/55 hover:bg-warning-subtle/70'];

/** Each split request's shade, by its order on the page; a single ZIP gets none. */
function groupShades(downloads: DocumentDownload[]): Map<string, string> {
  const shades = new Map<string, string>();
  downloads.forEach((row) => {
    if (row.partCount > 1 && !shades.has(row.groupId)) shades.set(row.groupId, GROUP_SHADES[shades.size % GROUP_SHADES.length]);
  });
  return shades;
}

/**
 * The Downloads tab: the ZIPs asked for in the working campaign, newest first.
 * Queued, then preparing with its progress, then Download ZIP for two days; a
 * failed one can be retried and an expired one prepared again. The parts of one
 * request come together, part 1 first, shaded alike and labelled.
 */
export function DownloadHistory() {
  const { t, language } = useLanguage();
  const [page, setPage] = useState(1);
  const history = useDocumentDownloadHistory(page);
  const access = useDocumentDownloadAccess();
  const retry = useRetryDocumentDownload();
  const [failed, setFailed] = useState<string | null>(null);
  const when = (value: string) => formatDate(value, language, { dateStyle: 'medium', timeStyle: 'short' });
  const number = (value: number) => formatNumber(value, language);
  const downloads = history.data?.downloads ?? [];
  const shades = groupShades(downloads);

  const download = (row: DocumentDownload) => {
    setFailed(null);
    access.mutate(row.id, {
      onSuccess: ({ url }) => {
        const resolved = resolveDocumentAccessUrl(url, import.meta.env.VITE_API_BASE_URL ?? '');
        if (resolved) openDownloadLink(resolved);
        else setFailed(t('somethingWentWrong'));
      },
      onError: (error) => setFailed(error.message || t('somethingWentWrong')),
    });
  };

  const askAgain = (row: DocumentDownload) => {
    setFailed(null);
    retry.mutate(row.id, {
      onSuccess: () => toast.success(t('adminDocumentDownloadsStartedToast')),
      onError: (error) => setFailed(error.message || t('somethingWentWrong')),
    });
  };

  // Only the server's own count of candidates done: no percentage is invented while it waits to start.
  const status = (row: DocumentDownload) => {
    if (row.status === 'queued') return <Badge tone="info">{t('adminDocumentDownloadsStatusQueued')}</Badge>;
    if (row.status === 'building') {
      const text = interpolate(t('adminDocumentDownloadsStatusBuilding'), { done: number(row.processedCount), total: number(row.candidateCount) });
      return (
        <div className="min-w-40">
          <ProgressBar value={(row.processedCount / row.candidateCount) * 100} label={text} displayText={text} />
        </div>
      );
    }
    if (row.status === 'ready') {
      return (
        <div className="flex items-center gap-2 whitespace-nowrap">
          <Badge tone="success">{t('adminDocumentDownloadsStatusReady')}</Badge>
          {row.expiresAt ? (
            <span className="text-sm text-text-secondary">{interpolate(t('adminDocumentDownloadsAvailableUntil'), { date: when(row.expiresAt) })}</span>
          ) : null}
        </div>
      );
    }
    if (row.status === 'expired') return <Badge tone="neutral">{t('adminDocumentDownloadsStatusExpired')}</Badge>;
    return <Badge tone="danger">{t('adminDocumentDownloadsStatusFailed')}</Badge>;
  };

  const columns: DataTableColumn<DocumentDownload>[] = [
    { key: 'requested', header: t('adminDocumentDownloadsColumnRequested'), cellClassName: 'whitespace-nowrap', render: (row) => when(row.createdAt) },
    {
      key: 'part',
      header: t('adminDocumentDownloadsColumnPart'),
      cellClassName: 'whitespace-nowrap',
      render: (row) =>
        row.partCount > 1 ? (
          <Badge tone="info">{interpolate(t('adminDocumentDownloadsPart'), { part: number(row.partNumber), total: number(row.partCount) })}</Badge>
        ) : null,
    },
    { key: 'by', header: t('adminDocumentDownloadsColumnBy'), render: (row) => (row.requestedBy ? staffActorLabel(row.requestedBy, t) : t('notAvailable')) },
    {
      key: 'candidates',
      header: t('adminDocumentDownloadsColumnCandidates'),
      render: (row) => number(row.candidateCount),
    },
    {
      key: 'set',
      header: t('adminDocumentDownloadsColumnSet'),
      render: (row) => (
        <div className="whitespace-normal">
          <p>{t(row.documentSet === 'verified' ? 'adminDocumentDownloadsSetVerified' : 'adminDocumentDownloadsSetAll')}</p>
          {row.candidateSet === 'everyone' ? <p className="text-xs text-text-secondary">{t('adminDocumentDownloadsEmptyFolders')}</p> : null}
        </div>
      ),
    },
    { key: 'status', header: t('adminDocumentDownloadsColumnStatus'), render: status },
    {
      key: 'size',
      header: t('adminDocumentDownloadsColumnSize'),
      cellClassName: 'whitespace-nowrap',
      render: (row) => formatFileSize(row.byteSize ?? row.estimatedByteSize, language),
    },
    {
      key: 'action',
      header: t('adminDocumentDownloadsColumnAction'),
      render: (row) => {
        const label = (key: 'adminDocumentDownloadsDownloadLabel' | 'adminDocumentDownloadsRetryLabel' | 'adminDocumentDownloadsPrepareAgainLabel') =>
          interpolate(t(key), { date: when(row.createdAt) });
        if (row.status === 'ready') {
          return (
            <Button size="sm" onClick={() => download(row)} loading={access.isPending && access.variables === row.id} aria-label={label('adminDocumentDownloadsDownloadLabel')}>
              <Download className="me-1.5 h-4 w-4" aria-hidden="true" />
              {t('adminDocumentDownloadsDownloadZip')}
            </Button>
          );
        }
        if (row.status !== 'failed' && row.status !== 'expired') return null;
        const failedRow = row.status === 'failed';
        return (
          <Button
            size="sm"
            variant="outline"
            onClick={() => askAgain(row)}
            loading={retry.isPending && retry.variables === row.id}
            disabled={retry.isPending}
            aria-label={label(failedRow ? 'adminDocumentDownloadsRetryLabel' : 'adminDocumentDownloadsPrepareAgainLabel')}
          >
            <RotateCcw className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t(failedRow ? 'adminDocumentDownloadsRetry' : 'adminDocumentDownloadsPrepareAgain')}
          </Button>
        );
      },
    },
  ];

  return (
    <section aria-labelledby="document-downloads-history">
      <h2 id="document-downloads-history" className="font-semibold text-text-primary">{t('adminDocumentDownloadsHistoryTitle')}</h2>
      <p className="mb-3 mt-1 text-sm text-text-secondary">{t('adminDocumentDownloadsHistoryDescription')}</p>
      {failed ? (
        <div className="mb-3">
          <ValidationMessage>{failed}</ValidationMessage>
        </div>
      ) : null}
      <QueryStateView query={history}>
        {downloads.length === 0 ? (
          <EmptyState title={t('adminDocumentDownloadsHistoryEmptyTitle')} description={t('adminDocumentDownloadsHistoryEmptyDescription')} />
        ) : (
          <>
            <Card noPadding className="min-w-0 overflow-hidden">
              <DataTable columns={columns} rows={downloads} getRowId={(row) => row.id} rowClassName={(row) => shades.get(row.groupId)} />
            </Card>
            {history.data && history.data.totalPages > 1 ? (
              <div className="mt-4">
                <Pagination page={history.data.page} pageCount={history.data.totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
              </div>
            ) : null}
          </>
        )}
      </QueryStateView>
    </section>
  );
}
