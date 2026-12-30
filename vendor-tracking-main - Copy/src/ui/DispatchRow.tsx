/**
 * DispatchRow (V3 family, design.md §1): "Dispatch 18 Dec 2026 · in 10 days · Change ›".
 * Variants: normal (white) · pending request (purple, "21 DEC REQUESTED", View ›) ·
 * late (white, red date + red "1 day late", Change ›) · done ("Dispatched 04 Dec 2026", no action).
 * Late used to be a red row with a "1 DAY LATE" tag (V3d); since 22 Dec the warning is the red
 * AttentionBanner on top of the job screen, like AT RISK.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  canRequestDateChange, daysLate, dispatchedOn, dispatchRelativeText, formatDate, formatShort, isJobCompleted, Job,
  recentDateRequestAnswer, todayISO,
} from '@/data';
import { Tag } from './components';
import { colors, font, radius, space, Tone, tones } from './theme';

export type DispatchVariant = 'normal' | 'pending' | 'late' | 'done';

export interface DispatchRowModel {
  variant: DispatchVariant;
  label: string; // "Dispatch" | "Dispatched"
  date: string; // "18 Dec 2026"
  dateLate: boolean; // red date
  relative?: string; // "in 10 days" (normal), "1 day late" (late, red)
  tag?: { label: string; tone: Tone; solid: boolean };
  /** change → V8 (ask for a new date), view → V8b (request status), none → not tappable. */
  action?: 'change' | 'view';
}

export function dispatchRowModel(job: Job, today = todayISO()): DispatchRowModel {
  if (isJobCompleted(job)) {
    return { variant: 'done', label: 'Dispatched', date: formatDate(dispatchedOn(job) ?? job.dispatchDate), dateLate: false };
  }
  const late = daysLate(job, today);
  const base = { label: 'Dispatch', date: formatDate(job.dispatchDate), dateLate: late > 0 };
  if (job.pendingDateRequest) {
    return {
      ...base, variant: 'pending', action: 'view',
      tag: { label: `${formatShort(job.pendingDateRequest.requestedDate)} requested`, tone: 'purple', solid: false },
    };
  }
  const action = canRequestDateChange(job) ? 'change' : undefined;
  // the answer to the latest request for a week (29 Dec) – "Change ›" opens V8 with the history
  const answer = recentDateRequestAnswer(job.latestDateRequest, today);
  const tag = answer ? (answer.status === 'rejected'
    ? { label: 'Request rejected', tone: 'red' as Tone, solid: false }
    : { label: 'Request approved', tone: 'green' as Tone, solid: false }) : undefined;
  return { ...base, variant: late > 0 ? 'late' : 'normal', action, relative: dispatchRelativeText(job, today), tag };
}

const BOX: Record<DispatchVariant, { bg: string; border: string }> = {
  normal: { bg: colors.white, border: colors.line },
  done: { bg: colors.white, border: colors.line },
  pending: { bg: tones.purple.bgLight, border: '#C4B5FD' },
  late: { bg: colors.white, border: colors.line },
};

export function DispatchRow({ job, today, onChange, onView }: {
  job: Job; today?: string; onChange?: () => void; onView?: () => void;
}) {
  const m = dispatchRowModel(job, today);
  const onPress = m.action === 'change' ? onChange : m.action === 'view' ? onView : undefined;
  const box = BOX[m.variant];
  return (
    <Pressable testID={`dispatch-row-${m.variant}`} accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress}
      style={({ pressed }) => [styles.row, { backgroundColor: box.bg, borderColor: box.border }, pressed && { opacity: 0.8 }]}>
      <Text style={styles.label}>{m.label}</Text>
      <Text style={[styles.date, m.dateLate && { color: tones.red.text }]}>{m.date}</Text>
      {m.relative ? <Text style={[styles.relative, m.dateLate && { color: tones.red.text, fontFamily: font.semibold }]}>{m.relative}</Text> : null}
      {m.tag ? <Tag label={m.tag.label} tone={m.tag.tone} variant={m.tag.solid ? 'solid' : 'soft'} style={{ alignSelf: 'center' }} /> : null}
      <View style={{ flex: 1 }} />
      {m.action ? (
        <Text style={[styles.action, { color: m.action === 'view' ? tones.purple.text : tones.blue.strong }]}>
          {m.action === 'view' ? 'View ›' : 'Change ›'}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm, borderWidth: 1, borderRadius: radius.card, paddingHorizontal: space.lg, paddingVertical: 14 },
  label: { fontSize: 15, fontFamily: font.regular, color: colors.muted },
  date: { fontSize: 18, fontFamily: font.bold, color: colors.ink },
  relative: { fontSize: 14, fontFamily: font.regular, color: colors.muted },
  action: { fontSize: 15, fontFamily: font.semibold },
});
