import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

type Kind = 'light' | 'medium' | 'success' | 'warning';

export async function haptic(kind: Kind = 'light') {
  if (Platform.OS === 'web') return;
  try {
    if (kind === 'success') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return;
    }
    if (kind === 'warning') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    await Haptics.impactAsync(
      kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
    );
  } catch {
    /* haptics unavailable */
  }
}
