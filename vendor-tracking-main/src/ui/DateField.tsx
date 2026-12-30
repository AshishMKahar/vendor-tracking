/**
 * Date input for Android/iOS with the phone's own date picker (@react-native-community/datetimepicker):
 *  - Android: tapping opens the system date dialog.
 *  - iOS: tapping opens a sheet with the inline calendar and "Done".
 * Shows "Today, 08 Dec 2026" for today. `min` / `max` limit the choice (e.g. SOP not in the future).
 * Web uses DateField.web.tsx with the browser's date picker.
 */
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDate, parseISODate, toISODate, todayISO } from '@/utils/dates';
import { colors, font, radius, space, text } from './theme';

export function dateFieldText(value: string, today = todayISO()): string {
  return value === today ? `Today, ${formatDate(value)}` : formatDate(value);
}

export function DateField({ label, value, onChange, min, max, helper, error, compact }: {
  label: string; value: string; onChange: (v: string) => void; min?: string; max?: string; helper?: string;
  /** red border + red text instead of the helper (e.g. "Required") */
  error?: string | null;
  /** small, without the visible label (table cells) */
  compact?: boolean;
}) {
  const [iosOpen, setIosOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const limits = { minimumDate: min ? parseISODate(min) : undefined, maximumDate: max ? parseISODate(max) : undefined };

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: parseISODate(value || todayISO()), mode: 'date', ...limits,
        onValueChange: (_e, date) => onChange(toISODate(date)),
      });
    } else {
      setDraft(value || todayISO());
      setIosOpen(true);
    }
  };

  return (
    <View style={{ gap: compact ? 2 : 6 }}>
      {compact ? null : <Text style={text.label}>{label}</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value ? dateFieldText(value) : 'not set'}`} onPress={open}
        style={({ pressed }) => [styles.box, compact && styles.boxCompact, error ? { borderColor: colors.red } : null, pressed && { opacity: 0.8 }]}>
        <Text style={[styles.value, compact && { fontSize: 14 }]}>{value ? dateFieldText(value) : 'Choose …'}</Text>
        <Text style={styles.chevron}>▾</Text>
      </Pressable>
      {error ? <Text style={[text.meta, { color: colors.red }]}>{error}</Text> : helper ? <Text style={text.meta}>{helper}</Text> : null}

      {Platform.OS === 'ios' ? (
        <Modal visible={iosOpen} transparent animationType="slide" onRequestClose={() => setIosOpen(false)}>
          <Pressable style={styles.backdrop} onPress={() => setIosOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetTop}>
              <Text style={text.cardTitle}>{label}</Text>
              <Pressable accessibilityRole="button" hitSlop={10} onPress={() => { onChange(draft); setIosOpen(false); }}>
                <Text style={[text.link, { fontSize: 16 }]}>Done</Text>
              </Pressable>
            </View>
            <DateTimePicker value={parseISODate(draft)} mode="date" display="inline" {...limits}
              onValueChange={(_e, date) => setDraft(toISODate(date))} />
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line,
    borderRadius: radius.input, paddingHorizontal: 14, paddingVertical: 13,
  },
  boxCompact: { paddingHorizontal: 8, paddingVertical: 5 },
  value: { flex: 1, fontSize: 17, fontFamily: font.regular, color: colors.ink },
  chevron: { fontSize: 16, color: colors.muted },
  backdrop: { flex: 1, backgroundColor: 'rgba(17,24,39,0.4)' },
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: space.lg, paddingBottom: space.xxl },
  sheetTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm },
});
