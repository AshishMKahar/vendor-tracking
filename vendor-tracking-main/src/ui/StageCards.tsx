/**
 * Cards of the V3 job screen family (design.md §2 V3, V3f) – plain props, no data access.
 */
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDate, formatDateTime, Media, shortStageName, Stage, STAGE_COUNT, Update } from '@/data';
import { Badge, Button, Card, Chevron, LockIcon, Tag } from './components';
import { colors, font, radius, space, text, Tone, tones } from './theme';

/** "SO2526/01543 · GUARD;SOCKET · Qty 2" (V3) – `muted` for the grey variant (V3c, V4). */
export function JobHeaderLine({ parts, muted }: { parts: string[]; muted?: boolean }) {
  return <Text style={muted ? [text.body, { color: colors.muted, fontSize: 15 }] : [text.title, { fontSize: 16 }]}>{parts.join(' · ')}</Text>;
}

/**
 * Only addresses the native image loader understands.
 * which crash the image component on iOS ("No suitable image URL loader found").
 */
export function isLoadableImageUrl(url?: string): boolean {
  return !!url && /^(https?:|file:|data:image\/|content:|blob:|ph:|assets-library:)/i.test(url);
}

/** Photo/video thumbnail: the image if it has a loadable URL, otherwise a grey box (▶ for videos). */
export function MediaThumb({ media, size = 56 }: { media?: Media; size?: number }) {
  const box = { width: size, height: size, borderRadius: radius.md, backgroundColor: colors.line };
  if (media?.kind === 'photo' && isLoadableImageUrl(media.url)) {
    return <Image source={{ uri: media.url }} style={box} accessibilityLabel="photo" />;
  }
  return (
    <View style={[box, { alignItems: 'center', justifyContent: 'center' }]} accessibilityRole="image" accessibilityLabel={media ? `${media.kind} (no preview)` : 'no media'}>
      {media?.kind === 'video' ? <Text style={{ color: colors.white, fontSize: size / 3 }}>▶</Text> : null}
    </View>
  );
}

/** Running stage (V3): label, "In progress", name, SOP (locked), last update, progress + complete buttons. */
export function CurrentStageCard({ stage, lastUpdate, onAddUpdate, onComplete }: {
  stage: Stage; lastUpdate?: Update; onAddUpdate: () => void; onComplete: () => void;
}) {
  return (
    <Card tone="blue" style={{ gap: space.md }}>
      <View style={styles.cardTop}>
        <Text style={styles.kicker}>Current stage · {stage.position} of {STAGE_COUNT}</Text>
        <Badge label="In progress" tone="blue" />
      </View>
      <Text style={styles.stageName}>{stage.name}</Text>
      <View style={styles.kv}>
        <Text style={styles.kvLabel}>Started (SOP)</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <LockIcon />
          <Text style={styles.kvValue}>{formatDate(stage.startDate)}</Text>
        </View>
      </View>
      {lastUpdate ? (
        <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          <MediaThumb media={lastUpdate.media[0]} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={text.meta}>Last update · {formatDateTime(lastUpdate.createdAt)}</Text>
            {lastUpdate.comment ? <Text style={[text.body, { fontSize: 15 }]}>{lastUpdate.comment}</Text> : null}
          </View>
        </View>
      ) : (
        <View style={{ gap: 2 }}>
          <Text style={text.meta}>No progress updates yet</Text>
          <Text style={[text.body, { color: colors.mutedDark, fontSize: 15 }]}>Take a photo or video while you work.</Text>
        </View>
      )}
      <Button label="+ Add progress update (camera)" variant="secondary" onPress={onAddUpdate} />
      <Button label={`Mark ${stage.name} as completed`} variant="success" onPress={onComplete} />
    </Card>
  );
}

/**
 * Stage that can be started now, nothing running (V3f after accepting; also between two stages).
 * "Start RM now" opens V7, where the start date (SOP) is picked (decided 22 Dec).
 */
export function ReadyStageCard({ stage, previous, onStart }: { stage: Stage; previous?: Stage; onStart: () => void }) {
  const first = stage.position === 1;
  return (
    <Card tone="blue" style={{ gap: space.md }}>
      <View style={styles.cardTop}>
        <Text style={styles.kicker}>{first ? 'First stage' : 'Next stage'} · {stage.position} of {STAGE_COUNT}</Text>
        <Tag label="Not started" tone="grey" />
      </View>
      <Text style={styles.stageName}>{stage.name}</Text>
      <Text style={[text.body, { color: colors.mutedDark, fontSize: 15, lineHeight: 22 }]}>
        {first
          ? 'Start it when you begin with the raw material. You confirm the start date (SOP) on the next screen – no planned dates needed.'
          : `${previous?.name ?? 'The previous stage'} is completed${previous?.endDate ? ` (${formatDate(previous.endDate)})` : ''}. Start ${stage.name} when the work begins.`}
      </Text>
      <Button label={`Start ${shortStageName(stage.name)} now`} onPress={onStart} />
    </Card>
  );
}

