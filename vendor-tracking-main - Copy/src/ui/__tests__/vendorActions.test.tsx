/** Component tests (Phase 5): AlertCard (V12), ProofTiles (V5, V11), camera messages. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, ProofFile, timestampAt } from '@/data';
import { D, d } from '@/data/__tests__/helpers/makeJob';
import { captureMessage } from '@/hooks/useProofCapture';
import { AlertCard } from '../AlertCard';
import { ProofTiles } from '../Proof';

const photo: ProofFile = { uri: 'file:///p.jpg', kind: 'photo', mimeType: 'image/jpeg', takenAt: timestampAt(D, '11:42') };

describe('AlertCard (V12)', () => {
  const alert: Alert = {
    id: 'a1', type: 'late', jobId: 'po-03498', poNumber: 'PO2627/03498', soNumber: 'SO2526/01555',
    title: 'PO2627/03498 · 1 day late', body: 'SO2526/01555 · Dispatch date 07 Dec has passed.',
    createdAt: timestampAt(D, '08:00'), needsAction: true,
  };
  it('shows tag, time, title and body; tap opens the job', async () => {
    const onPress = jest.fn();
    await render(<AlertCard alert={alert} today={D} onPress={onPress} />);
    expect(screen.getByText('Late')).toBeTruthy(); // shown uppercase by the Tag style
    expect(screen.getByText('Today 08:00')).toBeTruthy();
    expect(screen.getByText('PO2627/03498 · 1 day late')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('alert-late'));
    expect(onPress).toHaveBeenCalled();
  });
  it('"Needs your action" alert: Hide 1 h / Until tomorrow (29 Dec)', async () => {
    const onHide = jest.fn();
    const onPress = jest.fn();
    await render(<AlertCard alert={alert} today={D} onPress={onPress} onHide={onHide} />);
    await fireEvent.press(screen.getByText('Hide 1 h'));
    expect(onHide).toHaveBeenCalledWith('1h');
    await fireEvent.press(screen.getByText('Until tomorrow'));
    expect(onHide).toHaveBeenLastCalledWith('tomorrow');
    expect(onPress).not.toHaveBeenCalled(); // hiding does not open the job
  });
  it('without onHide: no hide buttons', async () => {
    await render(<AlertCard alert={alert} today={D} onPress={() => {}} />);
    expect(screen.queryByText('Hide 1 h')).toBeNull();
  });
  it('date request answer is purple "Date request"', async () => {
    await render(<AlertCard alert={{ ...alert, type: 'date_request_answered', needsAction: false, createdAt: timestampAt(d(-2), '14:30') }} today={D} onPress={() => {}} />);
    expect(screen.getByText('Date request')).toBeTruthy();
    expect(screen.getByText('06 Dec 14:30')).toBeTruthy();
  });
});

describe('ProofTiles (V5)', () => {
  it('without proof: both camera tiles, gallery note', async () => {
    const onTakePhoto = jest.fn();
    const onRecordVideo = jest.fn();
    await render(<ProofTiles proof={null} onTakePhoto={onTakePhoto} onRecordVideo={onRecordVideo} />);
    await fireEvent.press(screen.getByLabelText('Take photo'));
    await fireEvent.press(screen.getByLabelText('Record video'));
    expect(onTakePhoto).toHaveBeenCalled();
    expect(onRecordVideo).toHaveBeenCalled();
    expect(screen.getByText(/Choosing from the gallery is not possible/)).toBeTruthy();
  });
  it('with proof: green confirmation and the photo', async () => {
    await render(<ProofTiles proof={photo} onTakePhoto={() => {}} onRecordVideo={() => {}} />);
    expect(screen.getByText(/1 photo taken · 08 Dec, 11:42 · no location/)).toBeTruthy();
    expect(screen.getByLabelText('photo')).toBeTruthy();
  });
});

describe('ProofTiles in V11 (replaces the big camera area)', () => {
  it('own title; after a capture: what was taken + "a new one replaces it"', async () => {
    await render(<ProofTiles title="Photo or video of the work – required" proof={{ ...photo, location: { lat: 1, lng: 2 } }}
      onTakePhoto={() => {}} onRecordVideo={() => {}} />);
    expect(screen.getByText('Photo or video of the work – required')).toBeTruthy();
    expect(screen.getByText('1 photo taken · 08 Dec, 11:42 · location stamped. Taking a new one replaces it.')).toBeTruthy();
    expect(screen.queryByText(/Camera – live capture only/)).toBeNull();
  });
});

describe('captureMessage', () => {
  it('turns camera results into plain messages', () => {
    expect(captureMessage({ status: 'cancelled' })).toBeNull();
    expect(captureMessage({ status: 'denied' })).toMatch(/allow it in your phone settings/);
    expect(captureMessage({ status: 'too_long', seconds: 14 })).toBe('The video is 14 s long – max 10 s. Please record a shorter one.');
  });
});
