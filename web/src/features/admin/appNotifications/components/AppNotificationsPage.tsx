import { useRef } from 'react';
import { useSearchParams } from 'react-router';
import { Bell } from 'lucide-react';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useAppNotificationSetting } from '../hooks/useAppNotifications';
import { NotificationSwitchCard } from './NotificationSwitchCard';
import { SendMessageForm } from './SendMessageForm';
import { SentMessageList } from './SentMessageList';
import { LatestSentMessage } from './LatestSentMessage';

const TABS = [
  ['send', 'adminAppNotificationsTabSend'],
  ['sent', 'adminAppNotificationsHistoryTitle'],
  ['settings', 'adminAppNotificationsTabSettings'],
] as const satisfies readonly (readonly [string, TranslationKey])[];

/** The three tabs; the open one is in `?tab=`, so coming back from a candidate returns to it. */
function Sections() {
  const { t, language } = useLanguage();
  const { hasPermission } = useStaffAuth();
  const setting = useAppNotificationSetting();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabs = TABS.filter(([id]) =>
    id === 'settings' ? hasPermission('manage_app_notification_settings') : hasPermission('manage_app_notifications')
  );
  const active = tabs.find(([id]) => id === searchParams.get('tab'))?.[0] ?? tabs[0]?.[0];
  const select = (index: number) => setSearchParams({ tab: tabs[index][0] }, { replace: true });
  const panel = (id: string) => ({ role: 'tabpanel', id: `app-notifications-panel-${id}`, 'aria-labelledby': `app-notifications-tab-${id}` });

  return (
    <QueryStateView query={setting}>
      {setting.data ? (
        <>
          <div role="tablist" aria-label={t('adminAppNotificationsTabsLabel')} className="mb-5 flex flex-wrap gap-2 rounded-xl border border-border bg-surface p-2">
            {tabs.map(([id, labelKey], index) => (
              <button
                key={id}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`app-notifications-tab-${id}`}
                aria-controls={`app-notifications-panel-${id}`}
                aria-selected={active === id}
                tabIndex={active === id ? 0 : -1}
                onClick={() => select(index)}
                onKeyDown={(event) => {
                  const step = { ArrowRight: language === 'ur' ? -1 : 1, ArrowLeft: language === 'ur' ? 1 : -1 }[event.key];
                  let target: number | undefined;
                  if (event.key === 'Home') target = 0;
                  if (event.key === 'End') target = tabs.length - 1;
                  if (step !== undefined) target = (index + step + tabs.length) % tabs.length;
                  if (target === undefined) return;
                  event.preventDefault();
                  select(target);
                  tabRefs.current[target]?.focus();
                }}
                className={`rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === id ? 'bg-brand text-white shadow-sm' : 'text-text-secondary hover:bg-surface-sunken'}`}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>
          {active === 'settings' ? (
            <div {...panel('settings')}>
              <NotificationSwitchCard setting={setting.data} />
            </div>
          ) : null}
          {/* Kept while another tab is open, so a half-written message is not lost. */}
          <div {...panel('send')} hidden={active !== 'send'}>
            <SendMessageForm enabled={setting.data.inAppEnabled} />
            {active === 'send' ? <LatestSentMessage /> : null}
          </div>
          {active === 'sent' ? (
            <div {...panel('sent')}>
              <SentMessageList />
            </div>
          ) : null}
        </>
      ) : null}
    </QueryStateView>
  );
}

/** App messages use `manage_app_notifications`; the switches use their own settings permission. */
export function AppNotificationsPage() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      <div className="admin-page-hero relative mb-5 overflow-hidden rounded-2xl bg-brand shadow-md">
        <div aria-hidden="true" className="absolute -right-14 -top-20 h-52 w-52 rounded-full border-[28px] border-white/10" />
        <div aria-hidden="true" className="absolute -bottom-16 right-40 h-36 w-36 rounded-full bg-white/5" />
        <div className="relative flex items-center gap-4 px-6 py-7 lg:px-8">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white">
            <Bell className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="max-w-3xl">
            <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-white/70">{t('adminAppNotificationsEyebrow')}</p>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{t('adminAppNotificationsTitle')}</h1>
            <p className="mt-1 text-sm leading-6 text-white/80">{t('adminAppNotificationsSubtitle')}</p>
          </div>
        </div>
      </div>
      <Sections />
    </div>
  );
}
