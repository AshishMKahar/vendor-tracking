/**
 * Write hooks – one per DataService write function.
 * After success every query under DATA_KEY is refetched: one change (e.g. completing a stage) touches
 * the job, the lists, the alerts and the activity log, so a targeted list would be easy to get wrong.
 * Errors stay DataError objects – show them with `messageFor(error)`.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CompleteStageInput, CreatePurchaseOrderInput, CreateVendorInput, dataService, DateRequestInput, ImportRow, ProgressUpdateInput,
} from '@/data';
import { DATA_KEY } from './queries';

function useDataMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    // Start the refetch but don't wait for it: the screen's own onSuccess (usually navigation) runs first,
    // so a screen never re-renders with the changed data (e.g. "stage now running") before it leaves.
    onSuccess: () => { void qc.invalidateQueries({ queryKey: [DATA_KEY] }); },
  });
}

// ---------- vendor app ----------
export const useAcceptJob = () => useDataMutation((jobId: string) => dataService.acceptJob(jobId));
export const useStartStage = () =>
  useDataMutation((v: { stageId: string; startDate?: string }) => dataService.startStage(v.stageId, v.startDate));
export const useAddProgressUpdate = () => useDataMutation((input: ProgressUpdateInput) => dataService.addProgressUpdate(input));
export const useCompleteStage = () => useDataMutation((input: CompleteStageInput) => dataService.completeStage(input));
export const useRequestDateChange = () => useDataMutation((input: DateRequestInput) => dataService.requestDispatchDateChange(input));
export const useWithdrawDateRequest = () => useDataMutation((requestId: string) => dataService.withdrawDispatchDateRequest(requestId));

// ---------- admin portal ----------
export const useDecideDateRequest = () =>
  useDataMutation((v: { requestId: string; decision: 'approve' | 'reject'; comment?: string }) =>
    dataService.decideDispatchDateRequest(v.requestId, v.decision, v.comment));
/** C2: opening a PO marks its vendor updates as reviewed (team-wide). */
export const useMarkJobReviewed = () => useDataMutation((jobId: string) => dataService.markJobReviewed(jobId));
/** C1 "Latest updates" → "Mark all as seen": the same as opening each PO (no new interface method). */
export const useMarkJobsReviewed = () =>
  useDataMutation(async (jobIds: string[]) => { await Promise.all(jobIds.map((id) => dataService.markJobReviewed(id))); });
export const useEscalateJob =() => useDataMutation((v: { jobId: string; note?: string }) => dataService.escalateJob(v.jobId, v.note));
export const useCreatePurchaseOrder = () => useDataMutation((input: CreatePurchaseOrderInput) => dataService.createPurchaseOrder(input));
export const useImportPurchaseOrders = () =>
  useDataMutation((v: { rows: ImportRow[]; fileName?: string }) => dataService.importPurchaseOrders(v.rows, { fileName: v.fileName }));
/** C5 "+ Add vendor" (only the purchase team creates vendors, decided 29 Dec). */
export const useCreateVendor = () => useDataMutation((input: CreateVendorInput) => dataService.createVendor(input));
/** C5 "Create login" → username + password, shown once. */
export const useCreateVendorLogin = () => useDataMutation((vendorId: string) => dataService.createVendorLogin(vendorId));
/** C5 "Set new password" → new password, shown once. */
export const useResetVendorPassword = () => useDataMutation((vendorId: string) => dataService.resetVendorPassword(vendorId));

export const useRemoveVendor = () => useDataMutation((vendorId: string) => dataService.removeVendor(vendorId));
export const useRemoveVendorLogin = () => useDataMutation((vendorId: string) => dataService.removeVendorLogin(vendorId));
export const useMovePurchaseOrder = () =>
  useDataMutation((v: { jobId: string; soNumber: string; vendorId: string }) => dataService.movePurchaseOrder(v.jobId, v.soNumber, v.vendorId));
export const useRestorePurchaseOrder = () => useDataMutation((jobId: string) => dataService.restorePurchaseOrder(jobId));
export const useChangePassword = () =>
  useDataMutation((v: { current: string; next: string }) => dataService.changePassword(v.current, v.next));
