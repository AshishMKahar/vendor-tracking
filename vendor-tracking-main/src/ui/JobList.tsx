/**
 * Vendor "My jobs" building blocks (V2 / V2b, design.md §2):
 *  - PoRow: attention row (tinted, stripe, tag, what to do) · new job (Accept job) · normal (white) · completed
 *  - SalesOrderCard: SO header + rows + "2 completed POs ›" / "2 more POs without action are hidden"
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  attentionLabel, computeHealth, dateAnswerText, dispatchDelayDays, dispatchedOn, formatShort, Job, partDescription, pluralDays,
  recentDateRequestAnswer, SalesOrderGroup, stageProgressText, todayISO,
} from '@/data';
import { Button, CheckIcon, Chevron, Tag } from './components';
import { MiniStages } from './stages';
import { colors, font, radius, space, Tone, tones } from './theme';

export type PoRowKind = 'attention' | 'new' | 'normal' | 'completed';

export interface PoRowModel {
  kind: PoRowKind;
  tone?: Tone; // attention + new
  tag?: string; // "LATE · 1 DAY", "AT RISK", "ACCEPT TODAY"
  title: string; // PO number
  right?: string; // "Dispatch 18 Dec" / "Dispatched 04 Dec"
  subtitle: string;
  todo?: string; // attention rows: what to do, in the tone color
  showStages: boolean;
  /** the purchase team's answer to the latest date request, for a week (29 Dec) */
  answer?: { tone: Tone; text: string; comment?: string };
}

export function poRowModel(job: Job, today = todayISO()): PoRowModel {
  const m = poRowBase(job, today);
  const answer = m.kind === 'completed' ? undefined : recentDateRequestAnswer(job.latestDateRequest, today);
  return answer
    ? { ...m, answer: { tone: answer.status === 'rejected' ? 'red' : 'green', text: dateAnswerText(answer), comment: answer.decisionComment } }
    : m;
}

function poRowBase(job: Job, today: string): PoRowModel {
  const health = computeHealth(job, today);
  if (health === 'done') {
    const delay = dispatchDelayDays(job);
    return {
      kind: 'completed', title: job.poNumber, right: `Dispatched ${formatShort(dispatchedOn(job) ?? job.dispatchDate)}`,
      subtitle: `${partDescription(job.part)} · ${delay ? `${pluralDays(delay)} late` : 'on time'}`, showStages: false,
    };
  }
  const label = attentionLabel(job, today);
  if (job.status === 'new' && label) {
    return {
      kind: 'new', tone: label.tone, tag: label.label, title: job.poNumber,
      subtitle: `${job.part} · Qty ${job.quantity} · dispatch ${formatShort(job.dispatchDate)}`, showStages: false,
    };
  }
  if (label) {
    return {
      kind: 'attention', tone: label.tone, tag: label.label, title: job.poNumber,
      subtitle: `${job.part} · ${stageProgressText(job)}`, todo: label.todo, showStages: true,
    };
  }
  return {
    kind: 'normal', title: job.poNumber, right: `Dispatch ${formatShort(job.dispatchDate)}`,
    subtitle: `${partDescription(job.part)} · ${stageProgressText(job)} · on track`, showStages: true,
  };
}

export function PoRow({ job, today, onPress, onAccept, accepting }: {
  job: Job; today?: string; onPress: () => void; onAccept?: () => void; accepting?: boolean;
}) {
  const m = poRowModel(job, today);
  const t = m.tone ? tones[m.tone] : undefined;
  // The row's pressable area and "Accept job" are siblings: a button inside a button is invalid HTML on web
  // (colleague's bug report #4, the dev error overlay then covered the vendor tabs).
  return (
    <View style={[styles.row, t && { backgroundColor: t.bgLight }]}>
      {t ? <View style={[styles.stripe, { backgroundColor: t.strong }]} /> : null}
      <Pressable testID={`po-row-${m.kind}`} accessibilityRole="button" accessibilityLabel={[m.title, m.tag, m.right, m.subtitle, m.todo, m.answer?.text, m.answer?.comment].filter(Boolean).join(', ')}
        onPress={onPress} style={({ pressed }) => [styles.rowPress, pressed && { opacity: 0.85 }]}>
        <View style={{ flex: 1, gap: 4 }}>
          {m.tag && m.tone ? <Tag label={m.tag} tone={m.tone} variant="solid" /> : null}
          <View style={styles.titleRow}>
            {m.kind === 'completed' ? <CheckIcon size={18} /> : null}
            <Text style={styles.title}>{m.title}</Text>
            <View style={{ flex: 1 }} />
            {m.right ? <Text style={styles.right}>{m.right}</Text> : null}
          </View>
          <Text style={styles.subtitle} numberOfLines={2}>{m.subtitle}</Text>
          {m.showStages ? <View style={{ marginTop: 2 }}><MiniStages stages={job.stages} /></View> : null}
          {m.todo && t ? <Text style={[styles.todo, { color: t.text }]}>{m.todo}</Text> : null}
          {m.answer ? (
            <View testID="po-row-answer" style={[styles.answer, { backgroundColor: tones[m.answer.tone].bg }]}>
              <Text style={[styles.answerText, { color: tones[m.answer.tone].text }]}>
                {m.answer.tone === 'red' ? '✕ ' : '✓ '}{m.answer.text}
              </Text>
              {m.answer.comment ? <Text style={[styles.subtitle, { color: colors.ink }]}>Purchase team: “{m.answer.comment}”</Text> : null}
            </View>
          ) : null}
        </View>
        <Chevron color={t ? t.strong : colors.muted} />
      </Pressable>
      {m.kind === 'new' && onAccept ? (
        <Button label="Accept job" onPress={onAccept} loading={accepting} size="sm" style={styles.accept} />
      ) : null}
    </View>
  );
}

