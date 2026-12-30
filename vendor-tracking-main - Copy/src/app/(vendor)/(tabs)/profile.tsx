import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, Text } from 'react-native';
import { purchasePhone } from '@/config/company';
import { messageFor } from '@/data';
import { useChangePassword, useMyVendorProfile, useSession } from '@/hooks';
import { AppBar, Button, Card, ErrorText, InfoBox, KeyValue, Loading, Screen, SectionTitle, TextField } from '@/ui/components';
import { getPushToken } from '@/platform/push';
import { telUrl } from '@/ui/AdminDialogs';
import { colors, font, text } from '@/ui/theme';

/**
 * V14 Profile: company details (read-only, managed by the purchase team), account, log out.
 * Push notifications: phone app only; "Off" when not allowed or the build is not set up for them.
 */
export default function Profile() {
  const { user, signOut } = useSession();
  const { data: vendor, isLoading, error } = useMyVendorProfile();
  const [busy, setBusy] = useState(false);
  const [push, setPush] = useState(Platform.OS === 'web' ? 'Phone app only' : 'Checking …');
  useEffect(() => {
    if (Platform.OS !== 'web') void getPushToken().then((t) => setPush(t ? 'On' : 'Off'));
  }, []);

  const logOut = async () => {
    setBusy(true);
    try {
      await signOut();
      router.replace('/login');
    } finally {
      setBusy(false);
    }
  };

  const value = { fontFamily: font.medium, color: colors.ink };
  return (
    <>
      <AppBar title="Profile" back={false} />
      <Screen footer={<Button label="Log out" variant="secondary" onPress={logOut} loading={busy} />}>
        {isLoading ? <Loading /> : null}
        <ErrorText message={error ? messageFor(error) : null} />
        {vendor ? (
          <Card>
            <SectionTitle style={{ marginTop: 0 }}>Your company</SectionTitle>
            <Text style={[text.screenTitle, { fontSize: 24 }]}>{vendor.name}</Text>
            <KeyValue label="Contact person" value={vendor.contactPerson ?? '—'} valueStyle={value} />
            <KeyValue label="Phone" value={vendor.phone ?? '—'} valueStyle={value} />
            <KeyValue label="Email" value={vendor.email ?? '—'} valueStyle={value} />
            <KeyValue label="Address" value={vendor.address ?? '—'} valueStyle={value} />
          </Card>
        ) : null}
        <InfoBox tone="blue">These details are managed by the purchase team. Wrong details? Contact them.</InfoBox>
        {purchasePhone ? (
          <Card>
            <SectionTitle style={{ marginTop: 0 }}>Purchase team</SectionTitle>
            <KeyValue label="Phone" value={purchasePhone} valueStyle={value} />
            <Button label="Call the purchase team" variant="secondary" onPress={() => { void Linking.openURL(telUrl(purchasePhone!)); }} />
          </Card>
        ) : null}
        <Card>
          <SectionTitle style={{ marginTop: 0 }}>Account</SectionTitle>
          <KeyValue label="Login" value={user?.email ?? '—'} valueStyle={value} />
          <KeyValue label="Language" value="English" valueStyle={value} />
          <KeyValue label="Push notifications" value={push} valueStyle={value} />
        </Card>
        <ChangePasswordCard />
      </Screen>
    </>
  );
}

function ChangePasswordCard() {
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const mismatch = !!again && again !== next;
  const ready = !!current && next.length >= 8 && next === again;
  return (
    <Card>
      <SectionTitle style={{ marginTop: 0 }}>Change password</SectionTitle>
      <TextField label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" />
      <TextField label="New password (at least 8 characters)" value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" />
      <TextField label="New password again" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none"
        error={mismatch ? 'The two passwords differ' : null} />
      <ErrorText message={change.error ? messageFor(change.error) : null} />
      {change.isSuccess ? <InfoBox tone="green">Password changed.</InfoBox> : null}
      <Button label="Change password" variant="secondary" disabled={!ready} loading={change.isPending}
        onPress={() => change.mutate({ current, next }, { onSuccess: () => { setCurrent(''); setNext(''); setAgain(''); } })} />
    </Card>
  );
}
