/**
 * C1 "Needs your action": hide an item for 1 hour or until tomorrow (decided 29 Dec – only for me, stored in this
 * browser, no database; see hiddenStore). It comes back when the time is up, when it gets worse (at risk → late, new
 * date request) or when the vendor does something on the PO (rules: `isActionHidden`). The sidebar count leaves hidden
 * items out too.
 */
import { useMemo } from 'react';
import { AdminActionItem, HiddenAction, HideOption, hideUntil, splitHiddenActions } from '@/data';
import { useSession } from '@/session/SessionProvider';
import { createHiddenStore, useMinuteTick } from './hiddenStore';

const store = createHiddenStore<HiddenAction>('hiddenActions');

export function useHiddenActions(items: AdminActionItem[]) {
  const { user } = useSession();
  const userId = user?.id ?? 'anonymous';
  const hidden = store.useList(userId);
  const now = useMinuteTick();
  const split = useMemo(() => splitHiddenActions(items, hidden, now), [items, hidden, now]);

  return {
    visible: split.visible,
    hidden: split.hidden,
    hide: (item: AdminActionItem, option: HideOption) => store.save(userId, [
      ...store.load(userId).filter((h) => h.jobId !== item.job.id),
      { jobId: item.job.id, kind: item.kind, until: hideUntil(option), lastVendorActivityAt: item.job.lastVendorActivityAt },
    ]),
    unhide: (item: AdminActionItem) => store.save(userId, store.load(userId).filter((h) => h.jobId !== item.job.id)),
    unhideAll: () => store.save(userId, []),
    /** when the item comes back (for "hidden until 14:30") */
    hiddenUntil: (item: AdminActionItem) => hidden.find((h) => h.jobId === item.job.id)?.until,
  };
}
