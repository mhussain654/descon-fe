import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { usePathname } from 'expo-router';
import { AppState, Platform } from 'react-native';
import { useAuth } from '../../../../contexts/AuthContext';
import { candidateNotificationsClient } from '../../../../lib/candidate-notifications-client';
import { useCandidateNotifications } from '../hooks/useCandidateNotifications';
import { PushNotifications } from './PushNotifications';
import { PUSH_EXPLAINED_KEY } from './usePushRegistration';

const mockPush = jest.fn();
const mockMarkRead = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4 },
  addNotificationReceivedListener: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
  addPushTokenListener: jest.fn(),
  clearLastNotificationResponse: jest.fn(),
  dismissAllNotificationsAsync: jest.fn(),
  getDevicePushTokenAsync: jest.fn(),
  getLastNotificationResponse: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
}));
jest.mock('expo-router', () => {
  const router = { push: (href: string) => mockPush(href) };
  return { useRouter: () => router, usePathname: jest.fn() };
});
jest.mock('../../../../contexts/AuthContext', () => ({ useAuth: jest.fn() }));
let mockLanguage = 'en';
jest.mock('../../../../contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (key: string) => key, language: mockLanguage }),
}));
jest.mock('../../../../lib/candidate-notifications-client', () => ({
  candidateNotificationsClient: { registerPushDevice: jest.fn() },
}));
jest.mock('../hooks/useCandidateNotifications', () => ({
  useCandidateNotifications: jest.fn(),
  useMarkNotificationsRead: () => ({ mutate: mockMarkRead }),
}));

const push = jest.mocked(Notifications);
const registerPushDevice = jest.mocked(candidateNotificationsClient.registerPushDevice);
const getAccessToken = jest.fn(async () => 'access-token');
const originalOS = Platform.OS;
const remove = jest.fn();
let changeAppState: (state: string) => void;
let queryClient: QueryClient;

const SIGNED_IN = {
  status: 'authenticated',
  session: { candidateId: 'c-1', consent: { accepted: true } },
  getAccessToken,
};
const settle = () => act(() => new Promise<void>((resolve) => setImmediate(resolve)));

function permission(granted: boolean, canAskAgain = true) {
  return { granted, canAskAgain } as never;
}

function tapped(target: string, identifier = 'message-1', data: object = { notification_id: 'n-1', target }) {
  return { notification: { request: { identifier, content: { data } } } } as never;
}

function ui() {
  return (
    <QueryClientProvider client={queryClient}>
      <PushNotifications />
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  Platform.OS = 'android';
  mockLanguage = 'en';
  queryClient = new QueryClient();
  jest.spyOn(queryClient, 'invalidateQueries');
  jest.mocked(useAuth).mockReturnValue(SIGNED_IN as never);
  jest.mocked(usePathname).mockReturnValue('/dashboard');
  jest.mocked(useCandidateNotifications).mockReturnValue({ data: { enabled: true } } as never);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    changeAppState = listener as (state: string) => void;
    return { remove } as never;
  });
  for (const subscribe of [
    push.addNotificationReceivedListener,
    push.addNotificationResponseReceivedListener,
    push.addPushTokenListener,
  ]) {
    subscribe.mockReturnValue({ remove } as never);
  }
  push.getPermissionsAsync.mockResolvedValue(permission(true));
  push.requestPermissionsAsync.mockResolvedValue(permission(true));
  push.getDevicePushTokenAsync.mockResolvedValue({ type: 'android', data: 'device-token' } as never);
  push.getLastNotificationResponse.mockReturnValue(null);
  push.dismissAllNotificationsAsync.mockResolvedValue(undefined);
  push.setNotificationChannelAsync.mockResolvedValue(null);
  registerPushDevice.mockResolvedValue(undefined);
});

afterEach(() => {
  Platform.OS = originalOS;
  jest.restoreAllMocks();
});

