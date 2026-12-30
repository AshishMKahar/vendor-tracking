/**
 * Renders one screen like in the app (query client, session, live updates) with the demo data – without a browser.
 * It checks that a screen can be drawn and used; it does NOT check how it looks.
 * The test file must mock expo-router (see `routerMock`).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { dataService, demo, DEMO_LOGINS, Role, ScenarioId } from '@/data';
import { useDemoReset, useLiveData } from '@/hooks';
import { SessionProvider } from '@/session/SessionProvider';

const METRICS = { frame: { x: 0, y: 0, width: 1400, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

function Live() {
  useLiveData();
  useDemoReset();
  return null;
}

// no simulated network delay: the screens are the same, the tests just do not wait for it
Object.assign(dataService, { delayMs: [0, 0] });

let client: QueryClient | null = null;

export async function renderApp(screen: ReactElement, options: { scenario?: ScenarioId; as?: Role } = {}) {
  await dataService.signOut();
  if (options.scenario) demo!.loadScenario(options.scenario);
  if (options.as) await dataService.signIn(DEMO_LOGINS[options.as].login, DEMO_LOGINS[options.as].password);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <QueryClientProvider client={client}>
        <SessionProvider><Live />{screen}</SessionProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

export function cleanupApp(): void {
  demo!.setLive(false);
  client?.clear();
  client = null;
}
