import { useLanguage } from '../../../../contexts/LanguageContext';
import { Card, ValidationMessage } from '../../../../design-system';
import type { AppNotificationSetting } from '../../../../lib/admin-app-notifications-client';
import { useSetInAppNotifications } from '../hooks/useAppNotifications';

/** The one switch for the app's notification bell; saved as soon as it is clicked. */
export function NotificationSwitchCard({ setting }: { setting: AppNotificationSetting }) {
  const { t } = useLanguage();
  const update = useSetInAppNotifications();
  const on = setting.inAppEnabled;

  return (
    <Card className="mb-5 p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="app-notifications-switch" className="font-semibold text-text-primary">{t('adminAppNotificationsSwitchTitle')}</h2>
          <p id="app-notifications-switch-state" className="mt-1 text-sm text-text-secondary">
            {t(on ? 'adminAppNotificationsSwitchOnDescription' : 'adminAppNotificationsSwitchOffDescription')}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span aria-hidden="true" className="text-sm font-medium text-text-primary">{t(on ? 'adminAppSettingsOn' : 'adminAppSettingsOff')}</span>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby="app-notifications-switch"
            aria-describedby="app-notifications-switch-state"
            disabled={update.isPending}
            onClick={() => update.mutate(!on)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${on ? 'bg-brand' : 'bg-border'}`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0.5 rtl:-translate-x-0.5'}`}
            />
          </button>
        </div>
      </div>
      {update.isError ? <ValidationMessage>{update.error.message || t('somethingWentWrong')}</ValidationMessage> : null}
    </Card>
  );
}
