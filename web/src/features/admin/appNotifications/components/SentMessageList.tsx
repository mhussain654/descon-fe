import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { workflowStageLabelKey } from '../../../../../../shared/adminCandidates/workflowStageLabels';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Card, DataTable, EmptyState, Pagination, type DataTableColumn } from '../../../../design-system';
import type { AppAnnouncement } from '../../../../lib/admin-app-notifications-client';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useCountries } from '../../candidates/hooks/useReferenceData';
import { useSentAppAnnouncements } from '../hooks/useAppNotifications';
import { MessageText } from './MessageText';

/** What was sent, to whom, and by whom; newest first. The number of candidates opens who they were. */
export function SentMessageList() {
  const { t, language } = useLanguage();
  const [page, setPage] = useState(1);
  const sent = useSentAppAnnouncements(page);
  const countries = useCountries();
  const navigate = useNavigate();
  const detailPath = (id: string) => `/admin/app-notifications/messages/${encodeURIComponent(id)}`;

  const audienceText = ({ audience }: AppAnnouncement) => {
    if (audience.candidate) {
      return (
        <Link onClick={(event) => event.stopPropagation()} to={`/admin/candidates/${encodeURIComponent(audience.candidate.id)}`} className="font-semibold text-brand hover:underline">
          {audience.candidate.fullName}
        </Link>
      );
    }
    if (audience.chosenCandidates) return t('adminAppNotificationsSendToChosen');
    const stageKey = audience.stageCode ? workflowStageLabelKey(audience.stageCode) : undefined;
    const parts = [
      audience.countryCode ? (countries.data ?? []).find((item) => item.code === audience.countryCode)?.name ?? audience.countryCode : undefined,
      stageKey ? t(stageKey) : audience.stageCode,
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : t('adminAppNotificationsSendToAll');
  };

  const columns: DataTableColumn<AppAnnouncement>[] = [
    {
      key: 'sent',
      header: t('adminAppNotificationsColumnSent'),
      render: (row) => formatDate(row.createdAt, language, { dateStyle: 'medium', timeStyle: 'short' }),
    },
    {
      key: 'message',
      header: t('adminAppNotificationsColumnMessage'),
      // A message may be written in one language only, so fall back to the other.
      render: (row) => (
        <MessageText
          title={language === 'ur' ? row.titleUr ?? row.titleEn : row.titleEn ?? row.titleUr}
          body={language === 'ur' ? row.bodyUr ?? row.bodyEn : row.bodyEn ?? row.bodyUr}
        />
      ),
    },
    { key: 'audience', header: t('adminAppNotificationsColumnAudience'), render: audienceText },
    {
      key: 'count',
      header: t('adminAppNotificationsColumnRecipients'),
      render: (row) => <span className="font-semibold">{formatNumber(row.recipientCount, language)}</span>,
    },
    {
      key: 'by',
      header: t('adminAppNotificationsColumnBy'),
      render: (row) => (row.createdBy ? staffActorLabel(row.createdBy, t) : t('adminCommunicationSystemActor')),
    },
    {
      key: 'details',
      header: t('adminAppNotificationsColumnActions'),
      render: (row) => (
        <Link
          to={detailPath(row.id)}
          onClick={(event) => event.stopPropagation()}
          className="inline-flex rounded-lg border border-border px-3 py-1.5 text-sm font-semibold text-brand hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('adminAppNotificationsDetailsAction')}
        </Link>
      ),
    },
  ];

  return (
    <QueryStateView query={sent}>
        {(sent.data?.announcements ?? []).length === 0 ? (
          <EmptyState title={t('adminAppNotificationsHistoryEmptyTitle')} description={t('adminAppNotificationsHistoryEmptyDescription')} />
        ) : (
          <>
            <Card noPadding className="min-w-0 overflow-hidden">
              <DataTable
                columns={columns}
                rows={sent.data?.announcements ?? []}
                getRowId={(row) => row.id}
                onRowClick={(row) => navigate(detailPath(row.id))}
                rowLabel={() => t('adminAppNotificationsOpenMessageDetails')}
              />
            </Card>
            {sent.data && sent.data.totalPages > 1 ? (
              <div className="mt-4">
                <Pagination page={sent.data.page} pageCount={sent.data.totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
              </div>
            ) : null}
          </>
        )}
    </QueryStateView>
  );
}
