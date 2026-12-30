/**
 * V12 Alerts (29 Dec, test feedback), both only on this device, no database (like the admin's C1 hiding, see hiddenStore):
 *  - the vendor can hide a "Needs your action" alert (late, at risk, new job) for 1 hour or until tomorrow. It comes
 *    back when the time is up, or at once when it changes (at risk → late is a new alert);
 *  - an answer from the purchase team counts in the badge until the vendor opens it; then it leaves the list.
 */
import { useMemo } from 'react';
import {
  addDays, Alert, alertsBadgeCount, HiddenAlert, HideOption, hideUntil, isOpenedAnswer, SEEN_ALERT_KEEP_DAYS, SeenAlert, splitHiddenAlerts, todayISO,
} from '@/data';
import { useSession } from '@/session/SessionProvider';
import { createHiddenStore, useMinuteTick } from './hiddenStore';
import { useMyAlerts } from './queries';

const store = createHiddenStore<HiddenAlert>('hiddenAlerts');
const seenStore = createHiddenStore<SeenAlert>('seenAlerts');

export function useHiddenAlerts(alerts: Alert[]) {
  const { user } = useSession();
  const userId = user?.id ?? 'anonymous';
  const hidden = store.useList(userId);
  const seen = seenStore.useList(userId);
  const now = useMinuteTick();
  const split = useMemo(
    () => splitHiddenAlerts(alerts.filter((a) => !isOpenedAnswer(a, seen)), hidden, now),
    [alerts, seen, hidden, now],
  );

  return {
    visible: split.visible,
    hidden: split.hidden,
    hide: (alert: Alert, option: HideOption) => store.save(userId, [
      ...store.load(userId).filter((h) => h.alertId !== alert.id),
      { alertId: alert.id, until: hideUntil(option) },
    ]),
    /** an answer was opened: it no longer counts and leaves the list (other alerts: nothing happens) */
    markOpened: (alert: Alert) => {
      if (alert.type !== 'date_request_answered' || isOpenedAnswer(alert, seenStore.load(userId))) return;
      seenStore.save(userId, [...seenStore.load(userId), { alertId: alert.id, until: `${addDays(todayISO(), SEEN_ALERT_KEEP_DAYS)}T00:00:00` }]);
    },
    unhide: (alert: Alert) => store.save(userId, store.load(userId).filter((h) => h.alertId !== alert.id)),
    /** when the alert comes back ("back 14:30") */
    hiddenUntil: (alert: Alert) => hidden.find((h) => h.alertId === alert.id)?.until,
  };
}

/** Red count on the Alerts tab: "Needs your action" alerts not hidden right now + answers not opened yet. */
export function useAlertsBadgeCount(): number {
  const { data } = useMyAlerts();
  const { visible } = useHiddenAlerts(data ?? []);
  return alertsBadgeCount(visible);
}
