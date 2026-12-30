import { ReactNode } from 'react';
import { Href, Redirect, router, Slot, usePathname } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { features } from '@/config/features';
import { useAdminActionCount, useSession } from '@/hooks';
import { LiveMessages } from '@/screens/admin/LiveMessages';
import { QuickSearch } from '@/screens/admin/QuickSearch';
import { Loading } from '@/ui/components';
import { PortalFrame, Sidebar, SidebarItem } from '@/ui/Sidebar';
import { CalendarIcon, ChartIcon, ClockIcon, JobsIcon, ProfileIcon } from '@/ui/TabIcons';
import { colors, text } from '@/ui/theme';

interface NavEntry { href: string; label: string; match: (path: string) => boolean; show?: boolean; count?: boolean; Icon: (p: { color: string; size?: number }) => ReactNode }

/** Sidebar entries (design.md §3). PO detail and SO detail belong to "Overview". */
const NAV: NavEntry[] = [
  { href: '/admin', label: 'Overview', count: true, Icon: JobsIcon,
    match: (p) => p === '/admin' || p.startsWith('/admin/orders') || p.startsWith('/admin/sales-orders') },
  { href: '/admin/vendors', label: 'Vendors & performance', Icon: ProfileIcon, match: (p) => p.startsWith('/admin/vendors') },
  { href: '/admin/activity', label: 'Activity log', Icon: ClockIcon, match: (p) => p.startsWith('/admin/activity') },
  { href: '/admin/reports', label: 'Insights', Icon: ChartIcon, match: (p) => p.startsWith('/admin/reports'), show: features.reports },
  { href: '/admin/calendar', label: 'Calendar', Icon: CalendarIcon, match: (p) => p.startsWith('/admin/calendar'), show: features.calendar },
];

/** Pages opened from a list – going back returns to the old place in that list. */
const isDetailPage = (path: string) => /^\/admin\/(orders|sales-orders|vendors)\/./.test(path);

/** Admin portal (web): only for admins (vendors are sent to their app). Sidebar + content. */
export default function AdminLayout() {
  const { user, loading, signOut } = useSession();
  const path = usePathname();
  const actionCount = useAdminActionCount();

  if (loading) return <Loading />;
  if (!user) return <Redirect href="/login" />;
  if (user.role !== 'admin') return <Redirect href="/jobs" />;

  const items: SidebarItem[] = NAV.filter((n) => n.show !== false).map((n) => ({
    key: n.href,
    label: n.label,
    icon: (color) => <n.Icon color={color} size={18} />,
    count: n.count ? actionCount : undefined,
    active: n.match(path),
    onPress: () => router.navigate(n.href as Href),
  }));

  const logOut = (
    <Pressable accessibilityRole="button" style={{ paddingHorizontal: 12, paddingVertical: 10, marginTop: 12 }}
      onPress={async () => { await signOut(); router.replace('/login'); }}>
      <Text style={[text.bodySmall, { color: colors.muted }]}>Log out ({user.email})</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1 }}>
      <PortalFrame page={path} isDetail={isDetailPage} sidebar={<Sidebar items={items} footer={logOut} search={<QuickSearch />} />}>
        <Slot />
      </PortalFrame>
      <LiveMessages />
    </View>
  );
}
