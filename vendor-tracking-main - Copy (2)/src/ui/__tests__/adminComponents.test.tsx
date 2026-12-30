/** Component tests (Phase 6): Needs your action (C1, C8), action buttons, dialogs, PO cells, C2 cards. */
import { Linking } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { adminActionFor, adminActionItems, Job, JobDetail } from '@/data';
import { D, d, makeJob, pendingRequest } from '@/data/__tests__/helpers/makeJob';
import { AdminActionButtons, CallVendorDialog, RejectDialog, telUrl } from '../AdminDialogs';
import { CompanyFieldsCard, DateRequestDetails, dateShiftText } from '../PoDetail';
import { DispatchCell, NeedsActionBox, NeedsActionSide, StageCell, StatusBadges, TableRow } from '../portal';
import { tones } from '../theme';

const late = makeJob({ id: 'late', completed: 7, running: true, dispatchDate: d(-1) });
const atRisk = makeJob({ id: 'risk', completed: 2, running: true, dispatchDate: d(3) });
const withRequestBase = makeJob({ id: 'req', completed: 4, running: true, dispatchDate: d(10) });
const withRequest = { ...withRequestBase, pendingDateRequest: pendingRequest(withRequestBase, d(13)) };
const onTrack = makeJob({ id: 'ok', completed: 4, running: true, dispatchDate: d(10) });

function detail(job: Job = withRequest): JobDetail {
  return {
    ...job,
    vendor: { id: 'v-vestal', name: 'Vestal', contactPerson: 'Contact person', phone: '+91 00000 00001' },
    updates: [],
    dateRequests: job.pendingDateRequest ? [job.pendingDateRequest] : [],
  };
}

describe('NeedsActionBox (C1)', () => {
  it('one row per item in the order late → date request → at risk, with count and buttons', async () => {
    const items = adminActionItems([onTrack, atRisk, withRequest, late], D);
    const onOpenPo = jest.fn();
    await render(<NeedsActionBox items={items} onOpenPo={onOpenPo}
      renderActions={(item) => <AdminActionButtons item={item} onCall={() => {}} onEscalate={() => {}} onReview={() => {}} />} />);
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('– only the purchase team can do this')).toBeTruthy();
    const rows = ['action-late', 'action-date_request', 'action-at_risk'].map((id) => screen.getByTestId(id));
    expect(rows).toHaveLength(3);
    expect(screen.getByText(/Dispatch date 07 Dec passed – Turning \(8\/13\) still running/)).toBeTruthy();
    expect(screen.getByText('Asks to move dispatch 18 Dec → 21 Dec · supplier / material delay')).toBeTruthy();
    await fireEvent.press(screen.getByText(late.poNumber));
    expect(onOpenPo).toHaveBeenCalledWith('late');
    expect(screen.getAllByText('Call vendor')).toHaveLength(2); // late + at risk
    expect(screen.getAllByText('Escalate')).toHaveLength(1); // late only
    expect(screen.getAllByText('Review & decide')).toHaveLength(1);
  });

  it('hide for a while: per-row "Hide 1 h" / "Until tomorrow"; hidden items listed below with "Show again"', async () => {
    const [first, ...rest] = adminActionItems([atRisk, withRequest, late], D);
    const onHide = jest.fn();
    const onUnhide = jest.fn();
    await render(<NeedsActionBox items={rest} hiddenItems={[first]} onOpenPo={() => {}} renderActions={() => null}
      onHide={onHide} onUnhide={onUnhide} hiddenUntil={() => '2026-12-08T11:00:00.000Z'} />);
    expect(screen.getByText('2')).toBeTruthy(); // the count leaves the hidden item out
    await fireEvent.press(screen.getByLabelText(`Hide 1 h: ${rest[0].job.poNumber}`));
    expect(onHide).toHaveBeenCalledWith(rest[0], '1h');
    await fireEvent.press(screen.getByLabelText(`Until tomorrow: ${rest[1].job.poNumber}`));
    expect(onHide).toHaveBeenCalledWith(rest[1], 'tomorrow');
    expect(screen.getByTestId('hidden-actions')).toHaveTextContent(/1 hidden for now \(only for you\)/);
    expect(screen.queryByTestId(`hidden-${first.job.poNumber}`)).toBeNull();
    await fireEvent.press(screen.getByText('Show'));
    await fireEvent.press(screen.getByText('Show again'));
    expect(onUnhide).toHaveBeenCalledWith(first);
  });
});

