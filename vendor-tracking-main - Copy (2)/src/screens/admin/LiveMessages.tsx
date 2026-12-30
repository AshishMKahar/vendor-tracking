/** Bottom right in the portal: what a vendor just did. Click opens the PO; disappears after a few seconds. */
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { activityCategory } from '@/data';
import { useLiveMessages } from '@/hooks';
import { colors, font, radius, space, text, tones } from '@/ui/theme';
import { adminPoHref } from '@/utils/navigation';

export function LiveMessages() {
  const { messages, dismiss } = useLiveMessages();
  return (
    <View style={styles.stack} pointerEvents="box-none" accessibilityLiveRegion="polite">
      {messages.map((m) => {
        const request = activityCategory(m.type) === 'date_request';
        return (
          <View key={m.id} style={[styles.message, { borderLeftColor: tones[request ? 'purple' : 'green'].strong }]} testID="live-message">
            <Pressable accessibilityRole="link" accessibilityLabel={`Open ${m.poNumber}`} style={{ flex: 1, gap: 2 }}
              onPress={() => { dismiss(m.id); router.push(adminPoHref(m.jobId)); }}>
              <Text style={[text.bodySmall, { fontFamily: font.semibold, color: colors.ink }]}>{m.vendorName} · {m.poNumber}</Text>
              <Text style={text.bodySmall}>{m.text}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Close message" hitSlop={8} onPress={() => dismiss(m.id)}>
              <Text style={{ color: colors.muted, fontSize: 14 }}>✕</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { position: 'absolute', right: space.xl, bottom: space.xl, width: 340, maxWidth: '90%', gap: space.sm },
  message: {
    flexDirection: 'row', gap: space.md, backgroundColor: colors.white, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, borderLeftWidth: 4,
    padding: space.md, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
});