describe('push registration', () => {
  it('sends the phone to the server when notifications are already allowed', async () => {
    render(ui());

    await waitFor(() => expect(registerPushDevice).toHaveBeenCalledWith('access-token', 'device-token', 'en'));
    expect(push.setNotificationChannelAsync).toHaveBeenCalledWith('default', {
      name: 'notificationsTitle',
      importance: 4,
    });
    expect(screen.queryByText('pushPermissionTitle')).toBeNull();
  });

  it('tells the server again when the app’s language changes', async () => {
    const view = render(ui());
    await settle();

    mockLanguage = 'ur';
    view.rerender(ui());
    await settle();

    expect(registerPushDevice).toHaveBeenCalledTimes(2);
    expect(registerPushDevice).toHaveBeenLastCalledWith('access-token', 'device-token', 'ur');
  });

  it('words the pop-up as the server says, in the app’s language', async () => {
    mockLanguage = 'ur';
    push.getPermissionsAsync.mockResolvedValue(permission(false));
    const pushPrompt = { show: true, title: { en: 'Server title', ur: 'سرور کا عنوان' }, body: { en: 'Server body', ur: '' } };
    jest.mocked(useCandidateNotifications).mockReturnValue({ data: { enabled: true, pushPrompt } } as never);
    render(ui());

    expect(await screen.findByText('سرور کا عنوان')).toBeOnTheScreen();
    // Nothing from the server for the body in Urdu: the built-in wording.
    expect(screen.getByText('pushPermissionBody')).toBeOnTheScreen();
  });

  it('asks Android straight away, once, when the server hides the pop-up', async () => {
    push.getPermissionsAsync.mockResolvedValue(permission(false));
    const pushPrompt = { show: false, title: { en: 'T', ur: 'T' }, body: { en: 'B', ur: 'B' } };
    jest.mocked(useCandidateNotifications).mockReturnValue({ data: { enabled: true, pushPrompt } } as never);
    push.requestPermissionsAsync.mockResolvedValue(permission(false));
    render(ui());

    await waitFor(() => expect(push.requestPermissionsAsync).toHaveBeenCalledTimes(1));
    await settle();
    act(() => changeAppState('active'));
    await settle();

    expect(push.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('T')).toBeNull();
    expect(registerPushDevice).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(PUSH_EXPLAINED_KEY)).toBe('true');
  });

  it('explains first, and only then asks Android for permission', async () => {
    push.getPermissionsAsync.mockResolvedValue(permission(false));
    render(ui());

    expect(await screen.findByText('pushPermissionBody')).toBeOnTheScreen();
    expect(push.requestPermissionsAsync).not.toHaveBeenCalled();

    fireEvent.press(screen.getByText('pushPermissionAllow'));

    await waitFor(() => expect(registerPushDevice).toHaveBeenCalledWith('access-token', 'device-token', 'en'));
    expect(screen.queryByText('pushPermissionBody')).toBeNull();
  });

  it('does not register when the candidate refuses Android’s question', async () => {
    push.getPermissionsAsync.mockResolvedValue(permission(false));
    push.requestPermissionsAsync.mockResolvedValue(permission(false));
    render(ui());

    fireEvent.press(await screen.findByText('pushPermissionAllow'));
    await settle();

    expect(registerPushDevice).not.toHaveBeenCalled();
  });

  it('does not explain again after "Not now"', async () => {
    push.getPermissionsAsync.mockResolvedValue(permission(false));
    const first = render(ui());
    fireEvent.press(await screen.findByText('pushPermissionNotNow'));
    await settle();
    first.unmount();

    render(ui());
    await settle();

    expect(await AsyncStorage.getItem(PUSH_EXPLAINED_KEY)).toBe('true');
    expect(screen.queryByText('pushPermissionBody')).toBeNull();
    expect(push.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('shows nothing when Android will not ask any more', async () => {
    push.getPermissionsAsync.mockResolvedValue(permission(false, false));
    render(ui());
    await settle();

    expect(screen.queryByText('pushPermissionBody')).toBeNull();
    expect(registerPushDevice).not.toHaveBeenCalled();
  });

  it('asks for nothing while staff have notifications switched off', async () => {
    jest.mocked(useCandidateNotifications).mockReturnValue({ data: { enabled: false } } as never);
    render(ui());
    await settle();

    expect(push.getPermissionsAsync).not.toHaveBeenCalled();
  });

  it('tries again on return to the app after a failure, and only until it works', async () => {
    registerPushDevice.mockRejectedValueOnce({ code: 'OFFLINE' });
    render(ui());
    await settle();

    act(() => changeAppState('active'));
    await settle();
    act(() => changeAppState('active'));
    await settle();

    expect(registerPushDevice).toHaveBeenCalledTimes(2);
  });

  it('sends a replaced push address', async () => {
    render(ui());
    await settle();
    const replaced = push.addPushTokenListener.mock.calls[0][0];

    await act(async () => replaced({ type: 'android', data: 'new-token' }));

    expect(registerPushDevice).toHaveBeenLastCalledWith('access-token', 'new-token', 'en');
  });

  it.each([
    ['signed out', { status: 'unauthenticated', session: null }],
    ['restoring', { status: 'restoring', session: null }],
    ['before consent', { status: 'authenticated', session: { candidateId: 'c-1', consent: { accepted: false } } }],
  ])('does not register when %s', async (_label, auth) => {
    jest.mocked(useAuth).mockReturnValue(auth as never);
    render(ui());
    await settle();

    expect(push.getPermissionsAsync).not.toHaveBeenCalled();
    expect(registerPushDevice).not.toHaveBeenCalled();
  });

  it('clears the phone’s notifications once signed out', async () => {
    jest.mocked(useAuth).mockReturnValue({ status: 'unauthenticated', session: null } as never);
    render(ui());
    await settle();

    expect(push.dismissAllNotificationsAsync).toHaveBeenCalled();
    expect(push.clearLastNotificationResponse).toHaveBeenCalled();
  });

  it('does nothing on iOS', async () => {
    Platform.OS = 'ios';
    render(ui());
    await settle();

    expect(push.setNotificationHandler).not.toHaveBeenCalled();
    expect(push.getPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe('push notification taps', () => {
  it.each([
    ['documents', '/(tabs)/documents'],
    ['payment', '/payment'],
    ['status', '/(tabs)/status'],
    ['none', '/notifications'],
    ['a_future_screen', '/(tabs)/status'],
  ])('opens the screen for a "%s" notification and marks it read', async (target, href) => {
    render(ui());
    await settle();
    const tap = push.addNotificationResponseReceivedListener.mock.calls[0][0];

    act(() => tap(tapped(target)));

    expect(mockPush).toHaveBeenCalledWith(href);
    expect(mockMarkRead).toHaveBeenCalledWith('n-1');
    expect(queryClient.invalidateQueries).toHaveBeenCalled();
  });

  it('opens the tap that started the app only once the start screen has moved on', async () => {
    push.getLastNotificationResponse.mockReturnValue(tapped('payment'));
    jest.mocked(usePathname).mockReturnValue('/');
    const view = render(ui());
    await settle();
    expect(mockPush).not.toHaveBeenCalled();

    jest.mocked(usePathname).mockReturnValue('/dashboard');
    view.rerender(ui());
    await settle();

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/payment');
    expect(push.clearLastNotificationResponse).toHaveBeenCalled();
  });

  it('opens one tap once, even when Android reports it twice', async () => {
    push.getLastNotificationResponse.mockReturnValue(tapped('payment'));
    render(ui());
    await settle();
    const tap = push.addNotificationResponseReceivedListener.mock.calls[0][0];

    act(() => tap(tapped('payment')));

    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('ignores a notification that is not from the server', async () => {
    push.getLastNotificationResponse.mockReturnValue(tapped('payment', 'other', {}));
    render(ui());
    await settle();

    expect(mockPush).not.toHaveBeenCalled();
    expect(mockMarkRead).not.toHaveBeenCalled();
  });

  it('shows a notification that arrives while the app is open and reloads the data', async () => {
    render(ui());
    await settle();

    const { handleNotification } = push.setNotificationHandler.mock.calls[0][0]!;
    expect(await handleNotification({} as never)).toMatchObject({ shouldShowBanner: true, shouldShowList: true });

    act(() => push.addNotificationReceivedListener.mock.calls[0][0]({} as never));
    expect(queryClient.invalidateQueries).toHaveBeenCalled();
  });
});
