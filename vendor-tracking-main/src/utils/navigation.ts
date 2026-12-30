/**
 * Vendor app navigation rules (feedback 22 Dec): the job screen (V3) is the hub of a job.
 *  - "Back" on V3 returns straight to the list it was opened from (My jobs or Alerts), no matter how
 *    many stage screens were visited in between.
 *  - Links "to the job" (V4 "Go to current stage", V3c running stage, V6/V8b "Back to job") go BACK to the
 *    V3 already on the stack instead of pushing a second copy.
 */
import { Href, router } from 'expo-router';
import { keptOverviewParams } from './keptState';

export function jobHref(jobId: string): Href {
  return { pathname: '/job/[id]', params: { id: jobId } } as Href;
}

/** Back to the job screen of `jobId` (pops the screens above it; opens it if it is not on the stack). */
export function backToJob(jobId: string): void {
  router.dismissTo(jobHref(jobId));
}

// ---------- admin portal (web: links push, so the browser back button works) ----------
/** "← Overview": the list as it was left (list / group by SO, vendor filter). */
export function backToOverview(): void {
  router.navigate({ pathname: '/admin', params: keptOverviewParams() } as Href);
}

export function adminPoHref(jobId: string): Href {
  return { pathname: '/admin/orders/[id]', params: { id: jobId } } as Href;
}

/** C5 vendor page (contact, login, KPIs, SOs with their POs). */
export function adminVendorHref(vendorId: string): Href {
  return { pathname: '/admin/vendors/[id]', params: { id: vendorId } } as Href;
}

/** SO numbers contain "/", so they are encoded (read back with `decodeParam`). */
export function adminSoHref(soNumber: string): Href {
  return { pathname: '/admin/sales-orders/[so]', params: { so: encodeURIComponent(soNumber) } } as Href;
}

/** Back from V3 to the tab list (My jobs / Alerts) – the first screen of the vendor stack. */
export function backToList(): void {
  if (router.canDismiss()) router.dismissAll();
  else router.replace('/jobs');
}

/** First page after login. */
export const homeOf = (role: 'admin' | 'vendor') => (role === 'admin' ? '/admin' : '/jobs') as '/admin' | '/jobs';
