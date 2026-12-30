/**
 * Small charts for the insights page, drawn with views (no chart package). Rules: "late" is the only strong color, "on
 * time" is neutral grey (green next to red cannot be told apart by color-blind people); bars ≤ 24 px, 4 px rounded at the
 * end; text never in the bar color; every chart also as a table.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, font, space, text, tones } from './theme';

const ON_TIME = '#9CA3AF';
const LATE = tones.red.strong;
const PLOT_HEIGHT = 140;

export interface WeekColumn { key: string; label: string; onTime: number; late: number }

/** Stacked columns: dispatched POs per week, late part on the baseline. Hover / tap a column for its numbers. */
export function DeliveryColumns({ weeks }: { weeks: WeekColumn[] }) {
  const [active, setActive] = useState<string | null>(null);
  const highest = Math.max(1, ...weeks.map((w) => w.onTime + w.late));
  const step = Math.max(1, Math.ceil(highest / 4));
  const top = Math.ceil(highest / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const h = (n: number) => (n / top) * PLOT_HEIGHT;
  const shown = weeks.find((w) => w.key === active);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, minHeight: 18 }}>
        <Key color={ON_TIME} label="On time" />
        <Key color={LATE} label="Late" />
        <Text style={[text.meta, { flex: 1, textAlign: 'right', color: colors.ink }]} testID="chart-readout">
          {shown ? `Week from ${shown.label}: ${shown.onTime + shown.late} dispatched, ${shown.late} late` : 'Point at a week for its numbers'}
        </Text>
      </View>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: 24, height: PLOT_HEIGHT }}>
          {ticks.map((t) => <Text key={t} style={[styles.tick, { bottom: h(t) - 7 }]}>{t}</Text>)}
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ height: PLOT_HEIGHT }}>
            {ticks.map((t) => <View key={t} style={[styles.grid, { bottom: h(t) }, t === 0 && { backgroundColor: colors.line }]} />)}
            <View style={{ flexDirection: 'row', height: PLOT_HEIGHT }}>
              {weeks.map((w) => (
                <Pressable key={w.key} role="img" accessibilityLabel={`Week from ${w.label}: ${w.onTime} on time, ${w.late} late`}
                  onHoverIn={() => setActive(w.key)} onHoverOut={() => setActive(null)} onPress={() => setActive(w.key)}
                  onFocus={() => setActive(w.key)} style={[styles.column, active === w.key && { backgroundColor: colors.bg }]}>
                  {w.onTime > 0 ? <View style={[styles.bar, styles.roundTop, { height: h(w.onTime) - (w.late > 0 ? 2 : 0), backgroundColor: ON_TIME, marginBottom: w.late > 0 ? 2 : 0 }]} /> : null}
                  {w.late > 0 ? <View style={[styles.bar, w.onTime === 0 && styles.roundTop, { height: h(w.late), backgroundColor: LATE }]} /> : null}
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: 'row', height: 20 }}>
            {weeks.map((w, i) => (
              <Text key={w.key} numberOfLines={1} style={[text.meta, { flex: 1, textAlign: 'center', fontSize: 11 }]}>{(weeks.length - 1 - i) % 2 === 0 ? w.label : ''}</Text>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}

function Key({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: color }} />
      <Text style={text.meta}>{label}</Text>
    </View>
  );
}

export interface BarLine { key: string; label: string; value: number | null; valueText: string; note?: string; onPress?: () => void }

/** Horizontal bars, one color: value at the bar's end, a note on the right. `max` fixes the scale (e.g. 1 = 100%). */
export function BarList({ lines, max, labelWidth = 150, noteTitle }: { lines: BarLine[]; max?: number; labelWidth?: number; noteTitle?: string }) {
  const top = max ?? Math.max(0.001, ...lines.map((l) => l.value ?? 0));
  return (
    <View style={{ gap: 2 }}>
      {noteTitle ? <Text style={[text.meta, { textAlign: 'right' }]}>{noteTitle}</Text> : null}
      {lines.map((l) => {
        const content = (
          <>
            <Text style={[text.bodySmall, { width: labelWidth }, l.onPress && { color: colors.blue }]} numberOfLines={1}>{l.label}</Text>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 44 }}>
              <View style={{ width: `${Math.max(0, Math.min(1, (l.value ?? 0) / top)) * 100}%`, height: 12, backgroundColor: tones.blue.strong, borderTopRightRadius: 4, borderBottomRightRadius: 4 }} />
              <Text style={[text.bodySmall, { width: 44, marginRight: -44, fontFamily: font.semibold, color: colors.ink }]} numberOfLines={1}>{l.valueText}</Text>
            </View>
            {l.note !== undefined ? <Text style={[text.meta, { width: 96, textAlign: 'right' }]} numberOfLines={1}>{l.note}</Text> : null}
          </>
        );
        const label = `${l.label}: ${l.valueText}${l.note ? `, ${l.note}` : ''}`;
        return l.onPress
          ? <Pressable key={l.key} accessibilityRole="link" accessibilityLabel={label} onPress={l.onPress} style={styles.line}>{content}</Pressable>
          : <View key={l.key} role="img" accessibilityLabel={label} style={styles.line}>{content}</View>;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tick: { position: 'absolute', right: 6, fontSize: 11, lineHeight: 14, fontFamily: font.regular, color: colors.muted },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.lineLight },
  column: { flex: 1, height: PLOT_HEIGHT, justifyContent: 'flex-end', alignItems: 'center', borderRadius: 4 },
  bar: { width: '60%', maxWidth: 24 },
  roundTop: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 28 },
});
