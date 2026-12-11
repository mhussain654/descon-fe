import { useState } from 'react';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Card, DataTable, EmptyState, Pagination, type DataTableColumn } from '../../../../design-system';
import type { BulkStageUpdate } from '../../../../lib/admin-bulk-stage-updates-client';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useBulkStageUpdate, useBulkStageUpdateHistory } from '../hooks/useBulkStageUpdates';
import { BulkStageStatusBadge, BulkStageUpdateResult } from './BulkStageUpdateResult';

/** One move opened from the history, with who was skipped and why. */
function BulkStageUpdateDetail({ id }: { id: string }) {
  const update = useBulkStageUpdate(id);
  return (
    <QueryStateView query={update}>
      {update.data ? <BulkStageUpdateResult update={update.data} /> : null}
    </QueryStateView>
  );
}

/** The History tab: moves in the working campaign, newest first; Details shows one move's results. */
export function BulkStageUpdateHistory({ active }: { active: boolean }) {
  const { t, language } = useLanguage();
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string>();
  const history = useBulkStageUpdateHistory(page, active);
  const number = (value: number) => formatNumber(value, language);
  const rows = history.data?.updates ?? [];

  const columns: DataTableColumn<BulkStageUpdate>[] = [
    {
      key: 'when',
      header: t('adminBulkStageHistoryWhen'),
      render: (row) => formatDate(row.createdAt, language, { dateStyle: 'medium', timeStyle: 'short' }),
    },
    { key: 'by', header: t('adminBulkStageHistoryBy'), render: (row) => (row.createdBy ? staffActorLabel(row.createdBy, t) : t('notAvailable')) },
    { key: 'move', header: t('adminBulkStageHistoryMove'), render: (row) => `${row.fromStage.name} → ${row.toStage.name}` },
    {
      key: 'result',
      header: t('adminBulkStageHistoryResult'),
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          <BulkStageStatusBadge status={row.status} />
          <span className="text-sm">
            {interpolate(t('adminBulkStageProgress'), {
              moved: number(row.movedCount),
              skipped: number(row.skippedCount),
              total: number(row.candidateCount),
            })}
          </span>
        </div>
      ),
    },
    {
      key: 'details',
      header: t('adminBulkStageHistoryDetails'),
      render: (row) => (
        <Button variant="outline" size="sm" aria-expanded={openId === row.id} onClick={() => setOpenId(openId === row.id ? undefined : row.id)}>
          {openId === row.id ? t('adminBulkStageHideDetails') : t('adminBulkStageShowDetails')}
        </Button>
      ),
    },
  ];

  return (
    <QueryStateView query={history}>
      {rows.length === 0 ? (
        <EmptyState title={t('adminBulkStageHistoryEmptyTitle')} description={t('adminBulkStageHistoryEmptyDescription')} />
      ) : (
        <>
          {openId ? (
            <Card className="mb-5 p-5">
              <BulkStageUpdateDetail id={openId} />
            </Card>
          ) : null}
          <Card noPadding className="mb-5 min-w-0 overflow-hidden">
            <DataTable columns={columns} rows={rows} getRowId={(row) => row.id} />
          </Card>
          {history.data && history.data.totalPages > 1 ? (
            <Pagination page={history.data.page} pageCount={history.data.totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
          ) : null}
        </>
      )}
    </QueryStateView>
  );
}
