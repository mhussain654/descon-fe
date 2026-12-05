import { useState } from 'react';
import { Link } from 'react-router';
import { formatDate } from '../../../../../../shared/i18n/locale';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { DataTable, EmptyState, Pagination, type DataTableColumn } from '../../../../design-system';
import type { AppAnnouncementRecipient } from '../../../../lib/admin-app-notifications-client';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useAppAnnouncementRecipients } from '../hooks/useAppNotifications';

export function AnnouncementRecipients({ announcementId, sentBy }: { announcementId: string; sentBy: string }) {
  const { t, language } = useLanguage();
  const [page, setPage] = useState(1);
  const query = useAppAnnouncementRecipients(announcementId, page);
  const rows = query.data?.recipients ?? [];
  const columns: DataTableColumn<AppAnnouncementRecipient>[] = [
    {
      key: 'candidate', header: t('adminAppNotificationsColumnCandidate'),
      render: (row) => (
        <Link to={`/admin/candidates/${encodeURIComponent(row.candidate.id)}`} className="font-semibold text-brand hover:underline">
          {row.candidate.fullName}
        </Link>
      ),
    },
    {
      key: 'mobileNumber', header: t('adminAppNotificationsColumnMobile'),
      render: (row) => <span dir="ltr" className="whitespace-nowrap">{row.candidate.mobileNumber}</span>,
    },
    {
      key: 'cnic', header: t('adminAppNotificationsColumnCnic'),
      render: (row) => <span dir="ltr" className="whitespace-nowrap">{row.candidate.cnic}</span>,
    },
    {
      key: 'sentAt', header: t('adminAppNotificationsColumnSentAt'),
      render: (row) => formatDate(row.sentAt, language, { dateStyle: 'medium', timeStyle: 'short' }),
    },
    { key: 'sentBy', header: t('adminAppNotificationsColumnBy'), render: () => sentBy },
  ];

  return (
    <QueryStateView query={query}>
      {rows.length === 0 ? <EmptyState title={t('adminAppNotificationsRecipientsEmpty')} /> : (
        <div className="min-w-0">
          <DataTable columns={columns} rows={rows} getRowId={(row) => row.id} />
          {query.data && query.data.totalPages > 1 ? (
            <div className="mt-4">
              <Pagination page={query.data.page} pageCount={query.data.totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
            </div>
          ) : null}
        </div>
      )}
    </QueryStateView>
  );
}
