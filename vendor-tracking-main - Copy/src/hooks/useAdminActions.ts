/**
 * State + data calls behind the admin actions (C1, C2, C8): approve / reject a date request, escalate, call vendor.
 * The screen renders the dialogs with `dialogs` (src/ui/AdminDialogs) and shows `notice` after a success.
 */
import { useRef, useState } from 'react';
import { DateRequest, formatShort, Job, messageFor } from '@/data';
import type { VendorContact } from '@/ui/AdminDialogs';
import { useDecideDateRequest, useEscalateJob } from './mutations';

export function useAdminActions() {
  const decide = useDecideDateRequest();
  const escalate = useEscalateJob();
  const [notice, setNotice] = useState<string | null>(null);
  const [callFor, setCallFor] = useState<VendorContact | null>(null);
  const [escalateFor, setEscalateFor] = useState<Job | null>(null);
  const [rejectFor, setRejectFor] = useState<{ request: DateRequest; poNumber: string } | null>(null);
  const [approveError, setApproveError] = useState<string | null>(null);

  /** C2 "Approve 21 Dec": asks first, then the dispatch date changes. */
  const [approveFor, setApproveFor] = useState<Job | null>(null);
  function confirmApprove() {
    const job = approveFor;
    setApproveFor(null);
    if (!job) return;
    const req = job.pendingDateRequest;
    if (!req) return;
    setApproveError(null);
    decide.mutate({ requestId: req.id, decision: 'approve' }, {
      onSuccess: () => setNotice(
        `Approved – the new dispatch date of ${job.poNumber} is ${formatShort(req.requestedDate)}. The vendor sees it in the app.`,
      ),
      onError: (e) => setApproveError(messageFor(e)),
    });
  }

  function reject(comment: string) {
    if (!rejectFor) return;
    const { request, poNumber } = rejectFor;
    decide.mutate({ requestId: request.id, decision: 'reject', comment }, {
      onSuccess: () => {
        setRejectFor(null);
        setNotice(`Rejected – ${formatShort(request.currentDate)} stays the dispatch date of ${poNumber}. The vendor sees your comment.`);
      },
    });
  }

  // `isPending` only turns true after the next render, so a fast double click would send twice (bug report #2).
  // The ref blocks the second click at once; the data layer also ignores a repeat within 3 s.
  const escalating = useRef(false);
  function sendEscalation(note: string) {
    if (!escalateFor || escalating.current) return;
    escalating.current = true;
    const job = escalateFor;
    escalate.mutate({ jobId: job.id, note: note.trim() || undefined }, {
      onSuccess: () => {
        setEscalateFor(null);
        setNotice(`${job.poNumber} escalation recorded – it shows on the PO and in the activity log. Remember to tell the Purchase/Materials Manager.`);
      },
      onSettled: () => { escalating.current = false; },
    });
  }

  const deciding = decide.isPending;
  return {
    notice,
    clearNotice: () => setNotice(null),
    approve: (job: Job) => setApproveFor(job),
    /** true while an approve or reject is being saved */
    deciding,
    approveError,
    openCall: (contact: VendorContact) => setCallFor(contact),
    openEscalate: (job: Job) => { escalate.reset(); setEscalateFor(job); },
    openReject: (job: Job) => {
      if (!job.pendingDateRequest) return;
      decide.reset();
      setRejectFor({ request: job.pendingDateRequest, poNumber: job.poNumber });
    },
    /** Props for <CallVendorDialog>, <EscalateDialog>, <RejectDialog>. */
    dialogs: {
      approve: { request: approveFor?.pendingDateRequest ?? null, busy: decide.isPending, onConfirm: confirmApprove, onClose: () => setApproveFor(null) },
      call: { contact: callFor, onClose: () => setCallFor(null) },
      escalate: {
        poNumber: escalateFor?.poNumber ?? null, busy: escalate.isPending,
        error: escalate.error ? messageFor(escalate.error) : null,
        onSubmit: sendEscalation, onClose: () => setEscalateFor(null),
      },
      reject: {
        request: rejectFor?.request ?? null, busy: deciding && !!rejectFor,
        error: rejectFor && decide.error ? messageFor(decide.error) : null,
        onSubmit: reject, onClose: () => setRejectFor(null),
      },
    },
  };
}
