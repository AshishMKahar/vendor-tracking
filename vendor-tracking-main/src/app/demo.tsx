import { Redirect } from 'expo-router';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useDemo } from '@/hooks';
import { isEmbedded } from '@/platform/embedded';
import { AppWindow } from '@/ui/AppWindow';
import { colors, font, space, text } from '@/ui/theme';

/** Demo mode only: portal (left) and vendor phone (right) next to each other. What happens on one side shows on the other. */
export default function DemoSideBySide() {
  const { active } = useDemo();
  const { width } = useWindowDimensions();
  if (!active || isEmbedded) return <Redirect href="/" />;
  const wide = width >= 1000;
  return (
    <View style={[styles.page, !wide && { flexDirection: 'column' }]}>
      <View style={styles.side}>
        <Text style={styles.caption}>Purchase team – portal in the browser</Text>
        <View style={styles.browser}><AppWindow path="/login?as=admin" title="Portal" /></View>
      </View>
      <View style={wide ? { width: 400 } : { flex: 1 }}>
        <Text style={styles.caption}>Vendor – app on the phone</Text>
        <View style={styles.phone}><AppWindow path="/login?as=vendor" title="Vendor app" /></View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, flexDirection: 'row', gap: space.xl, padding: space.lg, backgroundColor: '#E2E8F0' },
  side: { flex: 1, minWidth: 0 },
  caption: { ...text.bodySmall, fontFamily: font.semibold, marginBottom: space.sm },
  browser: { flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.white },
  phone: { flex: 1, maxHeight: 860, borderWidth: 9, borderColor: colors.ink, borderRadius: 40, overflow: 'hidden', backgroundColor: colors.bg },
});
