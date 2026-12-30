/** V10 + C3 calendar with the demo data. */
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import VendorCalendar from '@/app/(vendor)/(tabs)/calendar';
import AdminCalendar from '@/app/admin/calendar';
import { addDays, addMonths, monthOf, monthTitle, todayISO } from '@/data';
import { cleanupApp, renderApp } from './renderApp';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), back: jest.fn(), canGoBack: () => false, setParams: jest.fn() },
  useLocalSearchParams: () => ({}),
  usePathname: () => '/admin/calendar',
  Redirect: () => null,
}));
beforeEach(() => jest.clearAllMocks());
afterEach(cleanupApp);

it('vendor: today with entries, week view, next month', async () => {
  await renderApp(<VendorCalendar />, { scenario: 'normal', as: 'vendor' });
  await waitFor(() => expect(screen.getByText('Bending running')).toBeTruthy());
  await fireEvent.press(screen.getByText('Bending running'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/job/[id]', params: { id: 'po-03437' } });
  await fireEvent.press(screen.getByText('Week'));
  expect(screen.getByText('Bending running')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Next month'));
  expect(screen.getByTestId('calendar-month').props.children).toBe(monthTitle(addMonths(monthOf(todayISO()), 1)));
});

it('portal: entry opens the PO, a day shows its list', async () => {
  await renderApp(<AdminCalendar />, { scenario: 'normal', as: 'admin' });
  const today = todayISO();
  await waitFor(() => expect(screen.getByTestId('calendar-entry-PO2627/03401')).toBeTruthy()); // dispatch today
  await fireEvent.press(screen.getByLabelText('PO2627/03401, Precision Tools, On track'));
  expect(router.push).toHaveBeenCalledTimes(1);
  const yesterday = addDays(today, -1);
  if (monthOf(yesterday) !== monthOf(today)) return; // first day of a month: yesterday may be outside the grid
  await fireEvent.press(screen.getByTestId(`day-${yesterday}`));
  expect(screen.getByTestId('calendar-entry-PO2627/03498')).toBeTruthy();
});
