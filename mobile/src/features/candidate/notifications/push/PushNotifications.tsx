import { useEffect, useMemo } from 'react';
import { useAuth } from '../../../../contexts/AuthContext';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { ConfirmDialog } from '../../../../design-system/Dialog';
import { loadPushModule, type PushModule } from './loadPushModule';
import { useNotificationTaps } from './useNotificationTaps';
import { usePushRegistration } from './usePushRegistration';

/**
 * Push notifications on the candidate's phone, mounted once for the whole app.
 * Nothing runs until a candidate has signed in and accepted the policy. After
 * sign-out the server stops sending to this phone, so only the notifications
 * still on the phone are cleared here.
 */
export function PushNotifications() {
  const { status, session } = useAuth();
  const push = useMemo(loadPushModule, []);

  useEffect(() => {
    if (!push || status !== 'unauthenticated') return;
    push.clearLastNotificationResponse();
    push.dismissAllNotificationsAsync().catch(() => {
      // Nothing to clear them with; they hold no more than the lock screen showed.
    });
  }, [push, status]);

  if (!push || status !== 'authenticated' || !session?.consent?.accepted) return null;

  return <SignedInPushNotifications key={session.candidateId} push={push} />;
}

function SignedInPushNotifications({ push }: { push: PushModule }) {
  const { t, language } = useLanguage();
  useNotificationTaps(push);
  const { isExplaining, prompt, allow, notNow } = usePushRegistration(push);
  const locale = language === 'ur' ? 'ur' : 'en';

  return (
    <ConfirmDialog
      open={isExplaining}
      // The Not now button, Android's back button and a tap outside.
      onOpenChange={(open) => {
        if (!open) notNow();
      }}
      // The server's wording; the built-in one covers a server that sends none.
      title={prompt?.title[locale] || t('pushPermissionTitle')}
      description={prompt?.body[locale] || t('pushPermissionBody')}
      confirmLabel={t('pushPermissionAllow')}
      cancelLabel={t('pushPermissionNotNow')}
      onConfirm={allow}
    />
  );
}
