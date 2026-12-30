/** Text helpers added in Phase 4 (V2 rows, V3 DispatchRow, V3c, V4). */
import { Update } from '../interface/types';
import {
  attentionExplanation, dispatchRelativeText, lockedStageReason, proofSummary, shortStageName, stageProgressText,
} from '../interface/texts';
import { D, d, makeJob, pendingRequest } from './helpers/makeJob';

describe('dispatchRelativeText', () => {
  it.each([
    [10, 'in 10 days'], [1, 'tomorrow'], [0, 'today'], [-1, '1 day late'], [-3, '3 days late'],
  ])('dispatch in %i days → %s', (offset, expected) => {
    expect(dispatchRelativeText(makeJob({ dispatchDate: d(offset) }), D)).toBe(expected);
  });
});

describe('stageProgressText', () => {
  it('running stage with position', () => {
    expect(stageProgressText(makeJob({ completed: 7, running: true }))).toBe('Turning (8/13)');
  });
  it('accepted, nothing started', () => {
    expect(stageProgressText(makeJob({ completed: 0 }))).toBe('RM (raw material) not started');
  });
  it('between two stages', () => {
    expect(stageProgressText(makeJob({ completed: 5 }))).toBe('Fitting not started');
  });
  it('dispatched', () => {
    expect(stageProgressText(makeJob({ completed: 13 }))).toBe('Dispatched');
  });
});

describe('proofSummary', () => {
  const update = (stageId: string, kinds: ('photo' | 'video')[]): Update => ({
    id: `u-${stageId}-${kinds.join()}`, stageId, stageName: 'Bending', createdAt: `${D}T10:00:00`, isCompletion: false,
    media: kinds.map((kind, i) => ({ id: `m${i}`, url: '', kind, takenAt: `${D}T10:00:00` })),
  });
  it('counts photos and videos of one stage only', () => {
    const updates = [update('s1', ['photo']), update('s1', ['photo']), update('s1', ['video']), update('s2', ['photo'])];
    expect(proofSummary(updates, 's1')).toBe('2 photos · 1 video');
    expect(proofSummary(updates, 's2')).toBe('1 photo');
    expect(proofSummary(updates, 's3')).toBe('');
  });
});

describe('attentionExplanation (V3 LATE / AT RISK box)', () => {
  it('late', () => {
    const job = makeJob({ completed: 7, running: true, dispatchDate: d(-1) });
    expect(attentionExplanation(job, D)).toBe(
      'The dispatch date has passed and the job is not dispatched yet. Finish the remaining stages, or ask for a new dispatch date.');
  });
  it('late with a pending date request', () => {
    const base = makeJob({ completed: 7, running: true, dispatchDate: d(-1) });
    const job = { ...base, pendingDateRequest: pendingRequest(base) };
    expect(attentionExplanation(job, D)).toMatch(/not dispatched yet\. Your request for a new dispatch date is waiting/);
  });
  it('at risk: Surface Finish overdue', () => {
    const job = makeJob({ completed: 2, running: true, dispatchDate: d(3) });
    expect(attentionExplanation(job, D)).toBe(
      'Surface Finish (stage 11) should have been reached by 06 Dec, 5 days before dispatch. Speed up, or ask for a new dispatch date.');
  });
  it('at risk: Surface Finish due today', () => {
    const job = makeJob({ completed: 2, running: true, dispatchDate: d(5) });
    expect(attentionExplanation(job, D)).toMatch(/^Surface Finish \(stage 11\) should be reached today \(08 Dec\)/);
  });
  it('at risk with a pending date request', () => {
    const base = makeJob({ completed: 2, running: true, dispatchDate: d(3) });
    const job = { ...base, pendingDateRequest: pendingRequest(base) };
    expect(attentionExplanation(job, D)).toMatch(/waiting for the purchase team\.$/);
  });
  it('no box for on track, new and completed jobs', () => {
    expect(attentionExplanation(makeJob({ completed: 4, running: true, dispatchDate: d(10) }), D)).toBeNull();
    expect(attentionExplanation(makeJob({ status: 'new', dispatchDate: d(14) }), D)).toBeNull();
    expect(attentionExplanation(makeJob({ completed: 13, dispatchDate: d(-1) }), D)).toBeNull();
  });
});

describe('shortStageName', () => {
  it('drops the explanation in brackets', () => {
    expect(shortStageName('RM (raw material)')).toBe('RM');
    expect(shortStageName('Milling/Boring')).toBe('Milling/Boring');
  });
});

describe('lockedStageReason (V4)', () => {
  it('next stage after the running one (design text)', () => {
    const job = makeJob({ completed: 4, running: true });
    expect(lockedStageReason(job, job.stages[5])).toBe(
      'Stages are done in order. Fitting can be started once the current stage, Bending (5 of 13), is completed.');
  });
  it('a stage further ahead', () => {
    const job = makeJob({ completed: 4, running: true });
    expect(lockedStageReason(job, job.stages[8])).toBe(
      'Stages are done in order. SG/CG can be started once all stages before it are completed – current stage: Bending (5 of 13).');
  });
  it('job not accepted yet', () => {
    const job = makeJob({ status: 'new' });
    expect(lockedStageReason(job, job.stages[0])).toMatch(/^Accept the job first/);
  });
});
