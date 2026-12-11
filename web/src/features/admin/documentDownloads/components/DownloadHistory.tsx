import { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Trash2 } from 'lucide-react';
import { formatFileSize } from '../../../../../../shared/candidateDocuments/formatting';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, Pagination, ProgressBar, toast, ValidationMessage, type DataTableColumn } from '../../../../design-system';
import type { DocumentDownload } from '../../../../lib/admin-document-downloads-client';
import { resolveDocumentAccessUrl } from '../../../../lib/resolveDocumentAccessUrl';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useDeleteDocumentDownload, useDocumentDownloadAccess, useDocumentDownloadHistory, useRetryDocumentDownload } from '../hooks/useDocumentDownloads';
import { openDownloadLink } from './downloadLink';

/** Two looks, taken in turn -- a shade and a coloured bar down the start -- so two split requests next to each other still read as two. */
const GROUP_STYLES = [
  'download-group download-group-brand bg-brand-subtle/45 hover:bg-brand-subtle/60 border-s-4 border-s-brand',
  'download-group download-group-warning bg-warning-subtle/55 hover:bg-warning-subtle/70 border-s-4 border-s-warning',
];

/** Each split request's look, by its order on the page; a single ZIP gets none. */
function groupStyles(downloads: DocumentDownload[]): Map<string, string> {
  const styles = new Map<string, string>();
  downloads.forEach((row) => {
    if (row.partCount > 1 && !styles.has(row.groupId)) styles.set(row.groupId, GROUP_STYLES[styles.size % GROUP_STYLES.length]);
  });
  return styles;
}

/** The ZIPs on the page by request, in order: the parts of one request are listed together. */
function groupDownloads(downloads: DocumentDownload[]): Map<string, DocumentDownload[]> {
  const groups = new Map<string, DocumentDownload[]>();
  downloads.forEach((row) => groups.set(row.groupId, [...(groups.get(row.groupId) ?? []), row]));
  return groups;
}

/** A pause between the files of Download all, so the browser takes each as its own download. */
const DOWNLOAD_ALL_GAP_MS = 800;

/**
 * The Downloads tab: the ZIPs asked for in the working campaign, newest first.
 * Queued, then preparing with its progress, then Download ZIP for two days; a
 * failed one can be retried, an expired or deleted one prepared again, and a
 * ready one deleted at once (after a confirmation) to free the server's disk.
 * The parts of one request come together under a heading of their own -- who, which documents,
 * how many files and how many are ready, with Download all once every part is
 * -- part 1 first, shaded alike with a coloured bar and labelled.
 */
