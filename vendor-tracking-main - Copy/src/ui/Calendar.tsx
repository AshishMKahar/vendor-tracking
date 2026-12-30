/**
 * Month / week calendar (V10 vendor app, C3 portal). Plain props: the screen says what is on a day.
 * Weeks start on Monday. A day is a button; the selected day is dark, today has a blue number.
 */
import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { addMonths, formatDate, monthOf, monthTitle, monthWeeks, todayISO, Tone, weekDays } from '@/data';
import { colors, font, radius, space, text, tones } from './theme';

const WEEKDAY_LABELS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/** "‹ December 2026 ›  Today" */
export function MonthNav({ month, onChange, today = todayISO(), onToday }: {
  month: string; onChange: (month: string) => void; today?: string; onToday?: () => void;
}) {
  const arrow = (label: string, sign: string, n: number) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={() => onChange(addMonths(month, n))}
      style={({ pressed }) => [styles.arrow, pressed && { opacity: 0.6 }]}>
      <Text style={styles.arrowText}>{sign}</Text>
    </Pressable>
  );
  return (
    <View style={styles.nav}>
      {arrow('Previous month', '‹', -1)}
      <Text style={[text.cardTitle, { minWidth: 140, textAlign: 'center' }]} testID="calendar-month">{monthTitle(month)}</Text>
      {arrow('Next month', '›', 1)}
      {onToday && monthOf(today) !== monthOf(month) ? (
        <Pressable accessibilityRole="button" onPress={onToday} hitSlop={8}><Text style={[text.link, { fontSize: 13 }]}>Today</Text></Pressable>
      ) : null}
    </View>
  );
}

/** Small calendar for the phone: number + up to three colored dots per day. */
export function DotCalendar({ month, week, selected, today = todayISO(), dots, onSelect }: {
  month: string; /** only the week of the selected day */ week?: boolean; selected: string; today?: string;
  dots: (day: string) => Tone[]; onSelect: (day: string) => void;
}) {
  const weeks = week ? [weekDays(selected)] : monthWeeks(month);
  return (
    <View>
      <WeekdayRow />
      {weeks.map((days) => (
        <View key={days[0]} style={{ flexDirection: 'row' }}>
          {days.map((day) => {
            const on = day === selected;
            const tonesOfDay = [...new Set(dots(day))].slice(0, 3);
            return (
              <Pressable key={day} accessibilityRole="button" accessibilityLabel={`${formatDate(day)}${tonesOfDay.length ? ', has entries' : ''}`}
                accessibilityState={{ selected: on }} onPress={() => onSelect(day)}
                {...({ 'aria-pressed': on } as object)}
                style={({ pressed }) => [styles.dotDay, on && { backgroundColor: colors.ink }, pressed && { opacity: 0.7 }]}>
                <Text style={[styles.dayNumber, !week && monthOf(day) !== month && { color: colors.muted },
                  day === today && { color: colors.blue, fontFamily: font.bold }, on && { color: colors.white, fontFamily: font.bold }]}>
                  {Number(day.slice(8))}
                </Text>
                <View style={{ flexDirection: 'row', gap: 3, height: 6 }}>
                  {tonesOfDay.map((t) => <View key={t} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t === 'grey' && on ? colors.white : tones[t].strong }} />)}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Large month grid for the portal: the screen draws the content of a day. */
export function MonthGrid({ month, selected, today = todayISO(), renderDay, onSelect }: {
  month: string; selected: string; today?: string; renderDay: (day: string) => ReactNode; onSelect: (day: string) => void;
}) {
  return (
    <View style={{ borderTopWidth: 1, borderLeftWidth: 1, borderColor: colors.lineLight }}>
      <WeekdayRow boxed />
      {monthWeeks(month).map((days) => (
        <View key={days[0]} style={{ flexDirection: 'row' }}>
          {days.map((day, i) => (
            // no role: the entries inside are links (a link inside a button is invalid HTML on web)
            <Pressable key={day} testID={`day-${day}`} onPress={() => onSelect(day)} style={[styles.gridDay,
              i > 4 && { backgroundColor: colors.bgLight }, monthOf(day) !== month && { backgroundColor: colors.bg },
              day === selected && { backgroundColor: tones.blue.bgLight, borderColor: colors.blue }]}>
              <View style={[styles.gridNumber, day === today && { backgroundColor: colors.blue }]}>
                <Text style={[text.meta, { fontFamily: font.semibold }, day === today && { color: colors.white }]}>{Number(day.slice(8))}</Text>
              </View>
              {renderDay(day)}
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

function WeekdayRow({ boxed }: { boxed?: boolean }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {WEEKDAY_LABELS.map((d) => (
        <Text key={d} style={[text.meta, { flex: 1, textAlign: 'center', paddingVertical: 6 },
          boxed && { borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.lineLight, backgroundColor: colors.bgLight }]}>{d}</Text>
      ))}
    </View>
  );
}

export function Legend({ items }: { items: { tone: Tone; label: string }[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: 4 }}>
      {items.map((i) => (
        <View key={i.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tones[i.tone].strong }} />
          <Text style={text.meta}>{i.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** One entry of a day (V10): colored stripe, title, PO line, label on the right. */
export function DayEntry({ tone, title, detail, label, onPress }: {
  tone: Tone; title: string; detail: string; label: string; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${detail}`} onPress={onPress}
      style={({ pressed }) => [styles.entry, pressed && { opacity: 0.8 }]}>
      <View style={{ width: 5, alignSelf: 'stretch', backgroundColor: tones[tone].strong }} />
      <View style={{ flex: 1, paddingVertical: space.md, gap: 2 }}>
        <Text style={text.title}>{title}</Text>
        <Text style={text.meta}>{detail}</Text>
      </View>
      <Text style={[text.bodySmall, { color: tones[tone].text, fontFamily: font.semibold, paddingRight: space.md, maxWidth: 120, textAlign: 'right' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  arrow: { width: 34, height: 34, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  arrowText: { fontSize: 20, lineHeight: 24, color: colors.ink },
  dotDay: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, height: 48, borderRadius: radius.md },
  dayNumber: { fontSize: 15, fontFamily: font.regular, color: colors.ink },
  gridDay: { flex: 1, minHeight: 104, padding: 4, gap: 3, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.lineLight, minWidth: 0 },
  gridNumber: { minWidth: 22, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 5 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
});
