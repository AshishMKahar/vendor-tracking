/**
 * Messages between the tabs of one browser (demo mode only). Native version: there are no tabs, nothing happens.
 */
export interface Channel<T> { post: (message: T) => void }

export function openChannel<T>(name: string, onMessage: (message: T) => void): Channel<T> {
  void name; void onMessage;
  return { post: () => {} };
}