describe('NeedsActionBox + "New from vendors" (C1, 29 Dec – one card)', () => {
  const updates = Array.from({ length: 7 }, (_, i) => {
    const job = makeJob({ id: `u${i}`, completed: 4, running: true, dispatchDate: d(10) });
    return { job: { ...job, poNumber: `PO-${i}` }, update: { at: `${D}T0${i}:00:00`, text: `Update ${i}` } };
  });
  it('actions first, then 5 update lines + "+ 2 more"; open PO, show more, mark all as seen', async () => {
    const onOpenPo = jest.fn(); const onShowMore = jest.fn(); const onMarkAllSeen = jest.fn();
    await render(<NeedsActionBox items={adminActionItems([late], D)} onOpenPo={onOpenPo} renderActions={() => null}
      updates={{ items: updates, onShowMore, onMarkAllSeen, today: D }} />);
    expect(screen.getAllByTestId('needs-action-box')).toHaveLength(1); // one card, not two boxes
    expect(screen.getByText('· 7 new from vendors')).toBeTruthy();
    expect(screen.getByTestId('update-PO-4')).toBeTruthy();
    expect(screen.queryByTestId('update-PO-5')).toBeNull();
    await fireEvent.press(screen.getByText('PO-0'));
    expect(onOpenPo).toHaveBeenCalledWith('u0');
    await fireEvent.press(screen.getByText('+ 2 more · show all not reviewed'));
    expect(onShowMore).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Mark all as seen' }));
    expect(onMarkAllSeen).toHaveBeenCalled();
  });
  it('only updates → blue card "New from vendors – nothing needs your action right now"', async () => {
    await render(<NeedsActionBox items={[]} onOpenPo={() => {}} renderActions={() => null} updates={{ items: updates.slice(0, 2) }} />);
    expect(screen.getByText('New from vendors')).toBeTruthy();
    expect(screen.getByText('– nothing needs your action right now')).toBeTruthy();
    expect(screen.queryByText('Needs your action')).toBeNull();
  });
});

describe('AdminActionButtons', () => {
  it('late: Call vendor + Escalate call their handlers', async () => {
    const onCall = jest.fn();
    const onEscalate = jest.fn();
    await render(<AdminActionButtons item={adminActionFor(late, D)!} onCall={onCall} onEscalate={onEscalate} onReview={() => {}} />);
    await fireEvent.press(screen.getByText('Call vendor'));
    await fireEvent.press(screen.getByText('Escalate'));
    expect(onCall).toHaveBeenCalled();
    expect(onEscalate).toHaveBeenCalled();
  });
  it('date request: only "Review & decide"', async () => {
    const onReview = jest.fn();
    await render(<AdminActionButtons item={adminActionFor(withRequest, D)!} onCall={() => {}} onEscalate={() => {}} onReview={onReview} />);
    expect(screen.queryByText('Call vendor')).toBeNull();
    await fireEvent.press(screen.getByText('Review & decide'));
    expect(onReview).toHaveBeenCalled();
  });
});

describe('AdminActionButtons after an escalation (29 Dec)', () => {
  it('late + escalated → "↑ Escalated …" and "Escalate again"', async () => {
    const [item] = adminActionItems([late], D);
    await render(<AdminActionButtons item={item} onCall={() => {}} onEscalate={() => {}} onReview={() => {}} escalatedAt={`${D}T10:12:00`} />);
    expect(screen.getByTestId('escalated-note')).toBeTruthy();
    expect(screen.getByText('Escalate again')).toBeTruthy();
  });
});

describe('NeedsActionSide (C8)', () => {
  it('shows the count and "PO – text"; empty state', async () => {
    await render(<NeedsActionSide items={adminActionItems([atRisk], D)} renderActions={() => null} />);
    expect(screen.getByText('NEEDS YOUR ACTION · 1')).toBeTruthy();
    expect(screen.getByText(`${atRisk.poNumber} – Dispatch in 3 days, Surface Finish not reached yet`)).toBeTruthy();
  });
  it('nothing to do', async () => {
    await render(<NeedsActionSide items={[]} renderActions={() => null} />);
    expect(screen.getByText('Nothing to do in this sales order.')).toBeTruthy();
  });
});

describe('RejectDialog (C2)', () => {
  it('comment is required; sends the trimmed comment', async () => {
    const onSubmit = jest.fn();
    await render(<RejectDialog request={withRequest.pendingDateRequest} busy={false} onSubmit={onSubmit} onClose={() => {}} />);
    expect(screen.getByText(/If you reject, 18 Dec stays and the vendor sees your comment/)).toBeTruthy();
    const button = screen.getByLabelText('Reject request');
    expect(button).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Comment for the vendor (required)'), '  Please call us.  ');
    expect(button).toBeEnabled();
    await fireEvent.press(button);
    expect(onSubmit).toHaveBeenCalledWith('Please call us.');
  });
  it('hidden without a request', async () => {
    await render(<RejectDialog request={null} busy={false} onSubmit={() => {}} onClose={() => {}} />);
    expect(screen.queryByText('Reject date request')).toBeNull();
  });
});

