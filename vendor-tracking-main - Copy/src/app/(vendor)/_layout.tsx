import { Redirect, Stack } from 'expo-router';
import { useSession } from '@/hooks';
import { Loading } from '@/ui/components';

/** Vendor app: only for logged-in vendors (admins are sent to the portal). Tabs + job screens on one stack. */
export default function VendorLayout() {
  const { user, loading } = useSession();
  if (loading) return <Loading />;
  if (!user) return <Redirect href="/login" />;
  if (user.role !== 'vendor') return <Redirect href="/admin" />;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      {/* V5 complete stage opens as a sheet over V4 */}
      <Stack.Screen name="job/[id]/complete" options={{ presentation: 'modal' }} />
    </Stack>
  );
}
