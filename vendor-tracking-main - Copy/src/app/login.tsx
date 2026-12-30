import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { messageFor } from '@/data';
import { homeOf, useSession } from '@/hooks';
import { BrandMark } from '@/ui/BrandMark';
import { Button, ErrorText, LinkText, Screen, TextField } from '@/ui/components';
import { colors, font, space, text } from '@/ui/theme';

/**
 * V1 Login (shared by vendors and the purchase team).
 * The design says "Phone number or email". Vendors log in with the username the purchase team created for them (C5,
 * decided 29 Dec); the purchase team with their email. Phone login: open question (Phase 3 report).
 */
export default function Login() {
  const { signIn, user, loading } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email.trim() || !password) return setError('Please enter your username or email and your password.');
    setBusy(true);
    setError(null);
    try {
      const u = await signIn(email.trim(), password);
      router.replace(homeOf(u.role));
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  };

  if (!loading && user) return <Redirect href={homeOf(user.role)} />;

  const form = (
    <View style={{ width: '100%', maxWidth: 420, gap: space.md, alignSelf: 'center' }}>
      <BrandMark />
      <View style={{ gap: 6, marginBottom: space.md }}>
        <Text style={[text.pageTitle, { fontSize: 28 }]}>Vendor Portal</Text>
        <Text style={[text.body, { color: colors.muted, fontSize: 15 }]}>Synthesis Winding Technologies – update your job progress</Text>
      </View>
      <TextField label="Username or email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
        autoComplete="username" />
      <View style={{ gap: 6 }}>
        <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none"
          autoCorrect={false} autoComplete="current-password" onSubmitEditing={submit} />
        <LinkText label={showPassword ? 'Hide password' : 'Show password'} style={{ fontSize: 13 }} onPress={() => setShowPassword((v) => !v)} />
      </View>
      <ErrorText message={error} />
      <Button label="Log in" onPress={submit} loading={busy} />
      <Text style={[text.bodySmall, { textAlign: 'center' }]}>
        Forgot password? <Text style={{ color: colors.ink, fontFamily: font.semibold }}>Contact the purchase team.</Text>
      </Text>
      <Text style={[text.meta, { textAlign: 'center', marginTop: space.lg }]}>Language: English</Text>
    </View>
  );

  return <Screen maxWidth={420} background={colors.white}><View style={{ height: 48 }} />{form}</Screen>;
}
