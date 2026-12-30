/**
 * Vendor logins in the admin portal (C5, decided 29 Dec) – plain props, no data access.
 *  - LoginBadge: green "Login active · username" / orange "No login yet" (orange = needs the admin's attention)
 *  - LoginAccountCard: status + "Create login" / "Set new password"
 *  - CredentialsDialog: username + password, shown only once, with "Copy"
 *  - VendorFormFields: the "+ Add vendor" form fields
 */
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { CreateVendorInput, formatDateTime, Vendor, VendorCredentials } from '@/data';
import { Badge, Button, ErrorText, InfoBox, KeyValue, TextField } from './components';
import { Dialog, PortalCard } from './portal';
import { colors, font, radius, space, text, tones } from './theme';

/** Green "Login active · vestal" or orange "No login yet". `short` leaves the username out (narrow cells). */
export function LoginBadge({ vendor, short }: { vendor: Pick<Vendor, 'login'>; short?: boolean }) {
  return vendor.login
    ? <Badge label={short ? 'Login active' : `Login active · ${vendor.login.username}`} tone="green" />
    : <Badge label="No login yet" tone="amber" />;
}

/** C5 vendor page / side panel: the vendor's app login. */
export function LoginAccountCard({ vendor, busy, error, onCreate, onReset, onRemove }: {
  vendor: Vendor; busy?: boolean; error?: string | null; onCreate: () => void; onReset: () => void; onRemove?: () => void;
}) {
  const login = vendor.login;
  const [confirming, setConfirming] = useState(false);
  useEffect(() => setConfirming(false), [vendor.id, login?.username]);
  return (
    <PortalCard style={login ? undefined : { borderColor: tones.amber.strong, borderWidth: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' }}>
        <Text style={text.section}>LOGIN ACCOUNT</Text>
        <LoginBadge vendor={vendor} short />
      </View>
      {login ? (
        <>
          <KeyValue label="Username" value={login.username} />
          <KeyValue label="Created" value={formatDateTime(login.createdAt)} />
          {login.passwordSetAt !== login.createdAt
            ? <KeyValue label="Password last set" value={formatDateTime(login.passwordSetAt)} /> : null}
          <Text style={text.meta}>Forgot the password? Set a new one – it is shown once, the old one stops working.</Text>
          <Button label="Set new password" variant="secondary" size="sm" loading={busy} onPress={onReset} style={{ alignSelf: 'flex-start' }} />
          {onRemove ? (
            <>
              {confirming ? <Text style={text.meta}>The vendor is logged out and can’t log in. Orders are kept.</Text> : null}
              <Button label={confirming ? 'Yes, delete this login' : 'Delete login'} variant="secondary" size="sm" loading={busy}
                onPress={confirming ? onRemove : () => setConfirming(true)} style={{ alignSelf: 'flex-start' }} />
              {confirming ? <Button label="Keep login" variant="secondary" size="sm" onPress={() => setConfirming(false)} style={{ alignSelf: 'flex-start' }} /> : null}
            </>
          ) : null}
        </>
      ) : (
        <>
          <Text style={text.bodySmall}>
            {vendor.name} can’t use the vendor app yet. Create a login: the app generates a username and a password, shown once.
          </Text>
          <Button label="Create login" size="sm" loading={busy} onPress={onCreate} style={{ alignSelf: 'flex-start' }} />
        </>
      )}
      <ErrorText message={error} />
    </PortalCard>
  );
}

/** Shows the generated login once. Closing it = the password is gone (only "Set new password" makes a new one). */
export function CredentialsDialog({ visible, vendorName, credentials, isNew, copied, onCopy, onClose }: {
  visible: boolean; vendorName: string; credentials: VendorCredentials | null; isNew: boolean; copied: boolean;
  onCopy: () => void; onClose: () => void;
}) {
  return (
    <Dialog visible={visible && !!credentials} title={isNew ? `Login created – ${vendorName}` : `New password – ${vendorName}`}
      onClose={onClose} maxWidth={480}>
      <InfoBox tone="amber" testID="shown-once">
        This password is shown only once. Copy it now and give it to the vendor (e.g. by phone or message).
      </InfoBox>
      {credentials ? (
        <View style={{ gap: space.sm, backgroundColor: colors.bgLight, borderRadius: radius.md, padding: space.md }}>
          <Secret label="Username" value={credentials.username} testID="cred-username" />
          <Secret label="Password" value={credentials.password} testID="cred-password" />
        </View>
      ) : null}
      <Text style={text.meta}>The vendor logs in to the vendor app with this username and password.</Text>
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end', alignItems: 'center' }}>
        {copied ? <Text style={[text.meta, { color: colors.green }]}>Copied ✓</Text> : null}
        <Button label="Copy" variant="secondary" size="sm" onPress={onCopy} />
        <Button label="Done" size="sm" onPress={onClose} />
      </View>
    </Dialog>
  );
}

function Secret({ label, value, testID }: { label: string; value: string; testID: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Text style={[text.meta, { width: 80 }]}>{label}</Text>
      <Text selectable testID={testID} style={{ fontFamily: font.semibold, fontSize: 18, color: colors.ink, letterSpacing: 0.5 }}>
        {value}
      </Text>
    </View>
  );
}

/** "+ Add vendor" fields. Only the name is required. */
export function VendorFormFields({ values, onChange, nameError }: {
  values: CreateVendorInput; onChange: (field: keyof CreateVendorInput, value: string) => void; nameError?: string | null;
}) {
  return (
    <View style={{ gap: space.md }}>
      <TextField label="Vendor name (required)" value={values.name} onChangeText={(v) => onChange('name', v)} error={nameError}
        placeholder="As in the Excel “Supplier” column" />
      <TextField label="Contact person" value={values.contactPerson ?? ''} onChangeText={(v) => onChange('contactPerson', v)} />
      <TextField label="Phone" value={values.phone ?? ''} onChangeText={(v) => onChange('phone', v)} keyboardType="phone-pad"
        placeholder="+91 …" />
      <TextField label="Email" value={values.email ?? ''} onChangeText={(v) => onChange('email', v)} keyboardType="email-address"
        autoCapitalize="none" />
      <TextField label="Address" value={values.address ?? ''} onChangeText={(v) => onChange('address', v)} multiline />
    </View>
  );
}
