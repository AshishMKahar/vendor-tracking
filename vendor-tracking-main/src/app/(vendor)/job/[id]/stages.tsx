import { Href, router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  canStart, currentStage, DISPATCH_POSITION, formatShort, JobDetail, messageFor, partDescription, previousStage,
  proofSummary, runningStage, Stage, STAGE_COUNT, SURFACE_FINISH_POSITION, surfaceFinishDeadline, todayISO,
} from '@/data';
import { useJob } from '@/hooks';
import { AppBar, Chevron, ErrorText, Loading, LockIcon, Screen } from '@/ui/components';
import { JobHeaderLine } from '@/ui/StageCards';
import { backToJob } from '@/utils/navigation';
import { colors, font, radius, space, text, tones } from '@/ui/theme';

type RowState = 'completed' | 'running' | 'next' | 'locked';

/** Sub-line of one stage row (V3c). */
function rowInfo(job: JobDetail, stage: Stage, today: string): { state: RowState; sub: string } {
  const extra: string[] = [];
  if (stage.status !== 'completed' && stage.position === SURFACE_FINISH_POSITION) extra.push(`reach by ${formatShort(surfaceFinishDeadline(job))}`);
  if (stage.status !== 'completed' && stage.position === DISPATCH_POSITION) extra.push(`dispatch date ${formatShort(job.dispatchDate)}`);
  const withExtra = (s: string) => [s, ...extra].join(' · ');

  if (stage.status === 'completed') {
    const proof = proofSummary(job.updates, stage.id);
    return { state: 'completed', sub: [`${formatShort(stage.startDate)} – ${formatShort(stage.endDate)}`, proof].filter(Boolean).join(' · ') };
  }
  if (stage.status === 'in_progress') return { state: 'running', sub: `started ${formatShort(stage.startDate)} · in progress` };

  const running = runningStage(job.stages);
  const isNext = running ? stage.position === running.position + 1 : currentStage(job.stages)?.id === stage.id;
  if (isNext && job.status !== 'new') {
    if (canStart(job, stage, today)) return { state: 'next', sub: withExtra('ready to start') };
    const prev = previousStage(job.stages, stage);
    return { state: 'next', sub: withExtra(`next – can start after ${prev?.name ?? 'the previous stage'}`) };
  }
  if (job.status === 'new' && stage.position === 1) return { state: 'locked', sub: withExtra('accept the job first') };
  return { state: 'locked', sub: withExtra('locked') };
}

const NUMBER_COLOR: Record<RowState, string> = {
  completed: tones.green.text, running: tones.blue.strong, next: colors.muted, locked: colors.muted,
};
const DOT_COLOR: Record<RowState, string> = {
  completed: tones.green.strong, running: tones.blue.strong, next: colors.line, locked: colors.line,
};

/** V3c All 13 stages. Tap a not-started stage → V4/V7; the running stage → back to V3. */
export default function AllStages() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: job, isLoading, error } = useJob(id);
  const today = todayISO();

  const openStage = (stage: Stage) => {
    if (stage.status === 'in_progress') {
      backToJob(id!);
      return;
    }
    router.push({ pathname: '/job/[id]/stage/[stageId]', params: { id: id!, stageId: stage.id } } as Href);
  };

  return (
    <>
      <AppBar title={`All ${STAGE_COUNT} stages`} />
      <Screen>
        {isLoading ? <Loading /> : null}
        <ErrorText message={error ? messageFor(error) : null} />
        {job ? (
          <>
            <JobHeaderLine muted parts={[job.salesOrder.soNumber, job.poNumber, partDescription(job.part), `Qty ${job.quantity}`, `Dispatch ${formatShort(job.dispatchDate)}`]} />
            <View style={styles.list}>
              {[...job.stages].sort((a, b) => a.position - b.position).map((s, i) => {
                const { state, sub } = rowInfo(job, s, today);
                const dim = state === 'locked';
                return (
                  <Pressable key={s.id} testID={`stage-row-${s.position}`} accessibilityRole="button" onPress={() => openStage(s)}
                    style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && { opacity: 0.7 }]}>
                    <Text style={[styles.number, { color: NUMBER_COLOR[state] }]}>{s.position}</Text>
                    <View style={[styles.dot, { backgroundColor: DOT_COLOR[state] }]} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.name, dim && { color: colors.muted }]}>{s.name}</Text>
                      <Text style={[text.bodySmall, { color: state === 'running' ? tones.blue.strong : colors.muted, fontSize: 14 }]}>{sub}</Text>
                    </View>
                    {state === 'completed' ? <><Text style={styles.check}>✓</Text><Chevron /></> : state === 'locked' ? <LockIcon /> : <Chevron />}
                  </Pressable>
                );
              })}
            </View>
            <Text style={[text.bodySmall, { color: colors.muted }]}>
              Every job goes through all {STAGE_COUNT} stages in this order. Dates appear when a stage is started (SOP) and completed (EOP).
            </Text>
          </>
        ) : null}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, paddingHorizontal: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.lineLight },
  number: { width: 22, textAlign: 'right', fontSize: 15, fontFamily: font.semibold },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { fontSize: 17, fontFamily: font.semibold, color: colors.ink },
  check: { color: tones.green.strong, fontSize: 16, fontFamily: font.bold },
});
