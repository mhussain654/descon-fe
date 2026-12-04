import { Platform } from 'react-native';

export type PushModule = typeof import('expo-notifications');

/**
 * Android only: the app is not on the Apple App Store yet. Loaded here, not at
 * the top of a file, because the native module is missing in Expo Go and in
 * builds made before it was added -- push must never stop the app from opening.
 */
export function loadPushModule(): PushModule | null {
  if (Platform.OS !== 'android') return null;
  try {
    return require('expo-notifications') as PushModule;
  } catch {
    return null;
  }
}
