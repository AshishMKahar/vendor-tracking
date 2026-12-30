/**
 * SegmentedSwitch – "All 4 | Needs attention 3" (V2/V2b) and "List | Group by SO" (C1/C1b).
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CountBadge } from './components';
import { colors, font, radius } from './theme';

export interface Segment<T extends string> {
  value: T;
  label: string;
  count?: number;
  /** red = attention count (V2 "Needs attention 3"), grey = neutral count (V2 "All 4"). */
  countTone?: 'red' | 'grey';
}

export function SegmentedSwitch<T extends string>({ segments, value, onChange, size = 'md', stretch = true }: {
  segments: Segment<T>[]; value: T; onChange: (v: T) => void; size?: 'sm' | 'md'; stretch?: boolean;
}) {
  const sm = size === 'sm';
  return (
    <View style={[styles.wrap, sm && styles.wrapSm, !stretch && { alignSelf: 'flex-start' }]} accessibilityRole="tablist">
      {segments.map((s) => {
        const on = s.value === value;
        return (
          <Pressable key={s.value} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} onPress={() => onChange(s.value)}
            style={[styles.segment, sm && styles.segmentSm, stretch && { flex: 1 }, on && styles.segmentOn]}>
            <Text style={[styles.label, sm && styles.labelSm, { color: on ? colors.ink : colors.mutedDark }, on && { fontFamily: font.semibold }]}>
              {s.label}
            </Text>
            {s.count !== undefined ? <CountBadge count={s.count} tone={s.countTone ?? 'grey'} showZero /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Underlined tabs on white, e.g. V2 "Active (4) | Completed (10)". */
export function UnderlineTabs<T extends string>({ tabs, value, onChange }: {
  tabs: { value: T; label: string }[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <Pressable key={t.value} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} onPress={() => onChange(t.value)}
            style={[styles.tab, on && styles.tabOn]}>
            <Text style={[styles.tabLabel, on && { color: colors.blue, fontFamily: font.semibold }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', backgroundColor: colors.white, paddingHorizontal: 16 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: colors.blue },
  tabLabel: { fontSize: 17, fontFamily: font.medium, color: colors.mutedDark },
  wrap: { flexDirection: 'row', backgroundColor: colors.lineLight, borderRadius: radius.input, padding: 4, gap: 4 },
  wrapSm: { borderRadius: radius.md, padding: 3, gap: 2 },
  segment: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: radius.md },
  segmentSm: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: radius.tag },
  segmentOn: { backgroundColor: colors.white, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  label: { fontSize: 16, fontFamily: font.medium },
  labelSm: { fontSize: 13 },
});
