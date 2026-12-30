/**
 * StageStepper (V3, V3f, V4, V7) and MiniStages (V2 rows, C1 table) – design.md §1.
 * 13 equal bars: green completed, blue running, grey not started. Optional "viewing outline":
 * a dark 2 px outline on the bar of the stage the screen is about.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { currentStage, runningStage, shortStageName, Stage, STAGE_COUNT, stageAt } from '@/data';
import { colors, font, space, tones } from './theme';

const BAR_COLOR = { completed: tones.green.strong, in_progress: tones.blue.strong, not_started: colors.line } as const;

export interface StepperCaption { text: string; tone: 'blue' | 'ink' | 'green' }

/**
 * Caption under the stepper:
 *  - viewing another stage (V4/V7): "Viewing Fitting (6) · current stage: Bending (5)"
 *  - running stage (V3):            "Stage 5 of 13 · Bending" (blue)
 *  - nothing started (V3f):         "Not started · first stage: RM (raw material) (1 of 13)"
 *  - between two stages:            "Stage 6 of 13 · Fitting · not started"
 *  - all done:                      "All 13 stages completed" (green)
 */
export function stepperCaption(stages: Stage[], viewingPosition?: number, viewingNote?: string): StepperCaption {
  const current = currentStage(stages);
  if (viewingPosition !== undefined) {
    const viewed = stageAt(stages, viewingPosition);
    const name = viewed ? `${shortStageName(viewed.name)} (${viewed.position})` : `stage ${viewingPosition}`;
    const tail = viewingNote ? ` · ${viewingNote}` // V7: "Viewing Fitting (6) · ready to start"
      : current && current.position !== viewingPosition ? ` · current stage: ${shortStageName(current.name)} (${current.position})` : '';
    return { text: `Viewing ${name}${tail}`, tone: 'ink' };
  }
  if (!current) return { text: `All ${STAGE_COUNT} stages completed`, tone: 'green' };
  const running = runningStage(stages);
  if (running) return { text: `Stage ${running.position} of ${STAGE_COUNT} · ${running.name}`, tone: 'blue' };
  if (current.position === 1) return { text: `Not started · first stage: ${shortStageName(current.name)} (1 of ${STAGE_COUNT})`, tone: 'ink' };
  return { text: `Stage ${current.position} of ${STAGE_COUNT} · ${current.name} · not started`, tone: 'ink' };
}

/** Which bar gets the outline: the viewed stage, or – when nothing is running – the stage to start next (V3f). */
export function outlinedPosition(stages: Stage[], viewingPosition?: number): number | undefined {
  if (viewingPosition !== undefined) return viewingPosition;
  if (runningStage(stages)) return undefined;
  return currentStage(stages)?.position;
}

function Bars({ stages, height, gap, outline }: { stages: Stage[]; height: number; gap: number; outline?: number }) {
  const sorted = [...stages].sort((a, b) => a.position - b.position);
  return (
    <View style={{ flexDirection: 'row', gap }}>
      {sorted.map((s) => {
        const outlined = s.position === outline;
        return (
          // role "img": a label needs a role on web, otherwise aria-label is not allowed (bug report #6)
          <View key={s.id} testID={`stage-bar-${s.position}`} role="img"
            accessibilityLabel={`${s.name}: ${s.status.replace('_', ' ')}${outlined ? ', viewing' : ''}`}
            style={[
              { flex: 1, height, borderRadius: height / 2, backgroundColor: BAR_COLOR[s.status] },
              outlined && { borderWidth: 2, borderColor: colors.ink, height: height + 2, marginTop: -1 },
            ]} />
        );
      })}
    </View>
  );
}

/** Thin 13-bar progress for list rows. */
export function MiniStages({ stages }: { stages: Stage[] }) {
  return <Bars stages={stages} height={4} gap={3} />;
}

/** Stepper card: bars, caption, optional "All 13 stages ›". The whole card can be tapped (V3 → V3c). */
export function StageStepper({ stages, viewingPosition, viewingNote, onPress, showAllLink = !!onPress }: {
  stages: Stage[]; viewingPosition?: number; viewingNote?: string; onPress?: () => void; showAllLink?: boolean;
}) {
  const caption = stepperCaption(stages, viewingPosition, viewingNote);
  const color = caption.tone === 'blue' ? tones.blue.strong : caption.tone === 'green' ? tones.green.text : colors.ink;
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={onPress ? 'All 13 stages' : undefined}
      disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}>
      <Bars stages={stages} height={6} gap={4} outline={outlinedPosition(stages, viewingPosition)} />
      <View style={styles.captionRow}>
        <Text style={[styles.caption, { color }]} testID="stepper-caption">{caption.text}</Text>
        {showAllLink ? <Text style={styles.link}>All {STAGE_COUNT} stages ›</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: space.lg, paddingVertical: 14, gap: 10 },
  captionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  caption: { fontSize: 14, fontFamily: font.semibold, flexShrink: 1 },
  link: { fontSize: 14, fontFamily: font.medium, color: tones.blue.strong },
});
