/** Demo mode (docs/spike-plan.md) for screens: status + controls. `active: false` = the real app, nothing of the demo shows. */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { router } from 'expo-router';
import {
  demo, DEMO_FILES, DEMO_LOGINS, DEMO_SCENARIOS, DemoFile, DemoStatus, demoScenario, messageFor, Role, ScenarioId, todayISO,
} from '@/data';
import { downloadExcel } from '@/platform/excel';
import { useSession } from '@/session/SessionProvider';
import { clearKeptState, keepOverviewParams } from '@/utils/keptState';
import { DATA_KEY } from './queries';

const OFF: DemoStatus = { scenario: 'normal', dayOffset: 0, epoch: 0, live: false };
const never = () => () => {};

export function useDemoStatus(): DemoStatus {
  return useSyncExternalStore(demo?.subscribe ?? never, demo?.getStatus ?? (() => OFF), () => OFF);
}

export const homeOf = (role: Role) => (role === 'admin' ? '/admin' : '/jobs') as '/admin' | '/jobs';

export function useDemo() {
  const status = useDemoStatus();
  const { signIn, user } = useSession();

  /** Log in without typing (portal or vendor app). */
  const enter = async (role: Role) => {
    if (!demo) return;
    if (user?.role !== role) await signIn(DEMO_LOGINS[role].login, DEMO_LOGINS[role].password);
    router.replace(homeOf(role));
  };

  return {
    active: !!demo,
    status,
    scenario: demoScenario(status.scenario),
    scenarios: DEMO_SCENARIOS,
    files: DEMO_FILES,
    enter,
    load: (id: ScenarioId) => demo?.loadScenario(id),
    start: async (id: ScenarioId, role: Role) => { demo?.loadScenario(id); await enter(role); },
    restart: () => demo?.restart(),
    nextDay: () => demo?.nextDay() ?? 0,
    vendorStep: async (): Promise<string> => {
      try {
        return (await demo?.simulateVendorStep()) ?? 'No open PO – load another scenario';
      } catch (e) {
        return messageFor(e);
      }
    },
    setLive: (on: boolean, onStep?: (text: string) => void) => demo?.setLive(on, onStep),
    download: (file: DemoFile) => downloadExcel(file.build(todayISO()), file.file),
  };
}

/**
 * Mounted once in the root layout. When "today" or the whole data set changed (also from another tab), every screen
 * loads again – "today" is not part of the query data, so a normal refetch would not redraw it. A new scenario also
 * goes back to the first page, because the open PO may not exist anymore.
 */
export function useDemoReset(): void {
  const qc = useQueryClient();
  const { user } = useSession();
  const { epoch, dayOffset } = useDemoStatus();
  const lastEpoch = useRef(epoch);
  const role = user?.role;
  useEffect(() => {
    if (lastEpoch.current === epoch) return;
    lastEpoch.current = epoch;
    void qc.resetQueries({ queryKey: [DATA_KEY] });
    if (dayOffset === 0) {
      clearKeptState();
      keepOverviewParams({});
      if (role) router.replace(homeOf(role));
    }
  }, [epoch, dayOffset, role, qc]);
}
