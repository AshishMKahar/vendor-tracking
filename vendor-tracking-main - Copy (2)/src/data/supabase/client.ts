import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

/** Creates the Supabase client. Login sessions are remembered on the device. */
export function createSupabaseClient(url: string, key: string) {
  return createClient(url, key, {
    auth: {
      // On web supabase-js uses localStorage by default; on Android we use AsyncStorage.
      storage: Platform.OS === 'web' ? undefined : AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
}
