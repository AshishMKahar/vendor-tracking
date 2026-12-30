/**
 * Building blocks of the admin portal pages (design.md §3: C1, C1b, C2, C8).
 * Plain props, no data access – screens pass jobs, texts and callbacks.
 */
import { ReactNode, useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import {
  Modal, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput, useWindowDimensions, View, ViewStyle,
} from 'react-native';
import {
  AdminActionItem, computeHealth, dispatchDelayText, dispatchedOn, dispatchRelativeText, formatAlertTime, formatDateTime,
  formatShort, HIDE_OPTION_LABELS, HideOption, isJobCompleted, Job, LastVendorUpdate, LatestUpdateItem, adminStageText, todayISO,
} from '@/data';
import { Badge, LinkText, Tag } from './components';
import { MiniStages } from './stages';
import { colors, font, healthStyle, radius, space, text, Tone, tones } from './theme';
import { MODAL_ANIMATION } from './modalAnimation';

// =====================================================================================
// Cards
// =====================================================================================
/** White portal card with an optional title row ("Purchase orders  [List | Group by SO]   [search]"). */
export function PortalCard({ title, titleRight, children, style, padded = true, tone }: {
  title?: string; titleRight?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean;
  tone?: 'purple' | 'red';
}) {
  return (
    <View style={[styles.card, tone && { borderColor: tones[tone].strong, borderWidth: tone === 'red' ? 2 : 1 }, style]}>
      {title || titleRight ? (
        <View style={[styles.cardHead, !padded && { paddingHorizontal: space.lg, paddingTop: space.lg }]}>
          {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
          {titleRight}
        </View>
      ) : null}
      <View style={padded ? { gap: space.sm } : undefined}>{children}</View>
    </View>
  );
}

/** C5 KPI card: label, big value (optionally amber / red), grey note. */
export function StatCard({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: Tone | null }) {
  return (
    <View style={[styles.card, { flex: 1, minWidth: 200, gap: 6 }]} accessibilityLabel={`${label}: ${value}`}>
      <Text style={text.bodySmall}>{label}</Text>
      <Text style={{ fontFamily: font.semibold, fontSize: 28, color: tone ? tones[tone].text : colors.ink }}>{value}</Text>
      {note ? <Text style={text.meta}>{note}</Text> : null}
    </View>
  );
}

/**
 * Blue text link that works inside tables.
 *  - primary (default): the main action of a row, bold – "PO2627/03437" opens the PO
 *  - secondary: a jump to a related page, normal weight, underlined, with "↗" – SO and vendor in the PO tables
 *    and company fields (29 Dec: the PO is the main click, SO / vendor are visibly "just links")
 */
export function TableLink({ label, onPress, size = 15, accessibilityLabel, variant = 'primary' }: {
  label: string; onPress: () => void; size?: number; accessibilityLabel?: string; variant?: 'primary' | 'secondary';
}) {
  const secondary = variant === 'secondary';
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [{ alignSelf: 'flex-start' }, pressed && { opacity: 0.6 }]}>
      <Text style={secondary
        ? { color: colors.blue, fontFamily: font.regular, fontSize: size, textDecorationLine: 'underline' }
        : { color: colors.blue, fontFamily: font.semibold, fontSize: size }}>
        {secondary ? `${label} ↗` : label}
      </Text>
    </Pressable>
  );
}

/** Content width from which C2 / C8 put the side column next to the main column (else below it). */
export const SIDE_BY_SIDE_MIN = 1180;
export const SIDE_COLUMN_WIDTH = 300;

/** Main column + 300 px side column (C2, C8); stacked on narrow windows. */
export function TwoColumns({ main, side }: { main: ReactNode; side: ReactNode }) {
  const wide = useWindowDimensions().width >= SIDE_BY_SIDE_MIN;
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: 'flex-start', gap: 20 }}>
      <View style={[{ gap: 20 }, wide ? { flex: 1, minWidth: 0 } : { width: '100%' }]}>{main}</View>
      <View style={[{ gap: space.lg }, wide ? { width: SIDE_COLUMN_WIDTH } : { width: '100%' }]}>{side}</View>
    </View>
  );
}

// =====================================================================================
// Table
// =====================================================================================
export interface Column { key: string; label: string; flex: number }

/**
 * Simple table: grey header row, rows with a thin divider. Scrolls sideways when the window is narrower
 * than `minWidth` (portal on a small screen).
 */
