import { useState } from 'react';
import { LinkText } from './components';

/** Draws a long list in steps: `shown` is what to render, `more` is the "Show more" link (null at the end). */
export function usePaged<T>(items: T[], size: number) {
  const [limit, setLimit] = useState(size);
  const rest = items.length - limit;
  return {
    shown: rest > 0 ? items.slice(0, limit) : items,
    more: rest > 0 ? <LinkText label={`Show ${Math.min(size, rest)} more (${rest} left)`} onPress={() => setLimit(limit + size)} /> : null,
  };
}
