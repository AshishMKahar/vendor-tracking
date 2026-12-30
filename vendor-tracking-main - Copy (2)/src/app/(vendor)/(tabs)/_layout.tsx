import { Tabs } from 'expo-router/js-tabs';
import { ColorValue } from 'react-native';
import { features } from '@/config/features';
import { useAlertsBadgeCount } from '@/hooks';
import { colors, font } from '@/ui/theme';
import { BellIcon, CalendarIcon, ChatIcon, JobsIcon, ProfileIcon } from '@/ui/TabIcons';

type TabIconProps = { color: ColorValue };

/** Bottom tabs (V2): Jobs, Calendar*, Alerts (red count), Chat*, Profile.  * = only with feature flag. */
export default function VendorTabs() {
  const alerts = useAlertsBadgeCount();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.blue,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: font.medium, fontSize: 12 },
        tabBarBadgeStyle: { backgroundColor: colors.red, fontFamily: font.bold, fontSize: 11 },
      }}>
      <Tabs.Screen name="jobs" options={{ title: 'Jobs', tabBarIcon: ({ color }: TabIconProps) => <JobsIcon color={String(color)} /> }} />
      <Tabs.Screen name="calendar" options={{
        title: 'Calendar', href: features.calendar ? undefined : null,
        tabBarIcon: ({ color }: TabIconProps) => <CalendarIcon color={String(color)} />,
      }} />
      <Tabs.Screen name="alerts" options={{
        title: 'Alerts', tabBarBadge: alerts > 0 ? alerts : undefined,
        tabBarIcon: ({ color }: TabIconProps) => <BellIcon color={String(color)} />,
      }} />
      <Tabs.Screen name="chat" options={{
        title: 'Chat', href: features.chat ? undefined : null,
        tabBarIcon: ({ color }: TabIconProps) => <ChatIcon color={String(color)} />,
      }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color }: TabIconProps) => <ProfileIcon color={String(color)} /> }} />
    </Tabs>
  );
}
