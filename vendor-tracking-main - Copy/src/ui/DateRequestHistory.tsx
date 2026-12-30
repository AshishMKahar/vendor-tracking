/**
 * V8 / V8b: the vendor's earlier dispatch date requests for this PO with the purchase team's answers (29 Dec, test
 * feedback: a rejection must be visible where the vendor asks again). Newest first.
 */
import { StyleSheet, Text, View } from 'react-native';
import { DateRequest, dateRequestHistoryText, formatDateTime } from '@/data';
import { Tag } from './components';
import { colors, font, radius, space, text, Tone, tones } from './theme';

const STATUS: Record<DateRequest['status'], { label: string; tone: Tone }> = {
  pending: { label: 'WAITING', tone: 'purple' },
  approved: { label: 'APPROVED', tone: 'green' },
  rejected: { label: 'REJECTED', tone: 'red' },
  withdrawn: { label: 'WITHDRAWN', tone: 'grey' },
};

export function DateRequestHistory({ requests, title = 'Your earlier requests' }: { requests: DateRequest[]; title?: string }) {
  return (
    <View style={styles.card} testID="date-request-history">
      <Text style={styles.title}>{title}</Text>
      {requests.length === 0 ? <Text style={[text.bodySmall, { color: colors.muted }]}>None yet.</Text> : null}
      {requests.map((r, i) => {
        const s = STATUS[r.status];
        return (
          <View key={r.id} style={[styles.item, i > 0 && styles.divider]} testID={`history-${r.id}`}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
              <Tag label={s.label} tone={s.tone} variant={i === 0 && r.status === 'rejected' ? 'solid' : 'soft'} />
              {r.decidedAt ? <Text style={text.meta}>{r.status === 'withdrawn' ? 'Withdrawn' : 'Answered'} {formatDateTime(r.decidedAt)}</Text> : null}
            </View>
            <Text style={text.bodySmall}>{dateRequestHistoryText(r)}</Text>
            {r.comment ? <Text style={[text.bodySmall, { color: colors.muted }]}>Your comment: “{r.comment}”</Text> : null}
            {r.decisionComment ? (
              <Text style={[text.body, { color: r.status === 'rejected' ? tones.red.text : colors.ink }]}>
                <Text style={{ fontFamily: font.semibold }}>Purchase team: </Text>“{r.decisionComment}”
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.card, padding: space.lg, gap: space.sm, backgroundColor: colors.white },
  title: { fontSize: 13, fontFamily: font.semibold, color: colors.mutedDark, textTransform: 'uppercase', letterSpacing: 0.4 },
  item: { gap: 4 },
  divider: { borderTopWidth: 1, borderTopColor: colors.lineLight, paddingTop: space.sm },
});
