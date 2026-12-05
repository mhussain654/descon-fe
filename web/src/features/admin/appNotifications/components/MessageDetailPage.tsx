import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Card } from '../../../../design-system';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useAppAnnouncement } from '../hooks/useAppNotifications';
import { AnnouncementRecipients } from './AnnouncementRecipients';
import { MessageText } from './MessageText';

export function MessageDetailPage({ announcementId }: { announcementId: string }) {
  const { t, language } = useLanguage();
  const message = useAppAnnouncement(announcementId);
  const sentBy = message.data?.createdBy
    ? staffActorLabel(message.data.createdBy, t)
    : t('adminCommunicationSystemActor');

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      <Link to="/admin/app-notifications?tab=sent" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-brand hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('adminAppNotificationsBackToHistory')}
      </Link>
      <QueryStateView query={message}>
        {message.data ? (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-semibold text-text-primary">{t('adminAppNotificationsDetailTitle')}</h1>
              <p className="mt-1 text-sm text-text-secondary">{t('adminAppNotificationsDetailDescription')}</p>
            </div>
            <Card>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-secondary">{t('adminAppNotificationsColumnMessage')}</p>
                  <MessageText
                    title={language === 'ur' ? message.data.titleUr ?? message.data.titleEn : message.data.titleEn ?? message.data.titleUr}
                    body={language === 'ur' ? message.data.bodyUr ?? message.data.bodyEn : message.data.bodyEn ?? message.data.bodyUr}
                  />
                </div>
                <div className="shrink-0 sm:text-right">
                  <p className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{t('adminAppNotificationsColumnRecipients')}</p>
                  <p className="mt-1 text-xl font-semibold text-text-primary">{formatNumber(message.data.recipientCount, language)}</p>
                </div>
              </div>
            </Card>
            <div>
              <h2 className="mb-3 text-xl font-semibold text-text-primary">{t('adminAppNotificationsRecipientsTitle')}</h2>
              <Card noPadding className="min-w-0 overflow-hidden">
                <AnnouncementRecipients announcementId={announcementId} sentBy={sentBy} />
              </Card>
            </div>
          </div>
        ) : null}
      </QueryStateView>
    </div>
  );
}
