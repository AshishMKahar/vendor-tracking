import { AppBar, Screen } from '@/ui/components';
import { Placeholder } from '@/ui/Placeholder';

/** V9 Chat (optional, EXPO_PUBLIC_FEATURE_CHAT) – optional, not scheduled in docs/plan.md. */
export default function Chat() {
  return (
    <>
      <AppBar title="Chat" back={false} />
      <Screen>
        <Placeholder screenId="V9" title="Chat (optional)" phase="optional" note="Hidden unless EXPO_PUBLIC_FEATURE_CHAT=true." />
      </Screen>
    </>
  );
}
