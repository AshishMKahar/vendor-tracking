/**
 * C5 vendors and their logins (decided 29 Dec): "+ Add vendor" form, "Create login" / "Set new password" and the
 * one-time credentials dialog. Only the purchase team creates vendors and logins; vendors cannot register.
 */
import { useRef, useState } from 'react';
import { CreateVendorInput, messageFor, Vendor, VendorCredentials } from '@/data';
import { copyText } from '@/platform/clipboard';
import { useCreateVendor, useCreateVendorLogin, useRemoveVendorLogin, useResetVendorPassword } from './mutations';

const EMPTY: CreateVendorInput = { name: '', contactPerson: '', phone: '', email: '', address: '' };

/** "+ Add vendor" form: field values, submit, error. `onCreated` gets the new vendor (e.g. to open its page). */
export function useAddVendorForm(onCreated: (vendor: Vendor) => void) {
  const create = useCreateVendor();
  const [values, setValues] = useState<CreateVendorInput>(EMPTY);
  const [showErrors, setShowErrors] = useState(false);
  const nameMissing = !values.name.trim();

  function set<K extends keyof CreateVendorInput>(field: K, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
  }
  function submit() {
    setShowErrors(true);
    if (nameMissing || create.isPending) return;
    create.mutate(values, { onSuccess: (vendor) => { reset(); onCreated(vendor); } });
  }
  function reset() {
    setValues(EMPTY); setShowErrors(false); create.reset();
  }
  return {
    values, set, submit, reset, creating: create.isPending,
    nameError: showErrors && nameMissing ? 'Required' : null,
    error: create.error ? messageFor(create.error) : null,
  };
}

/**
 * "Create login" / "Set new password" for one vendor, and the credentials dialog that shows the password once.
 * After the dialog is closed the password is gone – the data layer never returns it again.
 */
export function useVendorLogin() {
  const createLogin = useCreateVendorLogin();
  const resetPassword = useResetVendorPassword();
  const removeLogin = useRemoveVendorLogin();
  const [shown, setShown] = useState<{ vendorName: string; credentials: VendorCredentials; isNew: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false); // one click = one login / one new password

  function run(vendor: Vendor, isNew: boolean) {
    if (sending.current) return;
    sending.current = true;
    setError(null);
    const m = isNew ? createLogin : resetPassword;
    m.mutate(vendor.id, {
      onSuccess: (credentials) => { setCopied(false); setShown({ vendorName: vendor.name, credentials, isNew }); },
      onError: (e) => setError(messageFor(e)),
      onSettled: () => { sending.current = false; },
    });
  }

  function remove(vendor: Vendor) {
    if (sending.current) return;
    sending.current = true;
    setError(null);
    removeLogin.mutate(vendor.id, {
      onError: (e) => setError(messageFor(e)),
      onSettled: () => { sending.current = false; },
    });
  }

  async function copy() {
    if (!shown) return;
    const { username, password } = shown.credentials;
    setCopied(await copyText(`Username: ${username}\nPassword: ${password}`));
  }

  return {
    create: (vendor: Vendor) => run(vendor, true),
    resetPassword: (vendor: Vendor) => run(vendor, false),
    remove,
    busy: createLogin.isPending || resetPassword.isPending || removeLogin.isPending,
    error,
    /** Props for <CredentialsDialog>. */
    dialog: {
      visible: !!shown, vendorName: shown?.vendorName ?? '', credentials: shown?.credentials ?? null, isNew: shown?.isNew ?? true,
      copied, onCopy: () => { void copy(); }, onClose: () => { setShown(null); setCopied(false); },
    },
  };
}
