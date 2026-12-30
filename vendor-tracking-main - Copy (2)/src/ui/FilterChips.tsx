/**
 * FilterChips – "All 12 · ● Late 1 · ● At risk 1 · …" (C1 purchase orders, C6 activity log).
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Dot } from './components';
import { colors, font, radius, Tone, tones } from './theme';
import { MODAL_ANIMATION } from './modalAnimation';

export interface Chip<T extends string> {
  value: T;
  label: string;
  count?: number;
  /** colored dot before the label (Late red, At risk amber, …); none for "All". */
  tone?: Tone;
}

export function FilterChips<T extends string>({ chips, value, onChange }: { chips: Chip<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.wrap}>
      {chips.map((c) => {
        const on = c.value === value;
        return (
          <Pressable key={c.value} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(c.value)}
            {...({ 'aria-pressed': on } as object)}
            style={[styles.chip, on && styles.chipOn]}>
            {c.tone ? <Dot tone={c.tone} /> : null}
            <Text style={[styles.label, on && { color: tones.blue.text, fontFamily: font.semibold }]}>
              {c.label}{c.count !== undefined ? ` ${c.count}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Chip that opens a list to pick one value, e.g. C6 "SO: all ↓". `allLabel` is the "no filter" entry (value '').
 * Selected (not '') → blue like an active chip.
 */
export function ChipSelect({ label, allLabel, value, options, onChange }: {
  label: string; allLabel: string; value: string; options: string[]; onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const on = value !== '';
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${on ? value : allLabel}`} onPress={() => setOpen(true)}
        style={[styles.chip, on && styles.chipOn]}>
        <Text style={[styles.label, on && { color: tones.blue.text, fontFamily: font.semibold }]}>
          {label}: {on ? value : allLabel} ↓
        </Text>
      </Pressable>
      <Modal visible={open} transparent animationType={MODAL_ANIMATION} onRequestClose={() => setOpen(false)} aria-label={label}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={styles.sheet}>
            <ScrollView style={{ maxHeight: 420 }}>
              {['', ...options].map((o) => (
                <Pressable key={o || 'all'} accessibilityRole="button" onPress={() => { onChange(o); setOpen(false); }}
                  style={({ pressed }) => [styles.option, o === value && { backgroundColor: tones.blue.bgLight }, pressed && { opacity: 0.7 }]}>
                  <Text style={[styles.label, { fontSize: 14 }, o === value && { color: tones.blue.text, fontFamily: font.semibold }]}>
                    {o || allLabel}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17,24,39,0.4)', justifyContent: 'center', padding: 24 },
  sheet: { backgroundColor: colors.white, borderRadius: radius.card, padding: 12, maxWidth: 360, width: '100%', alignSelf: 'center' },
  option: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 12,
    borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white,
  },
  chipOn: { backgroundColor: tones.blue.bg, borderColor: tones.blue.strong },
  label: { fontSize: 13, fontFamily: font.medium, color: colors.ink },
});
