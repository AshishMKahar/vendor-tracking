import { useEffect, useRef } from 'react';

const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
export const HOTKEY_LABEL: string = isMac ? '⌘K' : 'Ctrl K';

/** Web: Ctrl/Cmd + key anywhere on the page (the browser's own action for it is stopped). */
export function useHotkey(key: string, onPress: () => void): void {
  const callback = useRef(onPress);
  useEffect(() => { callback.current = onPress; });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === key) {
        e.preventDefault();
        callback.current();
      }
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [key]);
}
