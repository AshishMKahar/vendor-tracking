/**
 * V12 alert card: colored stripe, soft tag (LATE red / AT RISK amber / NEW JOB blue / DATE REQUEST purple /
 * REMINDER grey), time on the right, title "PO · …", body starting with the SO. Tap → the job.
 * `onHide` ("Needs your action" alerts, 29 Dec): "Hide 1 h · Until tomorrow" below – siblings of the tappable part,
 * not inside it (a button inside a button is invalid HTML on web, bug report #4).
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Alert, AlertType, formatAlertTime, HIDE_OPTION_LABELS, HideOption, todayISO } from '@/data';
import { Tag } from './components';
import { colors, font, radius, space, text, Tone, tones } from './theme';

export const ALERT_STYLE: Record<AlertType, { tag: string; tone: Tone }> = {
  late: { tag: 'Late', tone: 'red' },
  at_risk: { tag: 'At risk', tone: 'amber' },
  new_job: { tag: 'New job', tone: 'blue' },
  date_request_answered: { tag: 'Date request', tone: 'purple' },
  reminder: { tag: 'Reminder', tone: 'grey' },
};

export function AlertCard({ alert, today = todayISO(), onPress, onHide }: {
  alert: Alert; today?: string; onPress: () => void; onHide?: (option: HideOption) => void;
}) {
  const s = ALERT_STYLE[alert.type];
  const t = tones[s.tone];
  return (
    <View style={styles.card} testID={`alert-card-${alert.id}`}>
      <View style={[styles.stripe, { backgroundColor: t.strong }]} />
      <Pressable testID={`alert-${alert.type}`} accessibilityRole="button" accessibilityLabel={`${s.tag}: ${alert.title}`} onPress={onPress}
        style={({ pressed }) => [styles.press, pressed && { opacity: 0.85 }]}>
        <View style={styles.top}>
          <Tag label={s.tag} tone={s.tone} />
          <Text style={text.meta}>{formatAlertTime(alert.createdAt, today)}</Text>
        </View>
        <Text style={styles.title}>{alert.title}</Text>
        <Text style={styles.body}>{alert.body}</Text>
      </Pressable>
      {onHide ? (
        <View style={styles.hideRow}>
          {(Object.keys(HIDE_OPTION_LABELS) as HideOption[]).map((o) => (
            <Pressable key={o} accessibilityRole="button" accessibilityLabel={`${HIDE_OPTION_LABELS[o]}: ${alert.title}`} hitSlop={8}
              onPress={() => onHide(o)} style={styles.hideButton}>
              <Text style={styles.hideText}>{HIDE_OPTION_LABELS[o]}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, overflow: 'hidden',
    paddingVertical: 14, paddingLeft: space.lg + 5, paddingRight: space.lg, gap: space.sm,
  },
  press: { gap: 4 },
  hideRow: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  hideButton: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
  hideText: { fontSize: 13, fontFamily: font.semibold, color: colors.mutedDark },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 17, fontFamily: font.bold, color: colors.ink, marginTop: 2 },
  body: { fontSize: 14, fontFamily: font.regular, color: colors.mutedDark, lineHeight: 20 },
});
