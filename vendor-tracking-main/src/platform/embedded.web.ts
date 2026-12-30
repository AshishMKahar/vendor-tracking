/** Web: true inside an iframe, e.g. the two halves of the /demo page. */
export const isEmbedded: boolean = typeof window !== 'undefined' && window.self !== window.top;
