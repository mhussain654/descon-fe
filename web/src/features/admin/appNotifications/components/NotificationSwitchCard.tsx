import { useLanguage } from '../../../../contexts/LanguageContext';
import { Card, ValidationMessage } from '../../../../design-system';
import type { AppNotificationSetting } from '../../../../lib/admin-app-notifications-client';
import { useUpdateAppNotificationSetting } from '../hooks/useAppNotifications';

const PLACES = [
  ['bellEnabled', 'adminAppNotificationsBellLabel'],
  ['tabEnabled', 'adminAppNotificationsTabLabel'],
] as const;

/** Notifications on or off, and where the app shows them; each is saved as soon as it is clicked. */
export function NotificationSwitchCard({ setting }: { setting: AppNotificationSetting }) {
  const { t } = useLanguage();
  const update = useUpdateAppNotificationSetting();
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
            onClick={() => update.mutate({ inAppEnabled: !on })}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${on ? 'bg-brand' : 'bg-border'}`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0.5 rtl:-translate-x-0.5'}`}
            />
          </button>
        </div>
      </div>
      <div className="mt-4 border-t border-border pt-4">
        <fieldset aria-describedby="app-notifications-places-help">
          <legend className="text-sm font-medium text-text-primary">{t('adminAppNotificationsPlacesTitle')}</legend>
          <p id="app-notifications-places-help" className="mt-1 text-xs text-text-secondary">{t('adminAppNotificationsPlacesHelp')}</p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:gap-6">
            {PLACES.map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-text-primary">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={(update.isPending ? update.variables[key] : undefined) ?? setting[key]}
                  disabled={update.isPending}
                  onChange={(event) => update.mutate({ [key]: event.target.checked })}
                />
                {t(label)}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {update.isError ? <ValidationMessage>{update.error.message || t('somethingWentWrong')}</ValidationMessage> : null}
    </Card>
  );
}
