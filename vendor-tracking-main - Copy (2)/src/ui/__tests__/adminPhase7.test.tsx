/** Component tests (Phase 7): C5 StatCard, C6 ActivityBadge + ChipSelect. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ACTIVITY_STYLE, ActivityBadge } from '../activity';
import { ChipSelect } from '../FilterChips';
import { LastUpdateCell, StatCard } from '../portal';
import { MediaPreviewDialog, ProofItem, StageProofCell } from '../PoDetail';
import { tones } from '../theme';

describe('StatCard (C5)', () => {
  it('label, value in the tone color, note', async () => {
    await render(<StatCard label="Average delay" value="1.4 days" tone="amber" note="late jobs counted, on-time jobs = 0" />);
    expect(screen.getByText('1.4 days')).toHaveStyle({ color: tones.amber.text });
    expect(screen.getByText('late jobs counted, on-time jobs = 0')).toBeTruthy();
  });
});

describe('ActivityBadge (C6)', () => {
  it('uploads are green "Upload", rejected requests purple', async () => {
    await render(<><ActivityBadge type="progress_update" /><ActivityBadge type="date_request_rejected" /></>);
    expect(screen.getByText('Upload')).toBeTruthy();
    expect(screen.getByText('Request rejected')).toBeTruthy();
    expect(ACTIVITY_STYLE.stage_completed).toEqual({ label: 'Upload', tone: 'green' });
    expect(ACTIVITY_STYLE.became_late.tone).toBe('red');
  });
});

describe('ChipSelect (C6 "SO: all ↓")', () => {
  it('opens the list, picks a value, and "all" clears it', async () => {
    const onChange = jest.fn();
    const { rerender } = await render(
      <ChipSelect label="SO" allLabel="all" value="" options={['SO2526/01543', 'SO2526/01555']} onChange={onChange} />,
    );
    await fireEvent.press(screen.getByLabelText('SO: all'));
    await fireEvent.press(screen.getByText('SO2526/01555'));
    expect(onChange).toHaveBeenLastCalledWith('SO2526/01555');

    await rerender(<ChipSelect label="SO" allLabel="all" value="SO2526/01555" options={['SO2526/01543', 'SO2526/01555']} onChange={onChange} />);
    expect(screen.getByText('SO: SO2526/01555 ↓')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('SO: SO2526/01555'));
    await fireEvent.press(screen.getByText('all'));
    expect(onChange).toHaveBeenLastCalledWith('');
  });
});

// ---------- feedback 23 Dec ----------
describe('LastUpdateCell (C1 "Last update")', () => {
  it('shows time + text, NEW only when not reviewed, "–" when nothing yet', async () => {
    const update = { at: '2026-12-07T16:10:00', text: 'Progress photo · Bending' };
    await render(<LastUpdateCell update={update} unreviewed today="2026-12-08" />);
    expect(screen.getByText('Progress photo · Bending')).toBeTruthy();
    expect(screen.getByTestId('new-marker')).toBeTruthy();
    await render(<LastUpdateCell update={update} unreviewed={false} today="2026-12-08" />);
    expect(screen.queryByTestId('new-marker')).toBeNull();
    await render(<LastUpdateCell update={null} unreviewed={false} />);
    expect(screen.getByText('–')).toBeTruthy();
  });
});

describe('StageProofCell + MediaPreviewDialog (C2 stage rows)', () => {
  const item = (n: number): ProofItem => ({
    stageName: 'Bending', comment: n === 1 ? 'First piece bent' : undefined,
    media: { id: `m${n}`, kind: 'photo', url: `data:image/png;base64,AAAA${n}`, takenAt: '2026-12-07T16:10:00' },
  });

  it('up to 3 thumbnails + "+n"; tap opens the item; "—" without proof', async () => {
    const onOpen = jest.fn();
    await render(<StageProofCell items={[1, 2, 3, 4, 5].map(item)} onOpen={onOpen} />);
    expect(screen.getAllByRole('button')).toHaveLength(4); // 3 thumbnails and "+2"
    await fireEvent.press(screen.getByText('+2'));
    expect(screen.getAllByRole('button')).toHaveLength(6);
    await fireEvent.press(screen.getAllByRole('button')[0]);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ media: expect.objectContaining({ id: 'm1' }) }));
    await render(<StageProofCell items={[]} onOpen={onOpen} />);
    expect(screen.getByText('—')).toBeTruthy();
  });

  it('preview shows the stage, caption and the vendor comment', async () => {
    await render(<MediaPreviewDialog item={item(1)} onClose={() => {}} />);
    expect(screen.getByText('Bending – photo')).toBeTruthy();
    expect(screen.getByText('“First piece bent”')).toBeTruthy();
    expect(screen.getByLabelText('Photo of Bending')).toBeTruthy();
  });
});
