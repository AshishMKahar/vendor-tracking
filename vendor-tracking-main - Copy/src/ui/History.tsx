/**
 * C2 timeline (Phase 7b): side panel "Timeline" = Upcoming (dispatch date, 5-day rule, planned reminders) · Now ·
 * the latest history entries; "Show all" opens the full history with filter chips in a wide dialog.
 * Plain props – the screen passes the items from `poHistory` / `upcomingItems` and which ones are NEW.
 */
import { useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import {
  daysBetween, formatShort, HistoryActor, HistoryFilter, historyCounts, HistoryItem, HistoryKind, historyTimeText,
  matchesHistoryFilter, pluralDays, todayISO, UpcomingItem,
} from '@/data';
import { Badge, EmptyState } from './components';
import { Chip, FilterChips } from './FilterChips';
import { MediaPreviewDialog, ProofItem } from './PoDetail';
import { Dialog, NewPill, PortalCard } from './portal';
import { MediaThumb } from './StageCards';
import { colors, font, radius, space, text, Tone, tones } from './theme';

/** Dot color + symbol per kind (colors as in design.md: green done, blue running, purple date request, amber/red problem). */
export const HISTORY_STYLE: Record<HistoryKind, { tone: Tone; symbol: string }> = {
  created: { tone: 'grey', symbol: '+' },
  accepted: { tone: 'blue', symbol: '✓' },
  stage_started: { tone: 'blue', symbol: '▶' },
  stage_completed: { tone: 'green', symbol: '✓' },
  photo: { tone: 'green', symbol: '◉' },
  date_requested: { tone: 'purple', symbol: '⇄' },
  date_withdrawn: { tone: 'purple', symbol: '↩' },
  date_approved: { tone: 'purple', symbol: '✓' },
  date_rejected: { tone: 'purple', symbol: '✕' },
  reminder: { tone: 'grey', symbol: '🔔' },
  late: { tone: 'red', symbol: '!' },
  at_risk: { tone: 'amber', symbol: '!' },
  escalated: { tone: 'red', symbol: '↑' },
};

const ACTOR_LABEL: Record<HistoryActor, string> = { vendor: 'Vendor', team: 'Purchase team', system: 'System' };

/** History entries shown in the side panel before "Show all" (decided 23 Dec). */
export const SIDE_HISTORY_LIMIT = 8;

/** Width of the time column in the full (wide) timeline. */
const TIME_WIDTH = 104;

// =====================================================================================
// Side panel
// =====================================================================================
export function TimelinePanel({ title, history, upcoming, newIds, today = todayISO() }: {
  title: string; history: HistoryItem[]; upcoming: UpcomingItem[]; newIds?: Set<string>; today?: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const { height } = useWindowDimensions();
  return (
    <PortalCard title="Timeline">
      {upcoming.length > 0 ? (
        <View style={{ gap: space.sm }} testID="upcoming">
          <Text style={styles.section}>UPCOMING</Text>
          {upcoming.map((u) => <UpcomingRow key={u.id} item={u} today={today} />)}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }} testID="now-line">
        <View style={{ height: 2, width: 12, backgroundColor: tones.blue.strong }} />
        <Text style={[text.tag, { color: tones.blue.text }]}>NOW · {formatShort(today)}</Text>
        <View style={{ height: 2, flex: 1, backgroundColor: tones.blue.strong }} />
      </View>
      <HistoryTimeline items={history} newIds={newIds} today={today} compact limit={SIDE_HISTORY_LIMIT} filters={false} />
      <Pressable accessibilityRole="button" onPress={() => setShowAll(true)} style={{ alignSelf: 'flex-start' }}>
        <Text style={text.link}>
          {history.length > SIDE_HISTORY_LIMIT ? `Show all ${history.length} entries & filters →` : 'Open with filters →'}
        </Text>
      </Pressable>
      <Dialog visible={showAll} title={title} onClose={() => setShowAll(false)} maxWidth={820}>
        <ScrollView style={{ maxHeight: Math.max(320, height * 0.7) }}>
          <HistoryTimeline items={history} newIds={newIds} today={today} />
        </ScrollView>
        <Pressable accessibilityRole="button" onPress={() => setShowAll(false)} style={{ alignSelf: 'flex-end', paddingVertical: 6 }}>
          <Text style={text.link}>Close</Text>
        </Pressable>
      </Dialog>
    </PortalCard>
  );
}

function upcomingBadge(u: UpcomingItem, today: string): { label: string; tone: Tone } {
  switch (u.state) {
    case 'planned': return { label: 'Planned', tone: 'blue' };
    case 'reached': return { label: 'Reached ✓', tone: 'green' };
    case 'open': return { label: 'Open', tone: 'grey' };
    case 'missed': return { label: 'Missed', tone: 'red' };
    case 'late': return { label: 'Late', tone: 'red' };
    case 'due': {
      const n = daysBetween(today, u.date);
      return { label: n === 0 ? 'Today' : `in ${pluralDays(n)}`, tone: 'grey' };
    }
  }
}

/** Upcoming row: hollow dot, date, title, state badge. */
function UpcomingRow({ item, today }: { item: UpcomingItem; today: string }) {
  const badge = upcomingBadge(item, today);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }} testID={`upcoming-${item.id}`}>
      <View style={{ width: 20, alignItems: 'center' }}>
        <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderStyle: 'dashed', borderColor: tones[badge.tone].strong,
          backgroundColor: colors.white }} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={text.meta}>{formatShort(item.date)}</Text>
        <Text style={[text.bodySmall, { fontFamily: font.medium }]}>{item.title}</Text>
      </View>
      <Badge label={badge.label} tone={badge.tone} />
    </View>
  );
}

