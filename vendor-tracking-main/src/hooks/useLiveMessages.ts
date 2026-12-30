/**
 * Short messages when a vendor does something while the portal is open. Built on the activity log that is loaded anyway
 * (and refreshed by the live updates), so it works the same with any data source.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityEvent, VENDOR_ACTIVITY_TYPES } from '@/data';
import { useActivity } from './queries';

export const MESSAGE_VISIBLE_MS = 8000;
export const MAX_MESSAGES = 3;

/** New vendor events since the last look. "Stage started" is left out: it follows "stage completed" in the same moment. */
export function newVendorEvents(events: ActivityEvent[], seen: ReadonlySet<string>): ActivityEvent[] {
  return events.filter((e) => !seen.has(e.id) && VENDOR_ACTIVITY_TYPES.includes(e.type) && e.type !== 'stage_started');
}

const sameEvent = (a: ActivityEvent, b: ActivityEvent) => a.id === b.id && a.createdAt === b.createdAt && a.text === b.text;

/**
 * The log only grows. If its newest known event is gone, this is another data set (other user):
 * nothing in it is news. An empty log counts the same – a vendor event can never be the first one of a PO.
 */
export function isSameLog(before: ActivityEvent[] | null, now: ActivityEvent[]): before is ActivityEvent[] {
  if (!before || before.length === 0) return false;
  const newest = before.reduce((a, b) => (b.createdAt > a.createdAt ? b : a));
  return now.some((e) => sameEvent(e, newest));
}

export function useLiveMessages() {
  const { data: events } = useActivity();
  const last = useRef<ActivityEvent[] | null>(null); // null = first load: everything that is already there is not news
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const [messages, setMessages] = useState<ActivityEvent[]>([]);
  const dismiss = useCallback((id: string) => setMessages((list) => list.filter((m) => m.id !== id)), []);

  useEffect(() => {
    const before = last.current;
    last.current = events ?? null;
    if (!events || !isSameLog(before, events)) { setMessages([]); return; }
    const fresh = newVendorEvents(events, new Set(before.map((e) => e.id)));
    if (fresh.length === 0) return;
    setMessages((list) => [...fresh, ...list].slice(0, MAX_MESSAGES));
    for (const e of fresh) {
      const t = setTimeout(() => { timers.current.delete(t); dismiss(e.id); }, MESSAGE_VISIBLE_MS);
      timers.current.add(t);
    }
  }, [events, dismiss]);
  useEffect(() => { const all = timers.current; return () => all.forEach(clearTimeout); }, []);

  return { messages, dismiss };
}