export function Table({ columns, minWidth = 900, children, footer }: {
  columns: Column[]; minWidth?: number; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <View>
      <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }} showsHorizontalScrollIndicator={false}>
        <View style={{ flex: 1, minWidth }}>
          <View style={[styles.row, styles.headRow]}>
            {columns.map((c) => (
              <Text key={c.key} style={[styles.headCell, { flex: c.flex }]} numberOfLines={1}>{c.label}</Text>
            ))}
          </View>
          {children}
        </View>
      </ScrollView>
      {footer ? <View style={styles.tableFooter}>{footer}</View> : null}
    </View>
  );
}

/**
 * One table row; `cells` in the order of the columns. `tint` for indented child rows (C1b).
 * `needsAction`: red line on the left + light red background – the PO is in the "Needs your action" box (C1, C1b).
 */
export function TableRow({ columns, cells, tint, needsAction, isNew, testID, onPress }: {
  columns: Column[]; cells: ReactNode[]; tint?: boolean; needsAction?: boolean;
  /** blue marker: changed by the vendor since the team last opened the PO (C2 stage rows) */
  isNew?: boolean; testID?: string;
  /** click anywhere in the row = its main link. Extra for the mouse: the link in the row stays for keyboard + screen reader. */
  onPress?: () => void;
}) {
  const look: StyleProp<ViewStyle> = [styles.row, styles.bodyRow, tint && { backgroundColor: colors.bgLight }, isNew && styles.newMarked,
    needsAction && styles.actionMarked];
  const hint = needsAction ? 'Needs your action' : isNew ? 'New since the last review' : undefined;
  const content = (
    <>
      {columns.map((c, i) => (
        <View key={c.key} style={{ flex: c.flex, paddingRight: space.md, justifyContent: 'center' }}>
          {typeof cells[i] === 'string' ? <Text style={text.body} numberOfLines={2}>{cells[i]}</Text> : cells[i]}
        </View>
      ))}
    </>
  );
  if (!onPress) return <View testID={testID} accessibilityHint={hint} style={look}>{content}</View>;
  // no role: a link inside a link / button would be invalid HTML on web (bug report #4)
  return (
    <Pressable testID={testID} accessibilityHint={hint} focusable={false} accessible={false} onPress={onPress}
      style={(state) => [look, (state as { hovered?: boolean }).hovered && !needsAction && { backgroundColor: tones.blue.bgLight },
        state.pressed && { opacity: 0.8 }]}>
      {content}
    </Pressable>
  );
}

// =====================================================================================
// PO cells (C1 table, C1b child rows, C8 table)
// =====================================================================================
/** Mini stages + "Bending · 5/13" / "Not accepted yet" / "Dispatched 30 Nov". `caption` replaces the text (C1b child rows). */
export function StageCell({ job, caption }: { job: Job; caption?: string }) {
  const done = dispatchedOn(job);
  return (
    <View style={{ gap: 4, maxWidth: 170 }}>
      <MiniStages stages={job.stages} />
      <Text style={text.meta} numberOfLines={1}>
        {caption ?? (isJobCompleted(job) && done ? `Dispatched ${formatShort(done)}` : adminStageText(job))}
      </Text>
    </View>
  );
}

/** "18 Dec" + "in 10 days" / "1 day late" (red) / "today"; dispatched POs: actual date + "on time" / "2 days late". */
export function DispatchCell({ job, today = todayISO(), forecast }: {
  job: Job; today?: string; /** estimated date, only passed when it is a warning */ forecast?: string;
}) {
  if (isJobCompleted(job)) {
    const delay = dispatchDelayText(job);
    return (
      <View>
        <Text style={[text.title, { fontSize: 14 }]}>{formatShort(dispatchedOn(job) ?? job.dispatchDate)}</Text>
        {delay ? <Text style={[text.meta, delay !== 'on time' && { color: tones.red.text }]}>{delay}</Text> : null}
      </View>
    );
  }
  const late = computeHealth(job, today) === 'late';
  return (
    <View>
      <Text style={[text.title, { fontSize: 14 }]}>{formatShort(job.dispatchDate)}</Text>
      <Text style={[text.meta, late && { color: tones.red.text }]}>{dispatchRelativeText(job, today)}</Text>
      {forecast ? <Text style={[text.meta, { color: tones.amber.text }]}>forecast {formatShort(forecast)}</Text> : null}
    </View>
  );
}

