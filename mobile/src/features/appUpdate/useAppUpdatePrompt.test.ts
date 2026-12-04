import { renderHook, waitFor } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';
import * as InAppUpdates from 'expo-in-app-updates';
import { useAppUpdatePrompt } from './useAppUpdatePrompt';

jest.mock('expo-in-app-updates', () => ({ checkForUpdate: jest.fn(), startUpdate: jest.fn() }));

const checkForUpdate = jest.mocked(InAppUpdates.checkForUpdate);
const startUpdate = jest.mocked(InAppUpdates.startUpdate);
const originalOS = Platform.OS;
const remove = jest.fn();
let changeAppState: (state: string) => void;

const settle = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  Platform.OS = 'android';
  checkForUpdate.mockReset().mockResolvedValue({ updateAvailable: false } as never);
  startUpdate.mockReset().mockResolvedValue(true as never);
  remove.mockReset();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    changeAppState = listener as (state: string) => void;
    return { remove } as never;
  });
});

afterEach(() => {
  Platform.OS = originalOS;
  jest.restoreAllMocks();
});

describe('useAppUpdatePrompt', () => {
  it('opens the update screen when Google Play has a newer version', async () => {
    checkForUpdate.mockResolvedValue({ updateAvailable: true } as never);

    renderHook(() => useAppUpdatePrompt());

    await waitFor(() => expect(startUpdate).toHaveBeenCalledWith(true));
  });

  it('shows nothing when the app is up to date', async () => {
    renderHook(() => useAppUpdatePrompt());
    await settle();

    expect(checkForUpdate).toHaveBeenCalledTimes(1);
    expect(startUpdate).not.toHaveBeenCalled();
  });

  it('does not ask again on return to the app after the candidate closed the screen', async () => {
    checkForUpdate.mockResolvedValue({ updateAvailable: true } as never);
    renderHook(() => useAppUpdatePrompt());
    await settle();

    changeAppState('active');
    await settle();

    expect(startUpdate).toHaveBeenCalledTimes(1);
  });

  it('resumes an interrupted update on return to the app', async () => {
    renderHook(() => useAppUpdatePrompt());
    await settle();
    checkForUpdate.mockResolvedValue({ updateAvailable: true, updateInProgress: true } as never);

    changeAppState('active');

    await waitFor(() => expect(startUpdate).toHaveBeenCalledWith(true));
  });

  it('ignores a failed check, e.g. an app not installed from Google Play', async () => {
    checkForUpdate.mockRejectedValue(new Error('ERR_CHECK_FOR_UPDATE'));

    renderHook(() => useAppUpdatePrompt());
    await settle();

    expect(startUpdate).not.toHaveBeenCalled();
  });

  it('stops listening when unmounted', () => {
    const { unmount } = renderHook(() => useAppUpdatePrompt());

    unmount();

    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('does nothing on iOS', async () => {
    Platform.OS = 'ios';

    renderHook(() => useAppUpdatePrompt());
    await settle();

    expect(checkForUpdate).not.toHaveBeenCalled();
  });
});
