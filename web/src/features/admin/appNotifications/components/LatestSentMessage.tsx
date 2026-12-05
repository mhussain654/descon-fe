import { Link, useNavigate } from 'react-router';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Card, DataTable, type DataTableColumn } from '../../../../design-system';
import type { AppAnnouncement } from '../../../../lib/admin-app-notifications-client';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useSentAppAnnouncements } from '../hooks/useAppNotifications';
import { MessageText } from './MessageText';

/** The newest selected-campaign message, kept beside the compose workflow for immediate confirmation. */
export function LatestSentMessage() {
  const { t, language } = useLanguage();
  const sent = useSentAppAnnouncements(1);
  const message = sent.data?.announcements[0];
  const navigate = useNavigate();
  const detailPath = (id: string) => `/admin/app-notifications/messages/${encodeURIComponent(id)}`;
  const columns: DataTableColumn<AppAnnouncement>[] = [
    {
      key: 'message',
      header: t('adminAppNotificationsColumnMessage'),
      render: (row) => (
        <MessageText
          title={language === 'ur' ? row.titleUr ?? row.titleEn : row.titleEn ?? row.titleUr}
          body={language === 'ur' ? row.bodyUr ?? row.bodyEn : row.bodyEn ?? row.bodyUr}
        />
      ),
    },
    {
      key: 'count',
      header: t('adminAppNotificationsColumnRecipients'),
      render: (row) => <span className="font-semibold">{formatNumber(row.recipientCount, language)}</span>,
    },
    {
      key: 'sentAt',
      header: t('adminAppNotificationsColumnSentAt'),
      render: (row) => formatDate(row.createdAt, language, { dateStyle: 'medium', timeStyle: 'short' }),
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
    <div className="mt-6">
      <h2 className="mb-3 text-xl font-semibold text-text-primary">{t('adminAppNotificationsLatestTitle')}</h2>
      <QueryStateView query={sent}>
        {message ? (
          <Card noPadding className="min-w-0 overflow-hidden">
            <DataTable
              columns={columns}
              rows={[message]}
              getRowId={(row) => row.id}
              onRowClick={(row) => navigate(detailPath(row.id))}
              rowLabel={() => t('adminAppNotificationsOpenMessageDetails')}
            />
          </Card>
        ) : (
          <Card><p className="text-sm text-text-secondary">{t('adminAppNotificationsHistoryEmptyDescription')}</p></Card>
        )}
      </QueryStateView>
    </div>
  );
}
