/** Phase 5 helpers: V7 hint + note, V5/V11 proof text, V8 earlier request line, V12 alert time. */
import { DateRequest, ProofFile } from '../interface/types';
import { showSurfaceFinishHint, SURFACE_FINISH_HINT_DAYS } from '../interface/rules';
import { dateAnswerText, dateRequestHistoryText, proofCapturedText, readyToStartText } from '../interface/texts';
import { formatAlertTime, timestampAt } from '../../utils/dates';
import { D, d, makeJob } from './helpers/makeJob';

describe('showSurfaceFinishHint (V7 amber hint)', () => {
  it('V7 demo: dispatch in 10 days → deadline in 5 days → shown', () => {
    const job = makeJob({ completed: 5, dispatchDate: d(10) });
    expect(showSurfaceFinishHint(job, job.stages[5], D)).toBe(true);
  });
  it(`not shown when the deadline is more than ${SURFACE_FINISH_HINT_DAYS} days away`, () => {
    const job = makeJob({ completed: 5, dispatchDate: d(5 + SURFACE_FINISH_HINT_DAYS + 1) });
    expect(showSurfaceFinishHint(job, job.stages[5], D)).toBe(false);
  });
  it('shown when the deadline has passed (at risk)', () => {
    const job = makeJob({ completed: 2, dispatchDate: d(3) });
    expect(showSurfaceFinishHint(job, job.stages[2], D)).toBe(true);
  });
  it('not shown for stages after Surface Finish or when it is reached', () => {
    const job = makeJob({ completed: 11, dispatchDate: d(3) });
    expect(showSurfaceFinishHint(job, job.stages[11], D)).toBe(false);
  });
});

describe('readyToStartText (V7 green note)', () => {
  it('later stage: previous stage and its EOP', () => {
    const job = makeJob({ completed: 5, lastCompletedEnd: D });
    expect(readyToStartText(job, job.stages[5])).toBe('Previous stage Bending completed 08 Dec – Fitting can now be started.');
  });
  it('first stage: acceptance day', () => {
    const job = makeJob({ completed: 0, acceptedAt: timestampAt(D, '09:00') });
    expect(readyToStartText(job, job.stages[0])).toBe('Job accepted on 08 Dec – RM can now be started.');
  });
});

describe('proofCapturedText (V5 / V11)', () => {
  const base: ProofFile = { uri: 'file:///p.jpg', kind: 'photo', mimeType: 'image/jpeg', takenAt: timestampAt(D, '11:42') };
  it('photo with location', () => {
    expect(proofCapturedText({ ...base, location: { lat: 1, lng: 2 } })).toBe('1 photo taken · 08 Dec, 11:42 · location stamped');
  });
  it('video without location', () => {
    expect(proofCapturedText({ ...base, kind: 'video', mimeType: 'video/mp4', durationSec: 7.2 })).toBe('1 video (7 s) taken · 08 Dec, 11:42 · no location');
  });
});

describe('date request answer texts (V2 row, V8 history – 29 Dec)', () => {
  const req = (overrides: Partial<DateRequest>): DateRequest => ({
    id: 'r', jobId: 'j', currentDate: d(-1), requestedDate: d(2), reason: 'other', status: 'rejected',
    createdAt: timestampAt(d(-2), '10:00'), ...overrides,
  });
  it('row line and history line', () => {
    expect(dateAnswerText(req({}))).toBe('Date request for 10 Dec rejected – 07 Dec stays');
    expect(dateAnswerText(req({ status: 'approved' }))).toBe('Date request approved – new dispatch date 10 Dec');
    expect(dateRequestHistoryText(req({ reason: 'machine_breakdown' }))).toBe('Asked for 10 Dec on 06 Dec · Machine breakdown');
  });
});

describe('formatAlertTime (V12)', () => {
  it.each([
    [timestampAt(D, '08:00'), 'Today 08:00'],
    [timestampAt(d(-1), '17:00'), 'Yesterday'],
    [timestampAt(d(-2), '14:30'), '06 Dec 14:30'],
  ])('%s → %s', (ts, expected) => {
    expect(formatAlertTime(ts, D)).toBe(expected);
  });
});
