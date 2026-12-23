import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';

export async function copyText(value: string): Promise<boolean> {
  const text = String(value || '');
  if (!text) return false;
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
}
