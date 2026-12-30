import { router } from 'expo-router';
import { AppBar, Button, EmptyState, Screen } from '@/ui/components';

/** Any address that matches no screen. */
export default function NotFound() {
  return (
    <>
      <AppBar title="Not found" back={false} />
      <Screen>
        <EmptyState title="Page not found" text="This link does not lead to any page."
          action={<Button label="Go to start page" onPress={() => router.replace('/')} />} />
      </Screen>
    </>
  );
}
