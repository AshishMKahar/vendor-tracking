/**
 * Proof capture UI (camera only), plain props – the screen passes the hook state (useProofCapture).
 * ProofTiles: thumbnail + dashed "Take photo" / "Record video" tiles + confirmation line. Used by V5 and V11
 * (the big dark "Camera – live capture only" area of the V11 design was dropped on 22 Dec – too big, unclear).
 */
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { MAX_VIDEO_SECONDS, Media, ProofFile, proofCapturedText } from '@/data';
import { LinkText } from './components';
import { MediaThumb } from './StageCards';
import { colors, font, radius, space, text, tones } from './theme';

/** ProofFile → Media shape for the thumbnail. */
function asMedia(proof: ProofFile): Media {
  return { id: 'captured', url: proof.uri, kind: proof.kind, takenAt: proof.takenAt };
}

function CameraIcon({ color }: { color: string }) {
  return (
    <View style={{ width: 26, height: 20, borderWidth: 2, borderColor: color, borderRadius: 5, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: color }} />
    </View>
  );
}

function VideoIcon({ color }: { color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
      <View style={{ width: 19, height: 16, borderWidth: 2, borderColor: color, borderRadius: 4 }} />
      <View style={{ width: 0, height: 0, borderTopWidth: 6, borderBottomWidth: 6, borderRightWidth: 7, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderRightColor: color }} />
    </View>
  );
}

function Tile({ label, icon, onPress, disabled }: { label: string; icon: React.ReactNode; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled}
      style={({ pressed }) => [styles.tile, (pressed || disabled) && { opacity: 0.6 }]}>
      {icon}
      <Text style={styles.tileText}>{label}</Text>
    </Pressable>
  );
}

/** V5 "Proof – photo or video required"; also V11 (decided 22 Dec: replaces the big dark camera area). */
export function ProofTiles({ proof, busy, onTakePhoto, onRecordVideo, title = 'Proof – photo or video required' }: {
  proof: ProofFile | null; busy?: boolean; onTakePhoto: () => void; onRecordVideo: () => void; title?: string;
}) {
  return (
    <View style={{ gap: space.sm }}>
      <Text style={[text.title, { fontSize: 14 }]}>{title}</Text>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <View style={styles.thumbBox}>
          {busy ? <ActivityIndicator color={colors.blue} /> : <MediaThumb media={proof ? asMedia(proof) : undefined} size={96} />}
        </View>
        <Tile label="Take photo" icon={<CameraIcon color={colors.blue} />} onPress={onTakePhoto} disabled={busy} />
        <Tile label="Record video" icon={<VideoIcon color={colors.blue} />} onPress={onRecordVideo} disabled={busy} />
      </View>
      <Text style={[text.bodySmall, { color: proof ? tones.green.text : colors.muted }]}>
        {proof
          ? `${proofCapturedText(proof)}. Taking a new one replaces it.`
          : `Take one photo or record one video (max ${MAX_VIDEO_SECONDS} s) with the camera. Choosing from the gallery is not possible.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  thumbBox: { width: 96, height: 96, borderRadius: radius.md, backgroundColor: colors.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tile: {
    flex: 1, height: 96, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.blue,
    alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  tileText: { fontSize: 15, fontFamily: font.semibold, color: colors.blue },
});
