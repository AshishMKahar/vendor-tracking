/** Portal pages with the demo data: they can be drawn, and the usability fixes of the 29 Dec spike work. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Text } from 'react-native';
import Overview from '@/app/admin/index';
import PoDetail from '@/app/admin/orders/[id]';
import SalesOrder from '@/app/admin/sales-orders/[so]';
import Vendors from '@/app/admin/vendors/index';
import Activity from '@/app/admin/activity';
import { dataService, DEMO_SCENARIOS } from '@/data';
import { useKeptState } from '@/utils/keptState';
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

function Kept() {
  return <Text>{useKeptState('overview.query', '')[0]}</Text>;
}

const SEARCH = 'Search PO, SO, part or vendor';

it.each(DEMO_SCENARIOS.map((s) => s.id))('overview, vendors and activity log can be drawn: %s', async (scenario) => {
  const overview = await renderApp(<Overview />, { scenario, as: 'admin' });
  await waitFor(() => expect(screen.getByText('Purchase orders')).toBeTruthy(), { timeout: 3000 });
  await overview.unmount();
  const vendors = await renderApp(<Vendors />, { as: 'admin' });
  await waitFor(() => expect(screen.getByTestId('vendor-row-v-vestal')).toBeTruthy(), { timeout: 3000 });
  await vendors.unmount();
  await renderApp(<Activity />, { as: 'admin' });
  await waitFor(() => expect(screen.getByText('What happened')).toBeTruthy(), { timeout: 3000 });
});

it('overview: a click anywhere in the row opens the PO; filter and search are kept', async () => {
  const first = await renderApp(<Overview />, { scenario: 'crisis', as: 'admin' });
  await waitFor(() => expect(screen.getByLabelText(SEARCH)).toBeTruthy(), { timeout: 3000 });
  await fireEvent.changeText(screen.getByLabelText(SEARCH), 'coil clamp');
  await fireEvent.press(screen.getByTestId('po-row-PO2627/03602'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/admin/orders/[id]', params: { id: 'po-262703602' } });
  expect(router.push).toHaveBeenCalledTimes(1);
  await first.unmount(); // the PO page is open …
  await render(<Kept />); // … and the overview asks for its search text again
  expect(screen.getByText('coil clamp')).toBeTruthy();
});

it('import day: the empty order book offers the import directly', async () => {
  await renderApp(<Overview />, { scenario: 'import', as: 'admin' });
  await waitFor(() => expect(screen.getByLabelText('Import from Excel')).toBeTruthy(), { timeout: 3000 });
  await fireEvent.press(screen.getByLabelText('Import from Excel'));
  await waitFor(() => expect(screen.getByTestId('demo-files')).toBeTruthy());
});

it('sales order page shows an escalation too', async () => {
  mockParams = { so: encodeURIComponent('SO2526/01601') };
  await renderApp(<SalesOrder />, { scenario: 'crisis', as: 'admin' });
  await waitFor(() => expect(screen.getByTestId('so-summary')).toBeTruthy(), { timeout: 3000 });
  expect(screen.queryByTestId('escalated-note')).toBeNull();
  await dataService.escalateJob('po-262703601', 'no answer');
  await waitFor(() => expect(screen.getByTestId('escalated-note')).toBeTruthy(), { timeout: 3000 });
});

it('PO page with an open date request', async () => {
  mockParams = { id: 'po-262703602' };
  await renderApp(<PoDetail />, { scenario: 'crisis', as: 'admin' });
  await waitFor(() => expect(screen.getByText('Vendor asks to move the dispatch date')).toBeTruthy(), { timeout: 3000 });
});
