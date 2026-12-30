/**
 * Read hooks – one per DataService read function. Screens use these, never `dataService` directly.
 * All query keys start with DATA_KEY, so "invalidate everything" is one call (mutations, live updates).
 */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ActivityFilter, adminActionItems, dataService, JobFilter, todayISO } from '@/data';
import { useHiddenActions } from './useHiddenActions';
import { useSession } from '@/session/SessionProvider';

export const DATA_KEY = 'data';

export const keys = {
  myJobs: () => [DATA_KEY, 'myJobs'] as const,
  myVendor: () => [DATA_KEY, 'myVendor'] as const,
  myAlerts: () => [DATA_KEY, 'myAlerts'] as const,
  job: (id: string) => [DATA_KEY, 'job', id] as const,
  salesOrder: (so: string) => [DATA_KEY, 'salesOrder', so] as const,
  allJobs: (filter?: JobFilter) => [DATA_KEY, 'allJobs', filter ?? {}] as const,
  activity: (filter?: ActivityFilter) => [DATA_KEY, 'activity', filter ?? {}] as const,
  vendors: () => [DATA_KEY, 'vendors'] as const,
  vendor: (id: string) => [DATA_KEY, 'vendor', id] as const,
  imports: (limit?: number) => [DATA_KEY, 'imports', limit ?? 0] as const,
};

function useRole() {
  return useSession().user?.role;
}

// ---------- vendor app ----------
export function useMyJobs() {
  const role = useRole();
  return useQuery({ queryKey: keys.myJobs(), queryFn: () => dataService.listMyJobs(), enabled: role === 'vendor' });
}

export function useMyVendorProfile() {
  const role = useRole();
  return useQuery({ queryKey: keys.myVendor(), queryFn: () => dataService.getMyVendorProfile(), enabled: role === 'vendor' });
}

export function useMyAlerts() {
  const role = useRole();
  return useQuery({ queryKey: keys.myAlerts(), queryFn: () => dataService.listMyAlerts(), enabled: role === 'vendor' });
}

// ---------- both ----------
export function useJob(jobId: string | undefined) {
  const role = useRole();
  return useQuery({ queryKey: keys.job(jobId ?? ''), queryFn: () => dataService.getJob(jobId!), enabled: !!role && !!jobId });
}

export function useSalesOrder(soNumber: string | undefined) {
  const role = useRole();
  return useQuery({
    queryKey: keys.salesOrder(soNumber ?? ''), queryFn: () => dataService.getSalesOrder(soNumber!), enabled: !!role && !!soNumber,
  });
}

// ---------- admin portal ----------
export function useAllJobs(filter?: JobFilter) {
  const role = useRole();
  return useQuery({ queryKey: keys.allJobs(filter), queryFn: () => dataService.listAllJobs(filter), enabled: role === 'admin' });
}

/** `enabled: false` waits (e.g. C2 until the job – and so the filter – is known). */
export function useActivity(filter?: ActivityFilter, options: { enabled?: boolean } = {}) {
  const role = useRole();
  return useQuery({
    queryKey: keys.activity(filter), queryFn: () => dataService.listActivity(filter),
    enabled: role === 'admin' && options.enabled !== false,
  });
}

export function useVendors() {
  const role = useRole();
  return useQuery({ queryKey: keys.vendors(), queryFn: () => dataService.listVendors(), enabled: role === 'admin' });
}

/** C4 "Recent imports" (team-wide). */
export function useImports(limit?: number) {
  const role = useRole();
  return useQuery({ queryKey: keys.imports(limit), queryFn: () => dataService.listImports(limit), enabled: role === 'admin' });
}

export function useVendor(vendorId: string | undefined) {
  const role = useRole();
  return useQuery({ queryKey: keys.vendor(vendorId ?? ''), queryFn: () => dataService.getVendor(vendorId!), enabled: role === 'admin' && !!vendorId });
}

// ---------- badge counts (the vendor's Alerts badge: useHiddenAlerts.ts) ----------
/**
 * C-sidebar "Overview" badge: POs that need the purchase team (late, at risk, open date request) – without the ones
 * I hid for a while (29 Dec), so the badge matches the box.
 */
export function useAdminActionCount(): number {
  const { data } = useAllJobs();
  const today = todayISO();
  const items = useMemo(() => (data ? adminActionItems(data, today) : []), [data, today]);
  return useHiddenActions(items).visible.length;
}
