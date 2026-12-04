import { useState } from 'react';
import { workflowStageLabelKey } from '../../../../../../shared/adminCandidates/workflowStageLabels';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Card, DataTable, EmptyState, Pagination, type DataTableColumn } from '../../../../design-system';
import type { AppAnnouncement } from '../../../../lib/admin-app-notifications-client';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useCountries } from '../../candidates/hooks/useReferenceData';
import { useSentAppAnnouncements } from '../hooks/useAppNotifications';

/** What was sent, to whom, and by whom; newest first. */
export function SentMessageList() {
  const { t, language } = useLanguage();
  const [page, setPage] = useState(1);
  const sent = useSentAppAnnouncements(page);
  const countries = useCountries();

  const audienceText = ({ audience }: AppAnnouncement) => {
    if (audience.candidate) return audience.candidate.fullName;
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
      render: (row) => {
        // A message may be written in one language only, so fall back to the other.
        const title = language === 'ur' ? row.titleUr ?? row.titleEn : row.titleEn ?? row.titleUr;
        const body = language === 'ur' ? row.bodyUr ?? row.bodyEn : row.bodyEn ?? row.bodyUr;
        return (
          <div className="min-w-48 max-w-md whitespace-normal text-start">
            {title ? <p dir="auto" className="font-medium text-text-primary">{title}</p> : null}
            <p dir="auto" className="mt-0.5 text-sm text-text-secondary">{body}</p>
          </div>
        );
      },
    },
    { key: 'audience', header: t('adminAppNotificationsColumnAudience'), render: audienceText },
    { key: 'count', header: t('adminAppNotificationsColumnRecipients'), render: (row) => formatNumber(row.recipientCount, language) },
    {
      key: 'by',
      header: t('adminAppNotificationsColumnBy'),
      render: (row) => (row.createdBy ? staffActorLabel(row.createdBy, t) : t('adminCommunicationSystemActor')),
    },
  ];

  return (
    <section aria-labelledby="app-notifications-sent">
      <h2 id="app-notifications-sent" className="mb-3 font-semibold text-text-primary">{t('adminAppNotificationsHistoryTitle')}</h2>
      <QueryStateView query={sent}>
        {(sent.data?.announcements ?? []).length === 0 ? (
          <EmptyState title={t('adminAppNotificationsHistoryEmptyTitle')} description={t('adminAppNotificationsHistoryEmptyDescription')} />
        ) : (
          <>
            <Card noPadding className="min-w-0 overflow-hidden">
              <DataTable columns={columns} rows={sent.data?.announcements ?? []} getRowId={(row) => row.id} />
            </Card>
            {sent.data && sent.data.totalPages > 1 ? (
              <div className="mt-4">
                <Pagination page={sent.data.page} pageCount={sent.data.totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
              </div>
            ) : null}
          </>
        )}
      </QueryStateView>
    </section>
  );
}
