/** Push notifications on Android / iOS (push.web.ts is the browser stand-in). */
import { Platform } from 'react-native';

// loaded on first use: Expo Go on Android has no remote push and must still start
const lib = () => require('expo-notifications') as typeof import('expo-notifications');

/** This phone's Expo push token, or null (not allowed, not configured, or not a real build). */
export async function getPushToken(): Promise<string | null> {
  try {
    const Notifications = lib();
    const Constants = require('expo-constants').default;
    const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return null;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    if (Platform.OS === 'android') { // Android needs a channel before it can ask for permission
      await Notifications.setNotificationChannelAsync('default', { name: 'Orders', importance: Notifications.AndroidImportance.HIGH });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== 'granted') return null;
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch (e) {
    console.warn('Push not available:', e);
    return null;
  }
}
