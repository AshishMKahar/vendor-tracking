/**
 * Component tests (Phase 4): PoRow variants (V2), DispatchRow variants (V3 family), StageStepper caption/outline.
 * Rendered in memory with React Native Testing Library – no device needed. Demo day D = Tue 08 Dec 2026.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { D, d, makeJob, makeStages, pendingRequest } from '@/data/__tests__/helpers/makeJob';
import { DateRequestHistory } from '../DateRequestHistory';
import { DispatchRow } from '../DispatchRow';
import { PoRow } from '../JobList';
import { AttentionBanner, isLoadableImageUrl, MediaThumb } from '../StageCards';
import { StageStepper } from '../stages';

const noop = () => {};

/** true when `node` sits somewhere below `ancestor` in the rendered tree */
function isInside(node: { parent: unknown }, ancestor: unknown): boolean {
  let p = node.parent as { parent: unknown } | null;
  while (p) {
    if (p === ancestor) return true;
    p = p.parent as { parent: unknown } | null;
  }
  return false;
}

describe('PoRow (V2)', () => {
  it('late: red attention row with tag, stage and what to do', async () => {
    const job = makeJob({ completed: 7, running: true, dispatchDate: d(-1), part: '512330 SHAFT' });
    await render(<PoRow job={job} today={D} onPress={noop} />);
    expect(screen.getByTestId('po-row-attention')).toBeTruthy();
    expect(screen.getByText('LATE · 1 DAY')).toBeTruthy();
    expect(screen.getByText('512330 SHAFT · Turning (8/13)')).toBeTruthy();
    expect(screen.getByText('Dispatch was 07 Dec – update or change date')).toBeTruthy();
  });

  it('at risk: Surface Finish overdue', async () => {
    const job = makeJob({ completed: 2, running: true, dispatchDate: d(3) });
    await render(<PoRow job={job} today={D} onPress={noop} />);
    expect(screen.getByText('AT RISK')).toBeTruthy();
    expect(screen.getByText('Dispatch 11 Dec – Surface Finish is overdue')).toBeTruthy();
  });

  it('new job: ACCEPT TODAY with Accept button that does not open the job', async () => {
    const onPress = jest.fn();
    const onAccept = jest.fn();
    const job = makeJob({ status: 'new', dispatchDate: d(14), quantity: 1, part: '880115 BRACKET' });
    await render(<PoRow job={job} today={D} onPress={onPress} onAccept={onAccept} />);
    expect(screen.getByTestId('po-row-new')).toBeTruthy();
    expect(screen.getByText('ACCEPT TODAY')).toBeTruthy();
    expect(screen.getByText('880115 BRACKET · Qty 1 · dispatch 22 Dec')).toBeTruthy();
    await fireEvent.press(screen.getByText('Accept job'));
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('new job: Accept job is not nested inside the row button (no <button> in <button> on web)', async () => {
    const job = makeJob({ status: 'new', dispatchDate: d(14) });
    await render(<PoRow job={job} today={D} onPress={noop} onAccept={noop} />);
    const row = screen.getByTestId('po-row-new');
    expect(screen.getByRole('button', { name: 'Accept job' })).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: 'Accept job' }).filter((b) => isInside(b, row))).toHaveLength(0);
  });

  it('on track: white row with dispatch date and short part name', async () => {
    const onPress = jest.fn();
    const job = makeJob({ completed: 4, running: true, dispatchDate: d(10) });
    await render(<PoRow job={job} today={D} onPress={onPress} />);
    expect(screen.getByTestId('po-row-normal')).toBeTruthy();
    expect(screen.getByText('Dispatch 18 Dec')).toBeTruthy();
    expect(screen.getByText('GUARD;SOCKET · Bending (5/13) · on track')).toBeTruthy();
    expect(screen.queryByText(/LATE|AT RISK|ACCEPT/)).toBeNull();
    await fireEvent.press(screen.getByTestId('po-row-normal'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('completed: dispatched date and on time / late', async () => {
    const onTime = makeJob({ completed: 13, dispatchDate: d(-1), lastCompletedEnd: d(-2) });
    await render(<PoRow job={onTime} today={D} onPress={noop} />);
    expect(screen.getByTestId('po-row-completed')).toBeTruthy();
    expect(screen.getByText('Dispatched 06 Dec')).toBeTruthy();
    expect(screen.getByText('GUARD;SOCKET · on time')).toBeTruthy();

    const late = makeJob({ completed: 13, dispatchDate: d(-4), lastCompletedEnd: d(-2) });
    await render(<PoRow job={late} today={D} onPress={noop} />);
    expect(screen.getByText('GUARD;SOCKET · 2 days late')).toBeTruthy();
  });
});

describe('answer to a date request (29 Dec): My jobs line, dispatch row tag, V8 history', () => {
  const late = makeJob({ completed: 7, running: true, dispatchDate: d(-1) });
  const rejected = pendingRequest(late, d(2), { status: 'rejected', decidedAt: `${d(-2)}T14:30:00`, decisionComment: 'Please call us.' });
  it('My jobs row: red line with the date that stays and the comment', async () => {
    await render(<PoRow job={{ ...late, latestDateRequest: rejected }} today={D} onPress={noop} />);
    expect(screen.getByTestId('po-row-answer')).toHaveTextContent('✕ Date request for 10 Dec rejected – 07 Dec staysPurchase team: “Please call us.”');
  });
  it('older than a week: no line', async () => {
    await render(<PoRow job={{ ...late, latestDateRequest: { ...rejected, decidedAt: `${d(-9)}T14:30:00` } }} today={D} onPress={noop} />);
    expect(screen.queryByTestId('po-row-answer')).toBeNull();
  });
  it('dispatch row: "Request rejected" tag, Change › still opens V8', async () => {
    await render(<DispatchRow job={{ ...late, latestDateRequest: rejected }} today={D} onChange={noop} onView={noop} />);
    expect(screen.getByText('Request rejected')).toBeTruthy();
    expect(screen.getByText('Change ›')).toBeTruthy();
  });
  it('V8 history: status, what was asked, the purchase team comment', async () => {
    await render(<DateRequestHistory requests={[rejected, { ...rejected, id: 'old', status: 'approved', decisionComment: undefined }]} />);
    expect(screen.getByText('REJECTED')).toBeTruthy();
    expect(screen.getByText('APPROVED')).toBeTruthy();
    expect(screen.getByTestId(`history-${rejected.id}`)).toHaveTextContent(/Answered 06 Dec, 14:30.*Asked for 10 Dec on 08 Dec · Supplier \/ material delay.*Purchase team: “Please call us.”/);
  });
});

describe('DispatchRow (V3 family)', () => {
  it('normal: date, "in 10 days", Change › opens V8', async () => {
    const onChange = jest.fn();
    const job = makeJob({ completed: 4, running: true, dispatchDate: d(10) });
    await render(<DispatchRow job={job} today={D} onChange={onChange} onView={noop} />);
    expect(screen.getByTestId('dispatch-row-normal')).toBeTruthy();
    expect(screen.getByText('18 Dec 2026')).toBeTruthy();
    expect(screen.getByText('in 10 days')).toBeTruthy();
    await fireEvent.press(screen.getByText('Change ›'));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('pending request: purple, "21 Dec requested", View › opens V8b', async () => {
    const onView = jest.fn();
    const base = makeJob({ completed: 5, running: true, dispatchDate: d(10) });
    const job = { ...base, pendingDateRequest: pendingRequest(base, d(13)) };
    await render(<DispatchRow job={job} today={D} onChange={noop} onView={onView} />);
    expect(screen.getByTestId('dispatch-row-pending')).toBeTruthy();
    expect(screen.getByText('21 Dec requested')).toBeTruthy(); // shown uppercase by the Tag style
    expect(screen.queryByText('Change ›')).toBeNull();
    await fireEvent.press(screen.getByText('View ›'));
    expect(onView).toHaveBeenCalledTimes(1);
  });

  it('late: plain row with red date and "1 day late" (the warning itself is the banner), Change ›', async () => {
    const job = makeJob({ completed: 7, running: true, dispatchDate: d(-1) });
    await render(<DispatchRow job={job} today={D} onChange={noop} onView={noop} />);
    const row = screen.getByTestId('dispatch-row-late');
    expect(row).toHaveStyle({ backgroundColor: '#FFFFFF' });
    expect(screen.getByText('07 Dec 2026')).toHaveStyle({ color: '#B91C1C' });
    expect(screen.getByText('1 day late')).toHaveStyle({ color: '#B91C1C' });
    expect(screen.queryByText('1 DAY LATE')).toBeNull();
    expect(screen.getByText('Change ›')).toBeTruthy();
  });

  it('new job: no Change › (a date request needs an accepted job)', async () => {
    const job = makeJob({ status: 'new', dispatchDate: d(14) });
    await render(<DispatchRow job={job} today={D} onChange={noop} onView={noop} />);
    expect(screen.getByText('in 14 days')).toBeTruthy();
    expect(screen.queryByText('Change ›')).toBeNull();
  });

  it('completed: "Dispatched" with the actual date, no action', async () => {
    const job = makeJob({ completed: 13, dispatchDate: d(-1), lastCompletedEnd: d(-2) });
    await render(<DispatchRow job={job} today={D} onChange={noop} onView={noop} />);
    expect(screen.getByTestId('dispatch-row-done')).toBeTruthy();
    expect(screen.getByText('Dispatched')).toBeTruthy();
    expect(screen.getByText('06 Dec 2026')).toBeTruthy();
    expect(screen.queryByText(/›/)).toBeNull();
  });
});

describe('AttentionBanner (V3 AT RISK)', () => {
  it('shows tag, headline and explanation in amber', async () => {
    await render(<AttentionBanner tone="amber" tag="AT RISK" headline="Dispatch 11 Dec – Surface Finish is overdue" explanation="Speed up." />);
    expect(screen.getByTestId('attention-banner-amber')).toBeTruthy();
    expect(screen.getByText('AT RISK')).toBeTruthy();
    expect(screen.getByText('Dispatch 11 Dec – Surface Finish is overdue')).toBeTruthy();
    expect(screen.getByText('Speed up.')).toBeTruthy();
  });
});

describe('MediaThumb', () => {
  const media = (url: string) => ({ id: 'm1', url, kind: 'photo' as const, takenAt: `${D}T10:00:00` });

  it('demo "mock://" photo shows the grey box instead of loading it (crashed on iOS)', async () => {
    expect(isLoadableImageUrl('mock://proof/3.jpg')).toBe(false);
    await render(<MediaThumb media={media('mock://proof/3.jpg')} />);
    expect(screen.queryByLabelText('photo')).toBeNull();
    expect(screen.getByLabelText('photo (no preview)')).toBeTruthy();
  });

  it('real photo addresses are loaded', async () => {
    expect(isLoadableImageUrl('file:///photo.jpg')).toBe(true);
    expect(isLoadableImageUrl('https://example.com/a.jpg')).toBe(true);
    await render(<MediaThumb media={media('file:///photo.jpg')} />);
    expect(screen.getByLabelText('photo')).toBeTruthy();
  });
});

describe('StageStepper', () => {
  it('running stage: blue caption, no outline, All 13 stages link', async () => {
    await render(<StageStepper stages={makeStages(4, true)} onPress={noop} />);
    expect(screen.getByTestId('stepper-caption').props.children).toBe('Stage 5 of 13 · Bending');
    expect(screen.getByText('All 13 stages ›')).toBeTruthy();
    expect(screen.queryByLabelText(/viewing/)).toBeNull();
  });

  it('viewing another stage (V4): caption and outline on that bar', async () => {
    await render(<StageStepper stages={makeStages(4, true)} viewingPosition={6} />);
    expect(screen.getByTestId('stepper-caption').props.children).toBe('Viewing Fitting (6) · current stage: Bending (5)');
    expect(screen.getByLabelText('Fitting: not started, viewing')).toBeTruthy();
    expect(screen.queryByText('All 13 stages ›')).toBeNull();
  });

  it('just accepted (V3f): nothing started, RM outlined', async () => {
    await render(<StageStepper stages={makeStages(0)} />);
    expect(screen.getByTestId('stepper-caption').props.children).toBe('Not started · first stage: RM (1 of 13)');
    expect(screen.getByLabelText('RM (raw material): not started, viewing')).toBeTruthy();
  });

  it('all stages done: green caption', async () => {
    await render(<StageStepper stages={makeStages(13)} />);
    expect(screen.getByTestId('stepper-caption').props.children).toBe('All 13 stages completed');
    expect(screen.getAllByLabelText(/: completed$/)).toHaveLength(13);
  });
});
