import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import type { DeviceType } from '../types';

/**
 * Lock screen orientation based on active device mode:
 * - 'car' -> LANDSCAPE
 * - 'phone' -> PORTRAIT_UP
 * Gracefully no-ops on web or unsupported environments.
 */
export async function lockOrientationForDevice(deviceType: DeviceType): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const target =
      deviceType === 'car'
        ? ScreenOrientation.OrientationLock.LANDSCAPE
        : ScreenOrientation.OrientationLock.PORTRAIT_UP;
    await ScreenOrientation.lockAsync(target);
  } catch {
    // Ignore on platforms/simulators that disallow orientation locking
  }
}

export function useOrientationLock(deviceType: DeviceType): void {
  useEffect(() => {
    void lockOrientationForDevice(deviceType);
  }, [deviceType]);
}
