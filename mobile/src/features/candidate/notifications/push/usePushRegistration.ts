import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useAuth } from '../../../../contexts/AuthContext';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { candidateNotificationsClient } from '../../../../lib/candidate-notifications-client';
import { useCandidateNotifications } from '../hooks/useCandidateNotifications';
import type { PushModule } from './loadPushModule';

/** Set once the app has asked Android without our pop-up, so that happens only once. */
export const PUSH_ASKED_DIRECTLY_KEY = 'descon.pushPermissionAskedDirectly';

/** Set once the candidate has answered Android's question: allowed, or tapped "Don't allow". */
export const PUSH_ANSWERED_KEY = 'descon.pushPermissionAnswered';

/** Android 13 is the first with a notification question of its own. */
const FIRST_ASKING_ANDROID = 33;

/** Matches the channel the server sends to (and app.json's default channel). */
const CHANNEL_ID = 'default';

const rememberAnswer = () =>
  AsyncStorage.setItem(PUSH_ANSWERED_KEY, 'true').catch(() => {
    // Worst case the pop-up is shown once more.
  });

/** The platform the server sends this phone's pushes through. */
const devicePlatform = () => (Platform.OS === 'ios' ? 'ios' : 'android');

/**
 * Whether asking can still bring up the phone's question. On Android the
 * library also says "cannot ask again" for a question the candidate closed
 * without answering, which Android will show again. An iPhone asks only once,
 * so there the library's answer is final.
 */
async function canStillAsk({ canAskAgain }: { canAskAgain: boolean }) {
  if (canAskAgain) return true;
  if (Platform.OS !== 'android' || Number(Platform.Version) < FIRST_ASKING_ANDROID) return false;
  return !(await AsyncStorage.getItem(PUSH_ANSWERED_KEY));
}

/**
 * Gives the server this phone's push address and the app's language while staff
 * have notifications switched on, again if the language changes.
 *
 * Until notifications are allowed, our explanation is shown each time the app is
 * opened: Allow goes on to the phone's own question, Not now waits for the next
 * opening. After two refusals of its question Android stops asking, and then
 * neither is shown; closing the question unanswered is not a refusal. An iPhone
 * stops asking after the first refusal. When the server has switched the explanation off, Android
 * is asked straight away, once. A candidate who later allows notifications in
 * the phone's settings is picked up on their next return to the app.
 *
 * A failure (offline, no Google Play services, no Apple push service) is silent and tried again on
 * the next return to the app: the same news is in the app's notification list.
 */
export function usePushRegistration(push: PushModule) {
  const { getAccessToken } = useAuth();
  const { t, language } = useLanguage();
  const list = useCandidateNotifications().data;
  const switchedOn = list?.enabled === true;
  const prompt = list?.pushPrompt;
  const explains = prompt?.show !== false;
  const [isExplaining, setExplaining] = useState(false);
  const registeredLanguage = useRef<string | null>(null);
  // Once per opening of the app: coming back from the camera, another app or
  // Android's own question is not opening it again.
  const asked = useRef(false);
  const channelName = t('notificationsTitle');

  const send = useCallback(
    async (token: string) => {
      await candidateNotificationsClient.registerPushDevice(
        await getAccessToken(),
        token,
        devicePlatform(),
        language === 'ur' ? 'ur' : 'en'
      );
      registeredLanguage.current = language;
    },
    [getAccessToken, language]
  );

  const sendDeviceToken = useCallback(async () => {
    const { data } = await push.getDevicePushTokenAsync();
    await send(String(data));
  }, [push, send]);

  const dismiss = useCallback(() => {
    asked.current = true;
    setExplaining(false);
  }, []);

  const allow = useCallback(async () => {
    dismiss();
    try {
      const answer = await push.requestPermissionsAsync();
      // Not granted yet still able to ask means a real "Don't allow".
      if (answer.granted || answer.canAskAgain) await rememberAnswer();
      if (answer.granted) await sendDeviceToken();
    } catch {
      // Tried again on the next return to the app.
    }
  }, [dismiss, push, sendDeviceToken]);

  /** The pop-up is switched off: Android's question alone, and only once ever. */
  const askDirectly = useCallback(async () => {
    if (await AsyncStorage.getItem(PUSH_ASKED_DIRECTLY_KEY)) return;
    AsyncStorage.setItem(PUSH_ASKED_DIRECTLY_KEY, 'true').catch(() => {
      // Worst case Android is asked once more.
    });
    await allow();
  }, [allow]);

  const register = useCallback(async () => {
    if (registeredLanguage.current === language) return;
    try {
      // Android shows its permission question only once a channel exists. iPhones have no channels.
      if (Platform.OS === 'android') {
        await push.setNotificationChannelAsync(CHANNEL_ID, {
          name: channelName,
          importance: push.AndroidImportance.HIGH,
        });
      }
      const permission = await push.getPermissionsAsync();
      if (permission.granted) {
        // Turning them off later in the phone's settings is then the candidate's choice.
        await rememberAnswer();
        await sendDeviceToken();
      } else if (!asked.current && (await canStillAsk(permission))) {
        if (explains) setExplaining(true);
        else await askDirectly();
      }
    } catch {
      // Tried again on the next return to the app.
    }
  }, [push, language, channelName, sendDeviceToken, explains, askDirectly]);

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

  // A pop-up already on screen closes if the server switches it off meanwhile.
  return { isExplaining: isExplaining && explains, prompt, allow, notNow: dismiss };
}