/** "3 POs · 2 done", "1 PO · new", "2 POs" */
export function salesOrderMeta(group: SalesOrderGroup, today = todayISO()): string {
  const total = group.progress.total;
  const pos = `${total} PO${total === 1 ? '' : 's'}`;
  if (group.progress.done > 0) return `${pos} · ${group.progress.done} done`;
  const allNew = group.jobs.length > 0 && group.jobs.every((j) => j.status === 'new');
  return allNew ? `${pos} · new` : pos;
}

export type SalesOrderCardMode = 'active' | 'attention' | 'completed';

export function SalesOrderCard({ group, mode, today, onOpenJob, onAccept, acceptingJobId, onShowCompleted }: {
  group: SalesOrderGroup; mode: SalesOrderCardMode; today?: string;
  onOpenJob: (job: Job) => void; onAccept?: (job: Job) => void; acceptingJobId?: string;
  onShowCompleted?: () => void;
}) {
  const rows = mode === 'completed' ? group.completedJobs : group.jobs;
  const done = group.completedJobs.length;
  return (
    <View style={styles.card} testID={`so-card-${group.salesOrder.soNumber}`}>
      <View style={styles.header}>
        <Text style={styles.soNumber}>{group.salesOrder.soNumber}</Text>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          {mode !== 'completed' && group.attentionCount > 0 ? (
            <View style={styles.attentionPill}>
              <Text style={styles.attentionPillText}>{group.attentionCount} {group.attentionCount === 1 ? 'needs' : 'need'} attention</Text>
            </View>
          ) : null}
          <Text style={styles.meta}>{salesOrderMeta(group, today)}</Text>
        </View>
      </View>
      {rows.map((j) => (
        <PoRow key={j.id} job={j} today={today} onPress={() => onOpenJob(j)}
          onAccept={onAccept ? () => onAccept(j) : undefined} accepting={acceptingJobId === j.id} />
      ))}
      {mode === 'active' && done > 0 ? (
        <Pressable accessibilityRole="button" onPress={onShowCompleted} disabled={!onShowCompleted}
          style={({ pressed }) => [styles.footer, pressed && { opacity: 0.7 }]}>
          <Text style={[styles.footerText, { color: tones.green.text, fontFamily: font.medium }]}>
            {done} completed PO{done === 1 ? '' : 's'}
          </Text>
          <Chevron />
        </Pressable>
      ) : null}
      {mode === 'attention' && group.hiddenCount > 0 ? (
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            {group.hiddenCount === 1 ? '1 more PO without action is hidden' : `${group.hiddenCount} more POs without action are hidden`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm, backgroundColor: colors.bgLight, paddingHorizontal: space.lg, paddingVertical: 14 },
  soNumber: { fontSize: 18, fontFamily: font.bold, color: colors.ink },
  attentionPill: { backgroundColor: tones.red.strong, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  attentionPillText: { color: colors.white, fontSize: 12, fontFamily: font.semibold },
  meta: { fontSize: 12, fontFamily: font.regular, color: colors.muted },
  row: { paddingVertical: space.md, paddingLeft: space.lg + 4, paddingRight: space.lg, borderTopWidth: 1, borderTopColor: colors.lineLight },
  rowPress: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  accept: { marginTop: space.sm },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { fontSize: 17, fontFamily: font.bold, color: colors.ink },
  right: { fontSize: 13, fontFamily: font.regular, color: colors.mutedDark },
  subtitle: { fontSize: 13, fontFamily: font.regular, color: colors.text },
  todo: { fontSize: 13, fontFamily: font.semibold },
  answer: { borderRadius: radius.md, paddingHorizontal: space.sm, paddingVertical: 6, gap: 2, marginTop: 2 },
  answerText: { fontSize: 13, fontFamily: font.semibold },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.lineLight },
  footerText: { fontSize: 13, fontFamily: font.regular, color: colors.muted },
});
