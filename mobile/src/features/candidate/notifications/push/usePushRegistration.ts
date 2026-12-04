import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../../../../contexts/AuthContext';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { candidateNotificationsClient } from '../../../../lib/candidate-notifications-client';
import { useCandidateNotifications } from '../hooks/useCandidateNotifications';
import type { PushModule } from './loadPushModule';

/** Set once the candidate has answered our explanation, so it is not shown again. */
export const PUSH_EXPLAINED_KEY = 'descon.pushPermissionExplained';

/** Matches the channel the server sends to (and app.json's default channel). */
const CHANNEL_ID = 'default';

/**
 * Gives the server this phone's push address and the app's language while staff
 * have notifications switched on, again if the language changes. Android's permission question is only asked after our own
 * explanation, and only once; a candidate who later allows notifications in
 * the phone's settings is picked up on their next return to the app.
 *
 * A failure (offline, no Google Play services) is silent and tried again on
 * the next return to the app: the same news is in the app's notification list.
 */
export function usePushRegistration(push: PushModule) {
  const { getAccessToken } = useAuth();
  const { t, language } = useLanguage();
  const switchedOn = useCandidateNotifications().data?.enabled === true;
  const [isExplaining, setExplaining] = useState(false);
  const registeredLanguage = useRef<string | null>(null);
  const channelName = t('notificationsTitle');

  const send = useCallback(
    async (token: string) => {
      await candidateNotificationsClient.registerPushDevice(await getAccessToken(), token, language === 'ur' ? 'ur' : 'en');
      registeredLanguage.current = language;
    },
    [getAccessToken, language]
  );

  const sendDeviceToken = useCallback(async () => {
    const { data } = await push.getDevicePushTokenAsync();
    await send(String(data));
  }, [push, send]);

  const register = useCallback(async () => {
    if (registeredLanguage.current === language) return;
    try {
      // Android shows its permission question only once a channel exists.
      await push.setNotificationChannelAsync(CHANNEL_ID, {
        name: channelName,
        importance: push.AndroidImportance.HIGH,
      });
      const permission = await push.getPermissionsAsync();
      if (permission.granted) await sendDeviceToken();
      else if (permission.canAskAgain && !(await AsyncStorage.getItem(PUSH_EXPLAINED_KEY))) setExplaining(true);
    } catch {
      // Tried again on the next return to the app.
    }
  }, [push, language, channelName, sendDeviceToken]);

  useEffect(() => {
    if (!switchedOn) return undefined;

    void register();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void register();
    });
    // Google can replace a phone's push address while the app is running.
    const tokenChange = push.addPushTokenListener(({ data }) => {
      send(String(data)).catch(() => {
        registeredLanguage.current = null;
      });
    });
    return () => {
      appState.remove();
      tokenChange.remove();
    };
  }, [switchedOn, push, register, send]);

  const answer = useCallback(() => {
    setExplaining(false);
    AsyncStorage.setItem(PUSH_EXPLAINED_KEY, 'true').catch(() => {
      // Worst case the explanation is shown once more.
    });
  }, []);

  const allow = useCallback(async () => {
    answer();
    try {
      if ((await push.requestPermissionsAsync()).granted) await sendDeviceToken();
    } catch {
      // As above.
    }
  }, [answer, push, sendDeviceToken]);

  return { isExplaining, allow, decline: answer };
}
