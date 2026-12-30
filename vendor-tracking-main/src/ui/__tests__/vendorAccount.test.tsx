/** Component tests (29 Dec): vendor logins in C5 – badge, login card, one-time credentials dialog, add-vendor fields. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Vendor } from '@/data';
import { CredentialsDialog, LoginAccountCard, LoginBadge, VendorFormFields } from '../VendorAccount';

const login = { username: 'samplefabwor', createdAt: '2026-12-01T09:00:00.000Z', passwordSetAt: '2026-12-01T09:00:00.000Z' };
const withLogin: Vendor = { id: 'v1', name: 'Sample Fab Works', login };
const without: Vendor = { id: 'v2', name: 'New Vendor' };

describe('vendor logins (C5)', () => {
  it('badge: green "Login active · username" / orange "No login yet"', async () => {
    await render(<><LoginBadge vendor={withLogin} /><LoginBadge vendor={without} /></>);
    expect(screen.getByText('Login active · samplefabwor')).toBeTruthy();
    expect(screen.getByText('No login yet')).toBeTruthy();
  });

  it('login card: without login → "Create login"; with login → username + "Set new password"', async () => {
    const onCreate = jest.fn();
    const onReset = jest.fn();
    const { rerender } = await render(<LoginAccountCard vendor={without} onCreate={onCreate} onReset={onReset} onRemove={jest.fn()} />);
    expect(screen.getByText(/can’t use the vendor app yet/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Create login'));
    expect(onCreate).toHaveBeenCalledTimes(1);

    await rerender(<LoginAccountCard vendor={withLogin} onCreate={onCreate} onReset={onReset} onRemove={jest.fn()} />);
    expect(screen.getByText('samplefabwor')).toBeTruthy();
    expect(screen.queryByText('Create login')).toBeNull();
    await fireEvent.press(screen.getByText('Set new password'));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('credentials dialog: username + password, "shown only once", Copy and Done', async () => {
    const onCopy = jest.fn();
    const onClose = jest.fn();
    await render(<CredentialsDialog visible vendorName="Sample Fab Works" isNew copied={false}
      credentials={{ username: 'samplefabwor', password: 'Ab3dEf7hJk' }} onCopy={onCopy} onClose={onClose} />);
    expect(screen.getByText('Login created – Sample Fab Works')).toBeTruthy();
    expect(screen.getByTestId('cred-username')).toHaveTextContent('samplefabwor');
    expect(screen.getByTestId('cred-password')).toHaveTextContent('Ab3dEf7hJk');
    expect(screen.getByTestId('shown-once')).toHaveTextContent(/shown only once/);
    await fireEvent.press(screen.getByText('Copy'));
    expect(onCopy).toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Done'));
    expect(onClose).toHaveBeenCalled();
  });

  it('add-vendor fields: name marked required, typing reports the field', async () => {
    const onChange = jest.fn();
    await render(<VendorFormFields values={{ name: '' }} onChange={onChange} nameError="Required" />);
    expect(screen.getByText('Required')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Phone'), '+91 1');
    expect(onChange).toHaveBeenCalledWith('phone', '+91 1');
  });
});
