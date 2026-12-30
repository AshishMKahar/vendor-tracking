/** Insights page, decision help, quick search and live messages with the demo data. */
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import PoDetail from '@/app/admin/orders/[id]';
import Insights from '@/app/admin/reports/index';
import { demo, DEMO_SCENARIOS } from '@/data';
import { LiveMessages } from '@/screens/admin/LiveMessages';
import { QuickSearch } from '@/screens/admin/QuickSearch';
import { cleanupApp, renderApp } from './renderApp';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), back: jest.fn(), canGoBack: () => false, setParams: jest.fn() },
  useLocalSearchParams: () => mockParams,
  usePathname: () => '/admin/reports',
  Redirect: () => null,
}));
beforeEach(() => { mockParams = {}; jest.clearAllMocks(); });
afterEach(cleanupApp);

it.each(DEMO_SCENARIOS.map((s) => s.id))('insights can be drawn, chart and table: %s', async (scenario) => {
  await renderApp(<Insights />, { scenario, as: 'admin' });
  await waitFor(() => expect(screen.getByTestId('insight-cards')).toBeTruthy());
  await fireEvent.press(screen.getAllByLabelText(/^Week from/)[12]);
  expect(screen.getByTestId('chart-readout')).toHaveTextContent(/^Week from .* dispatched/);
  await fireEvent.press(screen.getByText('Show as table'));
  expect(screen.getByText('Week from')).toBeTruthy();
});

it('date request: forecast, sales order and vendor help to decide', async () => {
  mockParams = { id: 'po-262703606' };
  await renderApp(<PoDetail />, { scenario: 'crisis', as: 'admin' });
  await waitFor(() => expect(screen.getByTestId('hint-forecast')).toBeTruthy());
  for (const key of ['sales_order', 'vendor', 'history']) expect(screen.getByTestId(`hint-${key}`)).toBeTruthy();
});

it('quick search: type, Enter opens the first result', async () => {
  await renderApp(<QuickSearch />, { scenario: 'normal', as: 'admin' });
  await fireEvent.press(screen.getByLabelText('Search everything'));
  await fireEvent.changeText(screen.getByLabelText('Search text'), '03437');
  await waitFor(() => expect(screen.getByText('PO2627/03437')).toBeTruthy());
  await fireEvent(screen.getByLabelText('Search text'), 'submitEditing');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/admin/orders/[id]', params: { id: 'po-03437' } });
});

it('live message when a vendor does something, none for old events or a new scenario', async () => {
  await renderApp(<LiveMessages />, { scenario: 'normal', as: 'admin' });
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); }); // first load
  expect(screen.queryByTestId('live-message')).toBeNull();
  await act(async () => { await demo!.simulateVendorStep(); }); // accepts the new job
  await waitFor(() => expect(screen.getByText('Job accepted by the vendor')).toBeTruthy());
  await act(async () => { demo!.loadScenario('crisis'); });
  await waitFor(() => expect(screen.queryByTestId('live-message')).toBeNull());
});