// =====================================================================================
// History list (compact in the side panel, full with filter chips in the dialog)
// =====================================================================================
export function HistoryTimeline({ items, newIds, today = todayISO(), compact = false, limit, filters = true }: {
  items: HistoryItem[]; newIds?: Set<string>; today?: string; compact?: boolean; limit?: number; filters?: boolean;
}) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [preview, setPreview] = useState<ProofItem | null>(null);
  const counts = historyCounts(items);
  const chips: Chip<HistoryFilter>[] = [
    { value: 'all', label: 'All', count: counts.all },
    { value: 'vendor', label: 'Vendor', count: counts.vendor, tone: 'blue' },
    { value: 'dates', label: 'Dates', count: counts.dates, tone: 'purple' },
    { value: 'team', label: 'Team & system', count: counts.team, tone: 'grey' },
  ];
  const filtered = filters ? items.filter((i) => matchesHistoryFilter(i, filter)) : items;
  const visible = limit ? filtered.slice(0, limit) : filtered;

  return (
    <View style={{ gap: space.md }} testID={compact ? 'history-compact' : 'history'}>
      {filters ? <FilterChips chips={chips} value={filter} onChange={setFilter} /> : null}
      {visible.length === 0 ? <EmptyState title="Nothing here yet" text={filters ? 'Try another filter.' : ''} /> : (
        <View>
          {visible.map((item, i) => (
            <HistoryRow key={item.id} item={item} today={today} last={i === visible.length - 1} compact={compact}
              isNew={!!newIds?.has(item.id)} onOpenMedia={setPreview} />
          ))}
        </View>
      )}
      <MediaPreviewDialog item={preview} onClose={() => setPreview(null)} />
    </View>
  );
}

function HistoryRow({ item, today, last, compact, isNew, onOpenMedia }: {
  item: HistoryItem; today: string; last: boolean; compact: boolean; isNew: boolean; onOpenMedia: (p: ProofItem) => void;
}) {
  const style = HISTORY_STYLE[item.kind];
  const t = tones[style.tone];
  const dot = compact ? 20 : 26;
  const time = historyTimeText(item, today);
  return (
    <View style={{ flexDirection: 'row', gap: compact ? space.sm : space.md }} testID={`history-${item.id}`}>
      {!compact ? <Text style={[text.meta, { width: TIME_WIDTH, textAlign: 'right', paddingTop: 3 }]}>{time}</Text> : null}
      {/* dot + line */}
      <View style={{ alignItems: 'center', width: dot }}>
        <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: t.bg, borderWidth: 2, borderColor: t.strong,
          alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: t.text, fontSize: compact ? 9 : 11, fontFamily: font.bold }}>{style.symbol}</Text>
        </View>
        {!last ? <View style={{ flex: 1, width: 2, backgroundColor: colors.line, minHeight: 10 }} /> : null}
      </View>
      {/* content */}
      <View style={[{ flex: 1, gap: 2, paddingBottom: compact ? space.md : space.lg },
        isNew && { backgroundColor: tones.blue.bgLight, borderRadius: radius.md, padding: space.sm, marginBottom: space.sm }]}>
        {compact ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {isNew ? <NewPill /> : null}
            <Text style={text.meta}>{time} · {ACTOR_LABEL[item.actor]}</Text>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {isNew && !compact ? <NewPill /> : null}
          <Text style={[compact ? text.bodySmall : text.body, { fontFamily: font.semibold }]}>{item.title}</Text>
          {!compact ? <Text style={[text.meta, { color: colors.muted }]}>· {ACTOR_LABEL[item.actor]}</Text> : null}
        </View>
        {item.detail ? <Text style={compact ? text.meta : text.bodySmall} numberOfLines={compact ? 2 : undefined}>{item.detail}</Text> : null}
        {item.comment ? (
          <Text style={[compact ? text.meta : text.bodySmall, { fontStyle: 'italic' }]} numberOfLines={compact ? 2 : undefined}>
            “{item.comment}”
          </Text>
        ) : null}
        {item.media?.length ? (
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
            {item.media.map((m) => (
              <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={`Open ${m.kind} of ${item.stageName ?? 'PO'}`}
                onPress={() => onOpenMedia({ media: m, stageName: item.stageName ?? 'PO', comment: item.comment })}>
                <MediaThumb media={m} size={compact ? 40 : 56} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = {
  section: [text.tag, { color: colors.muted, letterSpacing: 0.4 }],
} as const;
