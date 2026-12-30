/**
 * Test helpers: build POs with all 13 stages in a given state, relative to the demo day D.
 * Not a test file itself (Jest only runs *.test.ts).
 */
import { DataError, DataErrorCode, DateRequest, Job, ProofFile, STAGE_NAMES, Stage } from '../../interface/types';
import { addDays } from '../../../utils/dates';

/** The demo day of the Figma screens: Tuesday, 08 Dec 2026. */
export const D = '2026-12-08';
export const d = (offset: number) => addDays(D, offset);

export interface MakeJobOptions extends Partial<Job> {
  /** Number of completed stages (1..n). Default 0. */
  completed?: number;
  /** Stage n+1 is in progress. Default false. */
  running?: boolean;
  /** SOP of the running stage. Default D−1. */
  runningSince?: string;
  /** EOP of the last completed stage (earlier ones are spread before it). Default D−2. */
  lastCompletedEnd?: string;
}

let counter = 0;

/** 13 stages: 1..completed are completed (2 days each, ending at lastCompletedEnd), next one optionally running. */
export function makeStages(completed = 0, running = false, runningSince = d(-1), lastCompletedEnd = d(-2), idPrefix = 'st'): Stage[] {
  return STAGE_NAMES.map((name, i) => {
    const position = i + 1;
    const stage: Stage = { id: `${idPrefix}-${position}`, name, position, status: 'not_started', proofCount: 0 };
    if (position <= completed) {
      const end = addDays(lastCompletedEnd, -(completed - position) * 2);
      return { ...stage, status: 'completed', startDate: addDays(end, -1), endDate: end, proofCount: 1 };
    }
    if (running && position === completed + 1) {
      return { ...stage, status: 'in_progress', startDate: runningSince };
    }
    return stage;
  });
}

export function makeJob(opts: MakeJobOptions = {}): Job {
  const { completed = 0, running = false, runningSince, lastCompletedEnd, ...overrides } = opts;
  const n = ++counter;
  const id = overrides.id ?? `job-${n}`;
  const stages = overrides.stages ?? makeStages(completed, running, runningSince, lastCompletedEnd, `${id}-st`);
  const status: Job['status'] =
    overrides.status ?? (completed >= 13 ? 'completed' : running || completed > 0 ? 'in_progress' : 'accepted');
  const vendorId = overrides.vendorId ?? 'v-vestal';
  const vendorName = overrides.vendorName ?? 'Vestal';
  return {
    id,
    poNumber: `PO2627/${String(3000 + n).padStart(5, '0')}`,
    salesOrder: { id: 'so-1', soNumber: 'SO2526/01543', vendorId, vendorName },
    vendorId,
    vendorName,
    part: '511172001300 GUARD;SOCKET',
    quantity: 2,
    poDate: d(-10),
    dispatchDate: d(10),
    originalDispatchDate: overrides.dispatchDate ?? d(10),
    status,
    acceptedAt: status === 'new' ? undefined : `${d(-10)}T09:00:00`,
    ...overrides,
    stages,
  };
}

export function pendingRequest(job: Job, requestedDate = addDays(job.dispatchDate, 3), overrides: Partial<DateRequest> = {}): DateRequest {
  return {
    id: `req-${job.id}`,
    jobId: job.id,
    currentDate: job.dispatchDate,
    requestedDate,
    reason: 'supplier_material_delay',
    status: 'pending',
    createdAt: `${D}T10:00:00`,
    ...overrides,
  };
}

export function photo(overrides: Partial<ProofFile> = {}): ProofFile {
  return { uri: 'file:///photo.jpg', kind: 'photo', mimeType: 'image/jpeg', takenAt: `${D}T10:00:00`, ...overrides };
}

export function video(durationSec: number, overrides: Partial<ProofFile> = {}): ProofFile {
  return { uri: 'file:///video.mp4', kind: 'video', mimeType: 'video/mp4', durationSec, takenAt: `${D}T10:00:00`, ...overrides };
}

/** Expects `fn` to throw a DataError with `code`. */
export function expectCode(fn: () => unknown, code: DataErrorCode): void {
  let thrown: unknown;
  try {
    fn();
  } catch (e) {
    thrown = e;
  }
  if (!(thrown instanceof DataError)) {
    throw new Error(`Expected DataError ${code}, but ${thrown === undefined ? 'nothing was thrown' : `got ${String(thrown)}`}`);
  }
  expect(thrown.code).toBe(code);
}