export function DownloadHistory() {
  const { t, language } = useLanguage();
  // Deleting is permanent, so it has a permission of its own (developer-only by default).
  const canDelete = useStaffAuth().hasPermission('delete_candidate_document_zips');
  const [page, setPage] = useState(1);
  const history = useDocumentDownloadHistory(page);
  const access = useDocumentDownloadAccess();
  const retry = useRetryDocumentDownload();
  const remove = useDeleteDocumentDownload();
  const [deleting, setDeleting] = useState<DocumentDownload | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const when = (value: string) => formatDate(value, language, { dateStyle: 'medium', timeStyle: 'short' });
  const number = (value: number) => formatNumber(value, language);
  const downloads = history.data?.downloads ?? [];
  const styles = groupStyles(downloads);
  const groups = groupDownloads(downloads);
  const [downloadingAll, setDownloadingAll] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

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

  /** Starts each part's download in turn, each through its own short-lived link. */
  const downloadAll = async (parts: DocumentDownload[]) => {
    setFailed(null);
    setDownloadingAll(parts[0].groupId);
    try {
      for (const [index, part] of parts.entries()) {
        if (index > 0) await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_ALL_GAP_MS));
        if (!mounted.current) return;
        const { url } = await access.mutateAsync(part.id);
        const resolved = resolveDocumentAccessUrl(url, import.meta.env.VITE_API_BASE_URL ?? '');
        if (!resolved) throw new Error(t('somethingWentWrong'));
        openDownloadLink(resolved);
      }
    } catch (error) {
      if (mounted.current) setFailed((error as { message?: string }).message || t('somethingWentWrong'));
    } finally {
      if (mounted.current) setDownloadingAll(null);
    }
  };

  const requester = (row: DocumentDownload) => (row.requestedBy ? staffActorLabel(row.requestedBy, t) : t('notAvailable'));
  const documentSet = (row: DocumentDownload) => t(row.documentSet === 'verified' ? 'adminDocumentDownloadsSetVerified' : 'adminDocumentDownloadsSetAll');
  /** The document types chosen, or nothing when the ZIP holds every type. */
  const documentTypes = (row: DocumentDownload) =>
    row.documentTypes.length ? interpolate(t('adminDocumentDownloadsOnlyTypes'), { types: row.documentTypes.map((type) => type.name).join(', ') }) : null;

  /** The heading above a split request's first part: what was asked for, how far it is, and Download all. */
  const requestHeader = (row: DocumentDownload, index: number) => {
    const parts = groups.get(row.groupId) ?? [row];
    if (row.partCount < 2 || (index > 0 && downloads[index - 1].groupId === row.groupId)) return null;
    const complete = parts.length === row.partCount;
    const ready = parts.filter((part) => part.status === 'ready').length;
    const details = [
      documentSet(row),
      documentTypes(row),
      row.candidateSet === 'everyone' ? t('adminDocumentDownloadsEmptyFolders') : null,
      complete ? interpolate(t('adminDocumentDownloadsRequestCandidates'), { count: number(parts.reduce((total, part) => total + part.candidateCount, 0)) }) : null,
      interpolate(t('adminDocumentDownloadsRequestFiles'), { count: number(row.partCount) }),
      interpolate(t('adminDocumentDownloadsRequestReady'), { ready: number(ready), total: number(row.partCount) }),
    ].filter(Boolean);
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 whitespace-normal">
        <div className="min-w-0">
          <p className="font-semibold text-text-primary">
            {when(row.createdAt)} · {requester(row)}
          </p>
          <p className="text-sm text-text-secondary">{details.join(' · ')}</p>
        </div>
        {complete && ready === row.partCount ? (
          <Button
            size="sm"
            className="max-sm:w-full"
            onClick={() => void downloadAll(parts)}
            loading={downloadingAll === row.groupId}
            disabled={downloadingAll !== null}
            aria-label={interpolate(t('adminDocumentDownloadsDownloadAllLabel'), { count: number(row.partCount), date: when(row.createdAt) })}
          >
            <Download className="me-1.5 h-4 w-4" aria-hidden="true" />
            {interpolate(t('adminDocumentDownloadsDownloadAll'), { count: number(row.partCount) })}
          </Button>
        ) : null}
      </div>
    );
  };

  const startDelete = (row: DocumentDownload) => {
    remove.reset();
    setDeleting(row);
  };

  /** After the confirmation: the file goes from the server at once; the row stays as history. */
  const confirmDelete = () => {
    if (!deleting) return;
    remove.mutate(deleting.id, {
      onSuccess: () => {
        setDeleting(null);
        toast.success(t('adminDocumentDownloadsDeletedToast'));
      },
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
        <div className="min-w-32">
          <ProgressBar value={(row.processedCount / row.candidateCount) * 100} label={text} displayText={text} />
        </div>
      );
    }
    if (row.status === 'ready') {
      return (
        <div className="flex flex-col items-start gap-1 max-sm:items-end">
          <Badge tone="success">{t('adminDocumentDownloadsStatusReady')}</Badge>
          {row.expiresAt ? (
            <span className="text-xs text-text-secondary xl:whitespace-nowrap">{interpolate(t('adminDocumentDownloadsAvailableUntil'), { date: when(row.expiresAt) })}</span>
          ) : null}
        </div>
      );
    }
    if (row.status === 'expired') return <Badge tone="neutral">{t('adminDocumentDownloadsStatusExpired')}</Badge>;
    if (row.status === 'deleted') return <Badge tone="neutral">{t('adminDocumentDownloadsStatusDeleted')}</Badge>;
    return <Badge tone="danger">{t('adminDocumentDownloadsStatusFailed')}</Badge>;
  };

  /** A split request's look, plus where the row sits in it, so a phone can draw the request's parts as one card. */
  const groupRowClassName = (row: DocumentDownload, index: number) => {
    const look = styles.get(row.groupId);
    if (!look) return undefined;
    return downloads[index + 1]?.groupId === row.groupId ? look : `${look} download-group-last`;
  };

  const columns: DataTableColumn<DocumentDownload>[] = [
    {
      key: 'requested',
      header: t('adminDocumentDownloadsColumnRequested'),
      // A split request's parts say which part they are where a single ZIP says when it was asked for.
      // On a wide screen the single ZIP's requester and document set sit under the date, which frees two columns the parts would leave empty;
      // a phone shows them as their own By and Documents lines instead.
      render: (row) =>
        row.partCount > 1 ? (
          <Badge tone="info">{interpolate(t('adminDocumentDownloadsPart'), { part: number(row.partNumber), total: number(row.partCount) })}</Badge>
        ) : (
          <>
            <span className="whitespace-nowrap">{when(row.createdAt)}</span>
            <span className="mt-0.5 hidden whitespace-normal text-xs text-text-secondary sm:block">
              {[requester(row), documentSet(row), documentTypes(row), row.candidateSet === 'everyone' ? t('adminDocumentDownloadsEmptyFolders') : null]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </>
        ),
    },
    {
      key: 'by',
      header: t('adminDocumentDownloadsColumnBy'),
      headerClassName: 'sm:hidden',
      cellClassName: 'sm:hidden',
      render: (row) => (row.partCount > 1 ? null : requester(row)),
    },
    {
      key: 'candidates',
      header: t('adminDocumentDownloadsColumnCandidates'),
      render: (row) => number(row.candidateCount),
    },
    {
      key: 'set',
      header: t('adminDocumentDownloadsColumnSet'),
      headerClassName: 'sm:hidden',
      cellClassName: 'sm:hidden',
      render: (row) =>
        row.partCount > 1 ? null : (
          <div className="whitespace-normal">
            <p>{documentSet(row)}</p>
            {row.documentTypes.length ? <p className="text-xs text-text-secondary">{documentTypes(row)}</p> : null}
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
      phoneFullWidth: true,
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const label = (
          key: 'adminDocumentDownloadsDownloadLabel' | 'adminDocumentDownloadsDeleteLabel' | 'adminDocumentDownloadsRetryLabel' | 'adminDocumentDownloadsPrepareAgainLabel'
        ) => interpolate(t(key), { date: when(row.createdAt) });
        if (row.status === 'ready') {
          return (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-1 xl:flex xl:flex-nowrap xl:items-center">
              <Button size="sm" onClick={() => download(row)} loading={access.isPending && access.variables === row.id} aria-label={label('adminDocumentDownloadsDownloadLabel')}>
                <Download className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t('adminDocumentDownloadsDownloadZip')}
              </Button>
              {canDelete ? (
                <Button size="sm" variant="destructive" onClick={() => startDelete(row)} aria-label={label('adminDocumentDownloadsDeleteLabel')}>
                  <Trash2 className="me-1.5 h-4 w-4" aria-hidden="true" />
                  {t('adminDocumentDownloadsDelete')}
                </Button>
              ) : null}
            </div>
          );
        }
        if (row.status !== 'failed' && row.status !== 'expired' && row.status !== 'deleted') return null;
        const failedRow = row.status === 'failed';
        return (
          <Button
            size="sm"
            variant="outline"
            className="max-sm:w-full"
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
              <DataTable columns={columns} rows={downloads} getRowId={(row) => row.id} rowClassName={groupRowClassName} rowHeader={requestHeader} />
            </Card>
            {history.data && history.data.totalPages > 1 ? (
              <div className="mt-4">
                <Pagination page={history.data.page} pageCount={history.data.totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
              </div>
            ) : null}
          </>
        )}
      </QueryStateView>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => (!open && !remove.isPending ? (setDeleting(null), remove.reset()) : undefined)}
        title={t('adminDocumentDownloadsDeleteConfirmTitle')}
        description={t('adminDocumentDownloadsDeleteConfirmDescription')}
        confirmLabel={t('adminDocumentDownloadsDeleteConfirmAction')}
        cancelLabel={t('adminDocumentReviewCancelAction')}
        closeLabel={t('dsClose')}
        onConfirm={confirmDelete}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
      >
        {remove.isError ? <ValidationMessage>{remove.error.message || t('somethingWentWrong')}</ValidationMessage> : null}
      </ConfirmDialog>
    </section>
  );
}