/**
 * C1 "Last update": when + what the vendor last did ("Today 16:10" / "Progress photo · Bending"), "–" if nothing yet.
 * `unreviewed` adds the blue NEW marker (the team hasn't opened the PO since).
 */
export function LastUpdateCell({ update, unreviewed, today = todayISO() }: {
  update: LastVendorUpdate | null; unreviewed: boolean; today?: string;
}) {
  if (!update) return <Text style={text.meta}>–</Text>;
  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {unreviewed ? <NewPill label="Not reviewed yet" testID="new-marker" /> : null}
        <Text style={[text.body, { fontSize: 13, fontFamily: unreviewed ? font.semibold : font.regular }]}>
          {formatAlertTime(update.at, today)}
        </Text>
      </View>
      <Text style={text.meta} numberOfLines={2}>{update.text}</Text>
    </View>
  );
}

/** Small blue "NEW" pill: a vendor update nobody on the team has opened yet (C1 last update, C2 highlights). */
export function NewPill({ label = 'New since the last review', testID }: { label?: string; testID?: string }) {
  return (
    <View style={styles.newPill} accessibilityLabel={label} testID={testID}>
      <Text style={styles.newPillText}>NEW</Text>
    </View>
  );
}

/** Health badge + purple "Date request" badge while a request is pending. */
export function StatusBadges({ job, today = todayISO(), requestLabel = 'Date request' }: { job: Job; today?: string; requestLabel?: string }) {
  const h = healthStyle[computeHealth(job, today)];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      <Badge label={h.label} tone={h.tone} />
      {job.pendingDateRequest ? <Badge label={requestLabel} tone="purple" /> : null}
    </View>
  );
}

