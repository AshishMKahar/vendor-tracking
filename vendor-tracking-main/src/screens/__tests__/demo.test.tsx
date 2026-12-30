/** Demo mode in the UI: login start, demo bar, demo files in the import dialog, demo pictures. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { addDays, dataService, demo, todayISO } from '@/data';
import Login from '@/app/login';
import { AddPosDialog } from '@/screens/admin/AddPosDialog';
import { DemoBar } from '@/screens/demo/DemoFrame';
import { DemoPhoto, demoPhotoStage } from '@/ui/DemoPhoto';
import { cleanupApp, renderApp } from './renderApp';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), back: jest.fn(), canGoBack: () => false, setParams: jest.fn() },
  useLocalSearchParams: () => mockParams,
  usePathname: () => '/admin',
  Redirect: () => null,
}));

beforeEach(() => { mockParams = {}; jest.clearAllMocks(); });
afterEach(cleanupApp);

describe('login', () => {
  it('one click loads the scenario and opens the portal', async () => {
    await renderApp(<Login />);
    await fireEvent.press(screen.getByLabelText('Monday crisis'));
    await fireEvent.press(screen.getByLabelText('Open portal'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin'));
    expect(demo!.getStatus().scenario).toBe('crisis');
    expect((await dataService.getCurrentUser())?.role).toBe('admin');
  });
  it('/login?as=vendor logs in without a click', async () => {
    mockParams = { as: 'vendor' };
    await renderApp(<Login />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/jobs'));
  });
  it('the form starts empty and says what is missing', async () => {
    await renderApp(<Login />);
    await fireEvent.press(screen.getByLabelText('Log in'));
    expect(screen.getByText(/Please enter your username/)).toBeTruthy();
    expect(screen.getByLabelText('Password').props.value).toBe('');
  });
});

describe('demo bar', () => {
  it('next day, vendor step, restart', async () => {
    await renderApp(<DemoBar path="/admin" />, { scenario: 'calm', as: 'admin' });
    const today = todayISO();
    await fireEvent.press(screen.getByLabelText('Next day'));
    expect(todayISO()).toBe(addDays(today, 1));
    expect(screen.getByText(/Good morning/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Vendor does something'));
    await waitFor(() => expect(screen.getByText(/PO2627\//)).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Restart scenario'));
    expect(todayISO()).toBe(today);
    await fireEvent.press(screen.getByLabelText('Live: off'));
    expect(screen.getByLabelText('Live: on')).toBeTruthy();
  });
});

it('import dialog: a demo file opens the review and can be imported', async () => {
  await renderApp(<AddPosDialog visible initialTab="excel" onClose={() => {}} onCreated={() => {}} />, { scenario: 'import', as: 'admin' });
  await waitFor(() => expect(screen.getByLabelText('Use demo file 1 · New orders')).toBeTruthy());
  await fireEvent.press(screen.getByLabelText('Use demo file 1 · New orders'));
  await waitFor(() => expect(screen.getByLabelText('Import 5 POs')).toBeTruthy());
  await fireEvent.press(screen.getByLabelText('Import 5 POs'));
  await waitFor(() => expect(screen.getByText(/Import finished: 5 POs imported/)).toBeTruthy(), { timeout: 3000 });
});

it('demo pictures: one per stage, only for demo addresses', async () => {
  expect(demoPhotoStage('mock://proof/5/12.jpg')).toBe(5);
  expect(demoPhotoStage('mock://proof/14/12.jpg')).toBeUndefined();
  expect(demoPhotoStage('mock://proof/3.jpg')).toBeUndefined();
  expect(demoPhotoStage('https://example.com/5/12.jpg')).toBeUndefined();
  for (let stage = 1; stage <= 13; stage++) {
    const { unmount } = await render(<DemoPhoto stage={stage} />);
    expect(screen.getByLabelText(/^Demo photo · /)).toBeTruthy();
    await unmount();
  }
});
