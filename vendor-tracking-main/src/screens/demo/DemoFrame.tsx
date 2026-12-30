/**
 * Frame around the whole app in demo mode on the web: the demo bar on top, and the vendor app in a phone outline.
 * Off (or on the phone, or inside /demo) it only passes the app through – always in the same view structure, so the
 * app is never mounted again when the bar opens or the role changes.
 */
import { Href, router, usePathname } from 'expo-router';
import { ReactNode, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { formatDate, formatWeekday, pluralDays, todayISO } from '@/data';
import { useDemo, useDemoReset, useSession } from '@/hooks';
import { isEmbedded } from '@/platform/embedded';
import { colors, font, radius, space } from '@/ui/theme';

/** From this window width the vendor app is shown as a phone. */
const PHONE_FRAME_MIN = 700;
const PHONE = { width: 402, height: 860 };
/** How long a message stays in the bar. */
const MESSAGE_MS = 6000;

export function DemoFrame({ children }: { children: ReactNode }) {
  useDemoReset();
  const { active } = useDemo();
  const { user } = useSession();
  const path = usePathname();
  const { width } = useWindowDimensions();
  const framed = active && Platform.OS === 'web' && !isEmbedded;
  const phone = framed && user?.role === 'vendor' && path !== '/demo' && path !== '/login' && width >= PHONE_FRAME_MIN;
  return (
    <View style={{ flex: 1 }}>
      {framed && (user || path === '/demo') ? <DemoBar path={path} /> : null}
      <View style={[{ flex: 1 }, phone && styles.stage]}>
        <View style={phone ? styles.phone : { flex: 1 }} testID={phone ? 'phone-frame' : undefined}>{children}</View>
      </View>
    </View>
  );
}

function BarButton({ label, onPress, on }: { label: string; onPress: () => void; on?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }} onPress={onPress}
      style={({ pressed }) => [styles.button, on && { backgroundColor: colors.green, borderColor: colors.green }, pressed && { opacity: 0.7 }]}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export function DemoBar({ path }: { path: string }) {
  const demo = useDemo();
  const { user } = useSession();
  const [open, setOpen] = useState(true);
  const [message, setMessage] = useState('');
  const { dayOffset, live } = demo.status;

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), MESSAGE_MS);
    return () => clearTimeout(t);
  }, [message]);

  if (!open) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel="Show demo bar" onPress={() => setOpen(true)} style={styles.closed}>
        <Text style={styles.closedText}>DEMO ▾</Text>
      </Pressable>
    );
  }
  const split = path === '/demo';
  const nextDay = () => {
    const n = demo.nextDay();
    setMessage(`Good morning – ${formatDate(todayISO())}. ${n === 0 ? 'No new events.' : `${n} new ${n === 1 ? 'event' : 'events'}.`}`);
  };
  return (
    <View style={styles.bar} testID="demo-bar">
      <Text style={styles.title}>DEMO</Text>
      <Text style={styles.info} numberOfLines={1}>
        {demo.scenario.title} · {formatWeekday(todayISO())}{dayOffset > 0 ? ` (+${pluralDays(dayOffset)})` : ''}
      </Text>
      {split ? <BarButton label="Close side by side" onPress={() => router.replace(user ? (user.role === 'admin' ? '/admin' : '/jobs') : '/login')} /> : (
        <>
          <BarButton label={user?.role === 'admin' ? 'Go to vendor app' : 'Go to portal'} onPress={() => { void demo.enter(user?.role === 'admin' ? 'vendor' : 'admin'); }} />
          <BarButton label="Side by side" onPress={() => router.push('/demo' as Href)} />
        </>
      )}
      <BarButton label="Next day" onPress={nextDay} />
      <BarButton label="Vendor does something" onPress={() => { void demo.vendorStep().then(setMessage); }} />
      <BarButton label={live ? 'Live: on' : 'Live: off'} on={live} onPress={() => demo.setLive(!live, setMessage)} />
      <BarButton label="Restart scenario" onPress={() => { demo.restart(); setMessage('Scenario restarted'); }} />
      <Text style={[styles.info, { flex: 1, minWidth: 120, color: '#C4B5FD' }]} numberOfLines={1} accessibilityLiveRegion="polite">{message}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Hide demo bar" onPress={() => setOpen(false)} hitSlop={8}>
        <Text style={styles.info}>Hide ▴</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, backgroundColor: colors.ink, paddingHorizontal: space.lg, paddingVertical: 6 },
  title: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1, color: '#C4B5FD' },
  info: { fontFamily: font.medium, fontSize: 12, color: colors.line },
  button: { borderWidth: 1, borderColor: '#4B5563', borderRadius: radius.tag, paddingHorizontal: 10, paddingVertical: 5 },
  buttonText: { fontFamily: font.semibold, fontSize: 12, color: colors.white },
  closed: { backgroundColor: colors.ink, alignSelf: 'flex-end', paddingHorizontal: 10, paddingVertical: 2, borderBottomLeftRadius: 6 },
  closedText: { fontFamily: font.bold, fontSize: 10, letterSpacing: 1, color: '#C4B5FD' },
  stage: { alignItems: 'center', justifyContent: 'center', padding: space.lg, backgroundColor: '#E2E8F0' },
  phone: { width: PHONE.width, flexShrink: 1, flexGrow: 1, maxHeight: PHONE.height, borderWidth: 9, borderColor: colors.ink, borderRadius: 40, overflow: 'hidden', backgroundColor: colors.bg },
});
