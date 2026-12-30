/** Messages between the tabs (and iframes) of one browser on the same address – demo mode only. */
import type { Channel } from './broadcast';

export type { Channel } from './broadcast';

export function openChannel<T>(name: string, onMessage: (message: T) => void): Channel<T> {
  if (typeof BroadcastChannel === 'undefined') return { post: () => {} }; // old browser / static rendering
  const channel = new BroadcastChannel(name);
  channel.onmessage = (e: MessageEvent<T>) => onMessage(e.data);
  return { post: (message) => channel.postMessage(message) };
}
