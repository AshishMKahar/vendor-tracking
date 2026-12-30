/** Component tests (Phase 7b): C2 History timeline. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { HistoryItem, UpcomingItem } from '@/data';
import { HistoryTimeline, TimelinePanel } from '../History';

const items: HistoryItem[] = [
  { id: 'a', kind: 'photo', actor: 'vendor', at: '2026-12-07T15:10:00.000Z', title: 'Progress photo · Bending',
    comment: 'First piece bent', stageName: 'Bending',
    media: [{ id: 'm1', kind: 'photo', url: 'data:image/png;base64,AAAA', takenAt: '2026-12-07T15:10:00.000Z' }] },
  { id: 'b', kind: 'reminder', actor: 'system', at: '2026-12-06T07:00:00.000Z', title: 'Reminder sent to the vendor' },
  { id: 'c', kind: 'date_approved', actor: 'team', dates: true, at: '2026-12-05T10:00:00.000Z', title: 'Dispatch date changed 18 → 21 Dec' },
];

describe('HistoryTimeline (C2)', () => {
  it('shows every entry with who did it, comment and NEW mark', async () => {
    await render(<HistoryTimeline items={items} newIds={new Set(['a'])} today="2026-12-08" />);
    expect(screen.getByText('Progress photo · Bending')).toBeTruthy();
    expect(screen.getByText('“First piece bent”')).toBeTruthy();
    expect(screen.getByText('· Vendor')).toBeTruthy();
    expect(screen.getByText('· Purchase team')).toBeTruthy();
    expect(screen.getAllByLabelText('New since the last review')).toHaveLength(1);
  });

  it('filter chips narrow the list', async () => {
    await render(<HistoryTimeline items={items} today="2026-12-08" />);
    await fireEvent.press(screen.getByText(/^Dates/));
    expect(screen.queryByText('Progress photo · Bending')).toBeNull();
    expect(screen.getByText('Dispatch date changed 18 → 21 Dec')).toBeTruthy();
    await fireEvent.press(screen.getByText(/^Team & system/));
    expect(screen.getByText('Reminder sent to the vendor')).toBeTruthy();
    expect(screen.queryByText('Progress photo · Bending')).toBeNull();
  });

  it('a photo opens the large preview', async () => {
    await render(<HistoryTimeline items={items} today="2026-12-08" />);
    await fireEvent.press(screen.getByLabelText('Open photo of Bending'));
    expect(screen.getByTestId('media-preview')).toBeTruthy();
  });
});

describe('TimelinePanel (C2 side panel)', () => {
  const many: HistoryItem[] = Array.from({ length: 10 }, (_, i) => ({
    id: `h${i}`, kind: 'reminder', actor: 'system', at: `2026-12-0${Math.min(i, 7) + 1}T08:00:00.000Z`, title: `Entry ${i}`,
  }));
  const upcoming: UpcomingItem[] = [
    { id: 'dispatch', kind: 'dispatch', date: '2026-12-18', title: 'Dispatch date', state: 'due' },
    { id: 'rule', kind: 'rule', date: '2026-12-13', title: 'Surface Finish reached (5-day rule)', state: 'open' },
  ];

  it('upcoming block, now line, latest 8 entries, show all opens the full history', async () => {
    await render(<TimelinePanel title="History of PO" history={many} upcoming={upcoming} today="2026-12-08" />);
    expect(screen.getByTestId('upcoming-dispatch')).toHaveTextContent(/18 Dec.*Dispatch date.*in 10 days/);
    expect(screen.getByTestId('upcoming-rule')).toHaveTextContent(/Open/);
    expect(screen.getByTestId('now-line')).toHaveTextContent('NOW · 08 Dec');
    expect(screen.getByText('Entry 7')).toBeTruthy();
    expect(screen.queryByText('Entry 8')).toBeNull();
    await fireEvent.press(screen.getByText('Show all 10 entries & filters →'));
    expect(screen.getByText('Entry 9')).toBeTruthy();
    expect(screen.getByText(/^Team & system/)).toBeTruthy();
  });
});
