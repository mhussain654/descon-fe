import { useState } from 'react';
import { formatDate } from '../../../../../../shared/i18n/locale';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, Card, EmptyState, Pagination } from '../../../../design-system';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useCandidateAppNotifications } from '../hooks/useAppNotifications';
import { SendMessageForm } from './SendMessageForm';

/**
 * The candidate page's Notifications tab (`manage_app_notifications`, developers
 * by default): send this candidate a message, and see what is in their app and
 * whether they have read it.
 */
export function CandidateNotificationsCard({ candidateId, candidateName }: { candidateId: string; candidateName: string }) {
  const { t, language } = useLanguage();
  const [page, setPage] = useState(1);
  const query = useCandidateAppNotifications(candidateId, page);
  const items = query.data?.notifications ?? [];

  return (
    <QueryStateView query={query}>
      {query.data ? (
        <>
          <SendMessageForm enabled={query.data.inAppEnabled} candidate={{ id: candidateId, name: candidateName }} />
          <Card className="p-5">
            <h2 className="font-semibold text-text-primary">{t('adminCandidateNotificationsHistoryTitle')}</h2>
            {!query.data.inAppEnabled ? <p className="mt-1 text-sm text-warning-emphasis">{t('adminCandidateNotificationsHidden')}</p> : null}
            {items.length === 0 ? (
              <EmptyState title={t('adminCandidateNotificationsEmptyTitle')} description={t('adminCandidateNotificationsEmptyDescription')} />
            ) : (
              <ul className="mt-3 divide-y divide-border-subtle">
                {items.map((item) => (
                  <li key={item.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={item.read ? 'success' : 'warning'}>
                        {t(item.read ? 'adminCandidateNotificationsRead' : 'adminCandidateNotificationsUnread')}
                      </Badge>
                      <Badge tone="neutral">
                        {t(item.fromStaff ? 'adminCandidateNotificationsStaffMessage' : 'adminCandidateNotificationsAutomatic')}
                      </Badge>
                      <span className="text-xs text-text-secondary">
                        {formatDate(item.createdAt, language, { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                    </div>
                    {item.title[language] ? <p dir="auto" className="mt-1.5 text-sm font-medium text-text-primary">{item.title[language]}</p> : null}
                    <p dir="auto" className="mt-1 break-words text-sm text-text-secondary">{item.body[language]}</p>
                  </li>
                ))}
              </ul>
            )}
            {query.data.totalPages > 1 ? (
              <div className="mt-4">
                <Pagination page={query.data.page} pageCount={query.data.totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
              </div>
            ) : null}
          </Card>
        </>
      ) : null}
    </QueryStateView>
  );
}