/** "🔒 Up next: Fitting (6 of 13) – Can be started once Bending is completed." → V4. `compact` = V3f "Then: …" line. */
export function UpNextCard({ stage, after, onPress, compact }: { stage: Stage; after: Stage; onPress?: () => void; compact?: boolean }) {
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress}
      style={({ pressed }) => [styles.upNext, pressed && { opacity: 0.8 }]}>
      <View style={{ paddingTop: 3 }}><LockIcon /></View>
      {compact ? (
        <Text style={[text.bodySmall, { flex: 1, color: colors.muted, fontSize: 14 }]}>
          Then: {stage.name} ({stage.position} of {STAGE_COUNT}) – can be started once {after.name} is completed.
        </Text>
      ) : (
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.title, { fontSize: 16 }]}>Up next: {stage.name} ({stage.position} of {STAGE_COUNT})</Text>
          <Text style={[text.bodySmall, { color: colors.muted, fontSize: 14 }]}>Can be started once {after.name} is completed.</Text>
        </View>
      )}
      {onPress && !compact ? <Chevron /> : null}
    </Pressable>
  );
}

/**
 * Attention box on the job screen, same tag + text as the V2 row (added 22 Dec for AT RISK – no own design):
 * tinted box, colored stripe left, solid tag, headline in the tone color, grey explanation.
 */
export function AttentionBanner({ tone, tag, headline, explanation }: { tone: Tone; tag: string; headline: string; explanation: string }) {
  const t = tones[tone];
  return (
    <View testID={`attention-banner-${tone}`} style={[styles.banner, { backgroundColor: t.bgLight, borderColor: t.bg }]}>
      <View style={[styles.bannerStripe, { backgroundColor: t.strong }]} />
      <Tag label={tag} tone={tone} variant="solid" />
      <Text style={[text.title, { color: t.text }]}>{headline}</Text>
      <Text style={[text.bodySmall, { color: colors.mutedDark, lineHeight: 19 }]}>{explanation}</Text>
    </View>
  );
}

/** Job not accepted yet (no own design): explanation + Accept job. */
export function AcceptJobCard({ dispatchText, onAccept, accepting }: { dispatchText: string; onAccept: () => void; accepting?: boolean }) {
  return (
    <Card tone="blue" style={{ gap: space.md }}>
      <Tag label="Accept today" tone="blue" variant="solid" />
      <Text style={styles.stageName}>New job</Text>
      <Text style={[text.body, { color: colors.mutedDark, fontSize: 15, lineHeight: 22 }]}>
        Accept the job to start working on it. Dispatch {dispatchText}. The purchase team sees it when you accept.
      </Text>
      <Button label="Accept job" onPress={onAccept} loading={accepting} />
    </Card>
  );
}

/** Job dispatched (no own design): all stages green, "Dispatched <date>", no actions. */
export function JobCompletedCard({ dispatchedText, delayText }: { dispatchedText: string; delayText: string }) {
  return (
    <Card tone="green" style={{ gap: space.sm }}>
      <Text style={[styles.kicker, { color: tones.green.text }]}>Job completed</Text>
      <Text style={styles.stageName}>Dispatched {dispatchedText}</Text>
      <Text style={[text.body, { color: colors.mutedDark }]}>{delayText}. All {STAGE_COUNT} stages are completed – nothing left to do.</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  kicker: { fontSize: 13, fontFamily: font.bold, color: tones.blue.strong, textTransform: 'uppercase', letterSpacing: 0.3 },
  stageName: { fontSize: 26, fontFamily: font.bold, color: colors.ink },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kvLabel: { fontSize: 15, fontFamily: font.regular, color: colors.muted },
  kvValue: { fontSize: 17, fontFamily: font.bold, color: colors.ink },
  banner: { borderWidth: 1, borderRadius: radius.card, paddingVertical: 14, paddingLeft: space.lg + 5, paddingRight: space.lg, gap: 6, overflow: 'hidden' },
  bannerStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  upNext: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, padding: space.lg },
});
