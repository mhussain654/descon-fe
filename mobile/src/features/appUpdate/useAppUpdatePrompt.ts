import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

/**
 * Shows Google Play's own "Update available" screen (Update button, close
 * button) when a newer version of the app is on the Play Store. Play decides
 * whether this phone has an update, so a release needs no extra step here.
 *
 * - Asked once each time the app is opened; closing it keeps the app usable.
 * - An update the candidate started but that was interrupted is resumed when
 *   they come back to the app, as Google Play requires.
 * - Only works for an app installed from Google Play. Elsewhere (a
 *   development build, a directly installed APK, no network) the check fails
 *   and is ignored: it must never block the app.
 * - Android only: the app is not on the Apple App Store yet.
 */
export function useAppUpdatePrompt(): void {
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;

    void promptForUpdate({ onlyIfInterrupted: false });
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void promptForUpdate({ onlyIfInterrupted: true });
    });
    return () => subscription.remove();
  }, []);
}

async function promptForUpdate({ onlyIfInterrupted }: { onlyIfInterrupted: boolean }): Promise<void> {
  try {
    // Loaded here, not at the top: the native module only exists in Android builds that include it.
    const updates = require('expo-in-app-updates') as typeof import('expo-in-app-updates');
    const info = await updates.checkForUpdate();
    if (!info.updateAvailable) return;
    if (onlyIfInterrupted && !('updateInProgress' in info && info.updateInProgress)) return;
    // `true`: Play's full-screen ("immediate") update, which restarts the app when it is done.
    await updates.startUpdate(true);
  } catch {
    // Not installed from Google Play, offline, or Play is unavailable on this phone.
  }
}