/** Green progress bar + "67%" (C1b SO rows). */
export function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }} accessibilityLabel={`${pct}% done`}>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${pct}%` }]} />
      </View>
      <Text style={[text.meta, { width: 36 }]}>{pct}%</Text>
    </View>
  );
}

// =====================================================================================
// Needs your action
// =====================================================================================
/** Vendor-update lines shown before "+ n more". UI choice, not a business rule. */
export const LATEST_UPDATES_SHOWN = 5;

/** "New from vendors" part of the C1 box (29 Dec): the unreviewed updates + "Mark all as seen" / "+ n more". */
export interface VendorUpdatesProps {
  items: LatestUpdateItem[]; onShowMore?: () => void; onMarkAllSeen?: () => void; marking?: boolean; today?: string;
}

/**
 * C1 "Needs your action" box: red 2 px border, light red header with count + "– only the purchase team can do this",
 * one row per item: tag, PO link + "Vendor · SO", description, buttons from `renderActions`.
 * With `onHide`: per row "Hide 1 h" · "Until tomorrow" (29 Dec, only for me); hidden items are listed below the box
 * ("2 hidden for now · Show") with "Show again".
 * With `updates` (29 Dec, ONE card instead of two boxes): a second part "New from vendors" under the action rows –
 * one short line per PO with an unreviewed vendor update. Only updates, no actions → the same card in blue.
 */
export function NeedsActionBox({ items, onOpenPo, renderActions, hiddenItems = [], onHide, onUnhide, hiddenUntil, updates }: {
  items: AdminActionItem[]; onOpenPo: (jobId: string) => void; renderActions: (item: AdminActionItem) => ReactNode;
  hiddenItems?: AdminActionItem[]; onHide?: (item: AdminActionItem, option: HideOption) => void;
  onUnhide?: (item: AdminActionItem) => void; hiddenUntil?: (item: AdminActionItem) => string | undefined;
  updates?: VendorUpdatesProps;
}) {
  const [showHidden, setShowHidden] = useState(false);
  const hasActions = items.length > 0;
  const updateCount = updates?.items.length ?? 0;
  const newText = `${updateCount} new from vendors`;
  return (
    <View style={{ gap: space.sm }}>
      {hasActions || updateCount > 0 ? (
        <View style={[styles.actionBox, !hasActions && styles.updatesOnlyBox]} testID="needs-action-box">
          {hasActions ? (
            <View style={styles.actionHead}>
              <View style={styles.redCount}><Text style={styles.redCountText}>{items.length}</Text></View>
              <Text style={[text.cardTitle, { color: tones.red.text, fontSize: 17 }]}>Needs your action</Text>
              <Text style={text.bodySmall}>– only the purchase team can do this</Text>
              {updateCount > 0 ? <Text style={[text.bodySmall, { color: tones.blue.text, fontFamily: font.semibold }]}>· {newText}</Text> : null}
            </View>
          ) : (
            <View style={[styles.actionHead, { backgroundColor: tones.blue.bgLight }]}>
              <View style={styles.blueCount}><Text style={styles.redCountText}>{updateCount}</Text></View>
              <Text style={[text.cardTitle, { color: tones.blue.text, fontSize: 17 }]}>New from vendors</Text>
              <Text style={text.bodySmall}>– nothing needs your action right now</Text>
              <View style={{ flex: 1 }} />
              <MarkAllSeen updates={updates!} />
            </View>
          )}
          {items.map((item, i) => (
            <View key={item.job.id} testID={`action-${item.kind}`} style={[styles.actionRow, i > 0 && styles.actionRowDivider]}>
              <View style={{ width: 120 }}><Tag label={item.label} tone={item.tone} /></View>
              <View style={{ width: 170, gap: 2 }}>
                <TableLink label={item.job.poNumber} onPress={() => onOpenPo(item.job.id)} />
                <Text style={text.meta}>{item.job.vendorName} · {item.job.salesOrder.soNumber}</Text>
              </View>
              <Text style={[text.body, { flex: 1, minWidth: 200 }]}>{item.text}</Text>
              <View style={{ gap: 6, alignItems: 'flex-end' }}>
                <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>{renderActions(item)}</View>
                {onHide ? (
                  <View style={{ flexDirection: 'row', gap: space.md }} testID={`hide-${item.job.poNumber}`}>
                    {(['1h', 'tomorrow'] as HideOption[]).map((o) => (
                      <Pressable key={o} accessibilityRole="button" accessibilityLabel={`${HIDE_OPTION_LABELS[o]}: ${item.job.poNumber}`}
                        onPress={() => onHide(item, o)} hitSlop={6}>
                        <Text style={[text.meta, { textDecorationLine: 'underline' }]}>{HIDE_OPTION_LABELS[o]}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          ))}
          {updateCount > 0 ? <VendorUpdateRows updates={updates!} onOpenPo={onOpenPo} withHead={hasActions} /> : null}
        </View>
      ) : null}
      {hiddenItems.length > 0 ? (
        <View style={styles.hiddenBox} testID="hidden-actions">
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showHidden }} onPress={() => setShowHidden((v) => !v)}>
            <Text style={text.bodySmall}>
              {`${hiddenItems.length} hidden for now (only for you) · `}
              <Text style={{ color: colors.blue, fontFamily: font.semibold }}>{showHidden ? 'Hide list' : 'Show'}</Text>
            </Text>
          </Pressable>
          {showHidden ? hiddenItems.map((item) => {
            const until = hiddenUntil?.(item);
            return (
              <View key={item.job.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' }}
                testID={`hidden-${item.job.poNumber}`}>
                <Tag label={item.label} tone={item.tone} />
                <TableLink label={item.job.poNumber} size={14} onPress={() => onOpenPo(item.job.id)} />
                <Text style={[text.meta, { flex: 1 }]}>{until ? `back ${formatDateTime(until)}` : ''}</Text>
                {onUnhide ? <LinkText label="Show again" onPress={() => onUnhide(item)} /> : null}
              </View>
            );
          }) : null}
        </View>
      ) : null}
    </View>
  );
}

function MarkAllSeen({ updates }: { updates: VendorUpdatesProps }) {
  if (!updates.onMarkAllSeen) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Mark all as seen" disabled={updates.marking}
      onPress={updates.onMarkAllSeen} hitSlop={6}>
      <Text style={[text.bodySmall, { color: colors.blue, fontFamily: font.semibold }]}>
        {updates.marking ? 'Marking…' : 'Mark all as seen'}
      </Text>
    </Pressable>
  );
}

/** One short line per PO: NEW pill, PO link, vendor, what happened, when. Max 5, then "+ n more". */
function VendorUpdateRows({ updates, onOpenPo, withHead }: { updates: VendorUpdatesProps; onOpenPo: (jobId: string) => void; withHead: boolean }) {
  const shown = updates.items.slice(0, LATEST_UPDATES_SHOWN);
  const more = updates.items.length - shown.length;
  return (
    <View testID="vendor-updates">
      {withHead ? (
        <View style={styles.updatesHead}>
          <Text style={[text.tag, { color: tones.blue.text }]}>NEW FROM VENDORS · {updates.items.length}</Text>
          <Text style={text.meta}>– not opened by the team yet</Text>
          <View style={{ flex: 1 }} />
          <MarkAllSeen updates={updates} />
        </View>
      ) : null}
      {shown.map(({ job, update }, i) => (
        <View key={job.id} testID={`update-${job.poNumber}`} style={[styles.updateRow, (i > 0 || !withHead) && styles.actionRowDivider]}>
          <NewPill label="Not reviewed yet" />
          <View style={{ width: 150 }}><TableLink label={job.poNumber} size={14} onPress={() => onOpenPo(job.id)} /></View>
          <Text style={[text.bodySmall, { width: 150 }]} numberOfLines={1}>{job.vendorName}</Text>
          <Text style={[text.body, { flex: 1, minWidth: 180 }]} numberOfLines={1}>{update.text}</Text>
          <Text style={text.meta}>{formatAlertTime(update.at, updates.today ?? todayISO())}</Text>
        </View>
      ))}
      {more > 0 ? (
        <View style={[styles.updateRow, styles.actionRowDivider]}>
          {updates.onShowMore ? (
            <LinkText label={`+ ${more} more · show all not reviewed`} onPress={updates.onShowMore} />
          ) : <Text style={text.meta}>+ {more} more</Text>}
        </View>
      ) : null}
    </View>
  );
}

/** C2 banner frame: "NEEDS YOUR ACTION", content left, buttons right. */
export function ActionBanner({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  return (
    <View style={[styles.actionBox, styles.banner]} testID="action-banner">
      <View style={{ flex: 1, minWidth: 280, gap: 6 }}>
        <Text style={[text.tag, { color: tones.red.text }]}>NEEDS YOUR ACTION</Text>
        {children}
      </View>
      <View style={{ flexDirection: 'row', gap: space.md, flexWrap: 'wrap' }}>{actions}</View>
    </View>
  );
}

/** C8 side card "NEEDS YOUR ACTION · 2": stacked items (tag, "PO – text", buttons). */
export function NeedsActionSide({ items, renderActions }: { items: AdminActionItem[]; renderActions: (item: AdminActionItem) => ReactNode }) {
  return (
    <View style={[styles.card, { borderColor: tones.red.strong, borderWidth: 2, gap: space.md }]} testID="needs-action-side">
      <Text style={[text.tag, { color: tones.red.text }]}>NEEDS YOUR ACTION · {items.length}</Text>
      {items.length === 0 ? <Text style={text.bodySmall}>Nothing to do in this sales order.</Text> : null}
      {items.map((item) => (
        <View key={item.job.id} style={{ gap: 6 }} testID={`action-${item.kind}`}>
          <Tag label={item.label} tone={item.tone} />
          <Text style={text.body}>{item.job.poNumber} – {item.text}</Text>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>{renderActions(item)}</View>
        </View>
      ))}
    </View>
  );
}

// =====================================================================================
// Inputs and dialogs
// =====================================================================================
/** "⌕ Search PO or SO number" */
export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <View style={styles.search}>
      <Text style={{ color: colors.muted, fontSize: 14 }}>⌕</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.muted}
        accessibilityLabel={placeholder} style={styles.searchInput} autoCapitalize="none" autoCorrect={false} />
    </View>
  );
}

/** Small centered dialog (reject comment, escalate, call vendor). */
export function Dialog({ visible, title, children, onClose, maxWidth, keepOpen }: {
  visible: boolean; title: string; children: ReactNode; onClose: () => void; maxWidth?: number;
  /** typed text would be lost: a click outside does nothing */
  keepOpen?: boolean;
}) {
  return (
    <Modal visible={visible} transparent animationType={MODAL_ANIMATION} onRequestClose={onClose} aria-label={title}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" enabled={Platform.OS !== 'web'}>
      <Pressable style={styles.backdrop} onPress={keepOpen ? undefined : onClose} accessibilityLabel="Close dialog">
        {/* inner Pressable swallows taps so clicks inside don't close the dialog */}
        <Pressable style={[styles.dialog, maxWidth ? { maxWidth } : null]} onPress={() => {}} accessibilityRole="none">
          <Text style={text.cardTitle}>{title}</Text>
          {children}
        </Pressable>
      </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Large dialog for whole flows (C1 "+ Add POs", "Export Excel"): title + close ✕, optional tabs / text under the
 * title, a scrolling body and a fixed footer row (buttons). At most 90% of the window height.
 */
export function LargeDialog({ visible, title, subtitle, head, children, footer, onClose, maxWidth = 920, testID }: {
  visible: boolean; title: string; subtitle?: string; head?: ReactNode; children: ReactNode; footer?: ReactNode;
  onClose: () => void; maxWidth?: number; testID?: string;
}) {
  const { height } = useWindowDimensions();
  return (
    <Modal visible={visible} transparent animationType={MODAL_ANIMATION} onRequestClose={onClose} aria-label={title}>
      <View style={styles.backdrop}>
        <View style={[styles.largeDialog, { maxWidth, maxHeight: Math.round(height * 0.9) }]} testID={testID}>
          <View style={styles.largeHead}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={text.cardTitle}>{title}</Text>
                {subtitle ? <Text style={text.meta}>{subtitle}</Text> : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close dialog" hitSlop={10} onPress={onClose}>
                <Text style={{ fontSize: 18, color: colors.muted }}>✕</Text>
              </Pressable>
            </View>
            {head}
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: space.xl, gap: space.md }}>
            {children}
          </ScrollView>
          {footer ? <View style={styles.largeFoot}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, padding: space.lg, gap: space.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md },
  cardTitle: { fontFamily: font.semibold, fontSize: 17, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg },
  headRow: { backgroundColor: colors.bgLight, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.lineLight },
  headCell: { fontFamily: font.medium, fontSize: 13, color: colors.mutedDark, paddingRight: space.md },
  bodyRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.lineLight, minHeight: 56 },
  // 4 px red line; padding reduced by the same amount so the columns stay aligned with the other rows
  actionMarked: { borderLeftWidth: 4, borderLeftColor: tones.red.strong, paddingLeft: space.lg - 4, backgroundColor: tones.red.bgLight },
  tableFooter: { paddingHorizontal: space.lg, paddingVertical: space.md },
  newMarked: { borderLeftWidth: 4, borderLeftColor: tones.blue.strong, paddingLeft: space.lg - 4, backgroundColor: tones.blue.bgLight },
  newPill: { backgroundColor: tones.blue.strong, borderRadius: radius.tag, paddingHorizontal: 5, paddingVertical: 1 },
  newPillText: { color: colors.white, fontFamily: font.bold, fontSize: 10, letterSpacing: 0.3 },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.lineLight, overflow: 'hidden', maxWidth: 150 },
  barFill: { height: 6, borderRadius: 3, backgroundColor: tones.green.strong },
  hiddenBox: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.card, backgroundColor: colors.bgLight },
  actionBox: { backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 2, borderColor: tones.red.strong, overflow: 'hidden' },
  actionHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm, backgroundColor: tones.red.bgLight, paddingHorizontal: space.lg, paddingVertical: 12 },
  redCount: { minWidth: 26, height: 26, borderRadius: 13, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  redCountText: { color: colors.white, fontFamily: font.bold, fontSize: 13 },
  actionRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 12 },
  actionRowDivider: { borderTopWidth: 1, borderTopColor: colors.lineLight },
  updatesOnlyBox: { borderColor: tones.blue.strong, borderWidth: 1 },
  // thin section head inside the red card: light blue band with a line above
  updatesHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm, backgroundColor: tones.blue.bgLight, paddingHorizontal: space.lg, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.lineLight },
  blueCount: { minWidth: 26, height: 26, borderRadius: 13, backgroundColor: tones.blue.strong, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  updateRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 10 },
  banner: { backgroundColor: tones.red.bgLight, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.lg, padding: space.lg },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md,
    paddingHorizontal: 10, minWidth: 220, flexGrow: 1, maxWidth: 280, backgroundColor: colors.white,
  },
  searchInput: { flex: 1, paddingVertical: 8, fontSize: 14, fontFamily: font.regular, color: colors.ink },
  largeDialog: { backgroundColor: colors.white, borderRadius: radius.card, width: '100%', alignSelf: 'center', overflow: 'hidden' },
  largeHead: { paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.md, gap: space.md, borderBottomWidth: 1, borderBottomColor: colors.lineLight },
  largeFoot: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: space.md,
    paddingHorizontal: space.xl, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.lineLight,
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(17,24,39,0.4)', justifyContent: 'center', padding: space.xl },
  dialog: { backgroundColor: colors.white, borderRadius: radius.card, padding: space.xl, gap: space.md, maxWidth: 460, width: '100%', alignSelf: 'center' },
});
