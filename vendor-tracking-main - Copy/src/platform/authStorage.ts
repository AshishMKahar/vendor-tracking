/** Where the login is kept on a phone: the encrypted store (Android Keystore / iOS Keychain). */
import AsyncStorage from '@react-native-async-storage/async-storage';

const secure = () => require('expo-secure-store') as typeof import('expo-secure-store');

export const authStorage = {
  async get(key: string): Promise<string | null> {
    try {
      const value = await secure().getItemAsync(key);
      if (value) return value;
    } catch { /* not available: use the plain store below */ }
    const old = await AsyncStorage.getItem(key); // saved by an older version: move it
    if (old) await authStorage.set(key, old);
    return old;
  },
  async set(key: string, value: string): Promise<void> {
    try {
      await secure().setItemAsync(key, value);
      await AsyncStorage.removeItem(key);
    } catch {
      await AsyncStorage.setItem(key, value);
    }
  },
  async remove(key: string): Promise<void> {
    try { await secure().deleteItemAsync(key); } catch { /* not available */ }
    await AsyncStorage.removeItem(key);
  },
};
