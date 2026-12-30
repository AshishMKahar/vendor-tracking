import { Redirect } from 'expo-router';
import { useSession } from '@/session/SessionProvider';
import { Loading } from '@/ui/components';

/** Entry: send the user to login, the vendor app or the admin portal. */
export default function Index() {
  const { user, loading } = useSession();
  if (loading) return <Loading />;
  if (!user) return <Redirect href="/login" />;
  return <Redirect href={user.role === 'admin' ? '/admin' : '/jobs'} />;
}