describe('CallVendorDialog', () => {
  it('shows the phone number; "Call now" opens a tel: link', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const onClose = jest.fn();
    await render(<CallVendorDialog contact={{ name: 'Vestal', contactPerson: 'Contact person', phone: '+91 00000 00001' }} onClose={onClose} />);
    expect(screen.getByText('Call Vestal')).toBeTruthy();
    expect(screen.getByTestId('vendor-phone')).toHaveTextContent('+91 00000 00001');
    await fireEvent.press(screen.getByText('Call now'));
    expect(open).toHaveBeenCalledWith('tel:+910000000001');
    expect(onClose).toHaveBeenCalled();
    open.mockRestore();
  });
  it('without a phone number: a note, no call button', async () => {
    await render(<CallVendorDialog contact={{ name: 'Vestal' }} onClose={() => {}} />);
    expect(screen.getByText('No phone number is saved for this vendor.')).toBeTruthy();
    expect(screen.queryByText('Call now')).toBeNull();
  });
  it('telUrl drops spaces and dashes', () => {
    expect(telUrl('+91 00000-00001')).toBe('tel:+910000000001');
  });
});

describe('TableRow needsAction marker + StageCell caption (C1, C1b)', () => {
  const cols = [{ key: 'po', label: 'PO', flex: 1 }, { key: 'stage', label: 'Stage', flex: 1 }];
  it('marked row: red line on the left and light red background; unmarked row: none', async () => {
    await render(<>
      <TableRow columns={cols} cells={['A', 'x']} needsAction testID="marked" />
      <TableRow columns={cols} cells={['B', 'y']} testID="plain" />
    </>);
    expect(screen.getByTestId('marked')).toHaveStyle({ borderLeftWidth: 4, borderLeftColor: tones.red.strong, backgroundColor: tones.red.bgLight });
    expect(screen.getByTestId('plain')).not.toHaveStyle({ borderLeftWidth: 4 });
  });
  it('C1b child row: mini stage bars + its own caption', async () => {
    await render(<StageCell job={late} caption="Turning · 8/13" />);
    expect(screen.getByTestId('stage-bar-8')).toBeTruthy();
    expect(screen.getByText('Turning · 8/13')).toBeTruthy();
  });
});

describe('PO cells (C1, C8)', () => {
  it('late PO: red "1 day late" and a Late badge', async () => {
    await render(<><DispatchCell job={late} today={D} /><StatusBadges job={late} today={D} /></>);
    expect(screen.getByText('07 Dec')).toBeTruthy();
    expect(screen.getByText('1 day late')).toHaveStyle({ color: tones.red.text });
    expect(screen.getByText('Late')).toBeTruthy();
  });
  it('pending request adds the purple "Date request" badge', async () => {
    await render(<StatusBadges job={withRequest} today={D} />);
    expect(screen.getByText('On track')).toBeTruthy();
    expect(screen.getByText('Date request')).toBeTruthy();
  });
  it('dispatched PO: actual date + delay', async () => {
    await render(<DispatchCell job={makeJob({ completed: 13, lastCompletedEnd: d(-2), dispatchDate: d(-4) })} today={D} />);
    expect(screen.getByText('06 Dec')).toBeTruthy();
    expect(screen.getByText('2 days late')).toBeTruthy();
  });
});

describe('C2 cards', () => {
  it('company fields: supplier contact, moved dispatch date, SO link', async () => {
    const onOpenSo = jest.fn();
    await render(<CompanyFieldsCard job={{ ...detail(onTrack), dispatchDate: d(12) }} onOpenSo={onOpenSo} />);
    expect(screen.getByText('Contact person · +91 00000 00001')).toBeTruthy();
    expect(screen.getByText('20 Dec 2026')).toBeTruthy();
    expect(screen.getByText('originally 18 Dec')).toBeTruthy();
    await fireEvent.press(screen.getByText('SO2526/01543 ↗'));
    expect(onOpenSo).toHaveBeenCalled();
  });
  it('company strip: other POs of the SO as links', async () => {
    const onOpenPo = jest.fn();
    const other = makeJob({ id: 'other', completed: 4, running: true, dispatchDate: d(10) });
    await render(<CompanyFieldsCard job={detail(onTrack)} onOpenSo={() => {}} otherJobs={[other]} onOpenPo={onOpenPo} today={D} />);
    expect(screen.getByTestId('other-pos')).toHaveTextContent(/Other POs in SO2526\/01543/);
    await fireEvent.press(screen.getByText(other.poNumber));
    expect(onOpenPo).toHaveBeenCalledWith('other');
    await render(<CompanyFieldsCard job={detail(onTrack)} onOpenSo={() => {}} today={D} />);
    expect(screen.getByText('none – this is the only PO of the sales order')).toBeTruthy();
  });
  it('date request details (action panel): now → requested, shift, reason, what happens', async () => {
    await render(<DateRequestDetails request={withRequest.pendingDateRequest!} />);
    expect(screen.getByText('Now')).toBeTruthy();
    expect(screen.getByText('Requested')).toBeTruthy();
    expect(screen.getByText('21 Dec')).toBeTruthy();
    expect(screen.getByText('+3 days')).toBeTruthy();
    expect(screen.getByText(/Until you decide, 18 Dec stays valid\./)).toBeTruthy();
    expect(dateShiftText(d(10), d(9))).toBe('−1 day');
  });
});
