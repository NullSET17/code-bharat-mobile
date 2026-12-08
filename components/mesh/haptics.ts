import * as Haptics from 'expo-haptics';

/** Safely triggers subtle light impact haptics without crashing on unsupported devices/web. */
export async function triggerLightHaptic(): Promise<void> {
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // Haptics are unavailable on web and some simulators.
  }
}

/** Safely triggers completion/warning notification haptics without crashing on unsupported devices/web. */
export async function triggerNoticeHaptic(kind: 'success' | 'warning'): Promise<void> {
  try {
    await Haptics.notificationAsync(
      kind === 'success'
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Warning
    );
  } catch {
    // Haptics are unavailable on web and some simulators.
  }
}
