import { createElement } from 'react';

/** Web: the app itself in an iframe, with its own login (the /demo page shows portal and vendor app side by side). */
export function AppWindow({ path, title }: { path: string; title: string }) {
  return createElement('iframe', {
    src: path, title, allow: 'camera; microphone; geolocation',
    style: { border: 'none', width: '100%', height: '100%', display: 'block', backgroundColor: '#F3F4F6' },
  });
}
