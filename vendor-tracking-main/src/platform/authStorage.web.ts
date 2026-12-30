/** Browsers have no encrypted store: the login stays in the browser's storage. */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const authStorage = {
  get: (key: string) => AsyncStorage.getItem(key),
  set: (key: string, value: string) => AsyncStorage.setItem(key, value),
  remove: (key: string) => AsyncStorage.removeItem(key),
};
