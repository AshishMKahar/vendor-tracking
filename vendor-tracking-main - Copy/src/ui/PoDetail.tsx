import { createElement } from 'react';
/**
 * Cards of the C2 PO detail page (design.md §3 C2) – plain props, no data access.
 * Layout since the 23 Dec Phase 7b review: action panel (incl. date request details) · compact company strip
 * (incl. other POs of the SO) · stages table · timeline side panel (src/ui/History.tsx).
 */
import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View, Platform } from 'react-native';
import {
  adminStageText, computeHealth, DateRequest, DecisionHint, dateRequestReasonLabel, daysBetween, formatDate, formatDateTime,
  formatShort, Job, JobDetail, Media, pluralDays, proofCaption, Stage, StageName, todayISO,
} from '@/data';
import { Badge, CheckIcon , Button } from './components';
import { Dialog, NewPill, PortalCard, Table, TableLink, TableRow, Column } from './portal';
import { isLoadableImageUrl, MediaThumb } from './StageCards';
import { colors, font, healthStyle, radius, space, text, Tone, tones } from './theme';

// ---------- Company fields (compact strip) ----------
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 1, marginRight: space.lg, marginBottom: 4 }}>
      <Text style={text.meta}>{label}</Text>
      {typeof children === 'string' ? <Text style={styles.fieldValue}>{children}</Text> : children}
    </View>
  );
}

/**
 * Yellow "Company fields" strip (data from "+ Add POs" / the Excel import; editing is not supported yet – 29 Dec): SO, supplier, contact, PO date,
 * part, qty, dispatch date, specifications – and one line with the other POs of the same SO.
 */
export function CompanyFieldsCard({ job, onOpenSo, onOpenVendor, otherJobs = [], onOpenPo, today = todayISO() }: {
  job: JobDetail; onOpenSo: () => void; onOpenVendor?: () => void; otherJobs?: Job[]; onOpenPo?: (id: string) => void; today?: string;
}) {
  const spec = job.specifications;
  const contact = [job.vendor.contactPerson, job.vendor.phone].filter(Boolean).join(' · ') || '—';
  const moved = job.dispatchDate !== job.originalDispatchDate;
  return (
    <View style={styles.company} testID="company-fields">
      <Text style={text.meta}>
        <Text style={{ fontFamily: font.semibold, color: colors.ink }}>Company fields</Text> · from “+ Add POs” or the Excel import · editing a PO is not supported yet
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Field label="SO"><TableLink variant="secondary" label={job.salesOrder.soNumber} size={14} onPress={onOpenSo} /></Field>
        <Field label="Supplier">
          {onOpenVendor ? <TableLink variant="secondary" label={job.vendor.name} size={14} onPress={onOpenVendor} /> : job.vendor.name}
        </Field>
        <Field label="Supplier contact">{contact}</Field>
        <Field label="PO date">{formatDate(job.poDate)}</Field>
        <Field label="Part ID">{job.part}</Field>
        <Field label="Qty">{String(job.quantity)}</Field>
        <Field label="Dispatch date">
          <Text style={styles.fieldValue}>{formatDate(job.dispatchDate)}</Text>
          {moved ? <Text style={text.meta}>originally {formatShort(job.originalDispatchDate)}</Text> : null}
        </Field>
        <Field label="Specifications">
          {spec?.fileUrl ? (
            <TableLink variant="secondary" label={spec.fileName ?? 'Specification file'} size={14} onPress={() => { void Linking.openURL(spec.fileUrl!); }} />
          ) : null}
          {spec?.text || !spec?.fileUrl ? <Text style={[styles.fieldValue, { maxWidth: 320 }]}>{spec?.text || '—'}</Text> : null}
        </Field>
      </View>
      <View style={styles.otherPos} testID="other-pos">
        <Text style={text.meta}>Other POs in {job.salesOrder.soNumber}:</Text>
        {otherJobs.length === 0 ? <Text style={text.meta}>none – this is the only PO of the sales order</Text> : otherJobs.map((j) => (
          <View key={j.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <TableLink label={j.poNumber} size={13} onPress={() => onOpenPo?.(j.id)} />
            <Text style={text.meta}>{adminStageText(j)} · {healthStyle[computeHealth(j, today)].label.toLowerCase()}</Text>
          </View>
        ))}
        <TableLink label="Open sales order →" size={13} onPress={onOpenSo} />
      </View>
    </View>
  );
}

// ---------- Process stages ----------
const STAGE_COLUMNS: Column[] = [
  { key: 'stage', label: 'Stage', flex: 1.6 },
  { key: 'sop', label: 'Started (SOP)', flex: 1 },
  { key: 'eop', label: 'Finished (EOP)', flex: 1 },
  { key: 'status', label: 'Status', flex: 1.2 },
  { key: 'proof', label: 'Proof', flex: 1.4 },
];

/** One photo / video with where it belongs – used by the stage rows, the gallery and the preview dialog. */
export interface ProofItem { media: Media; stageName: string; comment?: string }

/** All proof of a PO, newest first (job.updates is newest first). */
export function proofItems(job: JobDetail, stageId?: string): ProofItem[] {
  return job.updates
    .filter((u) => !stageId || u.stageId === stageId)
    .flatMap((u) => u.media.map((m) => ({ media: m, stageName: u.stageName, comment: u.comment })));
}

/** Thumbnails shown in a stage row before "+n" (UI choice). */
const STAGE_ROW_THUMBS = 3;

/** C2 stage row "Proof": small thumbnails of that stage's photos / videos; tap = large preview. */
export function StageProofCell({ items, onOpen, newMediaIds }: {
  items: ProofItem[]; onOpen: (item: ProofItem) => void; newMediaIds?: Set<string>;
}) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return <Text style={text.body}>—</Text>;
  const rest = items.length - STAGE_ROW_THUMBS;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
      {items.slice(0, all ? items.length : STAGE_ROW_THUMBS).map((p) => (
        <Pressable key={p.media.id} accessibilityRole="button" accessibilityLabel={`Open ${p.media.kind} of ${p.stageName}`}
          onPress={() => onOpen(p)}>
          <NewRing isNew={!!newMediaIds?.has(p.media.id)}><MediaThumb media={p.media} size={36} /></NewRing>
        </Pressable>
      ))}
      {rest > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel={all ? 'Show fewer' : `Show ${rest} more`} onPress={() => setAll(!all)} hitSlop={8}>
          <Text style={text.link}>{all ? 'Less' : `+${rest}`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Blue ring around a thumbnail that is new since the last review. */
function NewRing({ isNew, children }: { isNew: boolean; children: React.ReactNode }) {
  if (!isNew) return <>{children}</>;
  return (
    <View style={{ borderRadius: radius.md + 2, borderWidth: 2, borderColor: tones.blue.strong, padding: 1 }}
      accessibilityLabel="New since the last review">
      {children}
    </View>
  );
}

/** Next to "Approve / Reject": what helps to decide (forecast, sales order, vendor, earlier requests). */
export function DecisionHints({ hints }: { hints: DecisionHint[] }) {
  if (hints.length === 0) return null;
  return (
    <View style={{ gap: 6, marginTop: space.sm }} testID="decision-hints">
      <Text style={text.section}>GOOD TO KNOW BEFORE YOU DECIDE</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {hints.map((h) => (
          <View key={h.key} testID={`hint-${h.key}`} style={{ flexGrow: 1, flexBasis: 220, backgroundColor: colors.white, borderRadius: radius.md, borderWidth: 1,
            borderColor: colors.lineLight, borderLeftWidth: 4, borderLeftColor: tones[h.tone].strong, padding: space.md, gap: 2 }}>
            <Text style={[text.title, { fontSize: 14 }]}>{h.title}</Text>
            <Text style={text.bodySmall}>{h.text}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Large preview of one photo (videos / not loadable files: grey box) with stage, time, location and the vendor's comment. */
export function MediaPreviewDialog({ item, onClose }: { item: ProofItem | null; onClose: () => void }) {
  const m = item?.media;
  return (
    <Dialog visible={!!item} title={item ? `${item.stageName} – ${m?.kind === 'video' ? 'video' : 'photo'}` : ''} onClose={onClose}
      maxWidth={760}>
      {item && m ? (
        <View style={{ gap: space.sm }} testID="media-preview">
          {m.kind === 'photo' && isLoadableImageUrl(m.url) ? (
            <Image source={{ uri: m.url }} resizeMode="contain" accessibilityLabel={`Photo of ${item.stageName}`}
              style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.line }} />
          ) : m.kind === 'video' && /^(https?|blob|file|data):/.test(m.url) ? (
            <ProofVideo url={m.url} />
          ) : (
            <View style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.line,
              alignItems: 'center', justifyContent: 'center' }}>
              <Text style={[text.bodySmall, { color: colors.muted }]}>
                No preview for this file
              </Text>
            </View>
          )}
          <Text style={text.meta}>{proofCaption(item.stageName, m)}</Text>
          {item.comment ? <Text style={text.body}>“{item.comment}”</Text> : null}
          <Pressable accessibilityRole="button" onPress={onClose} style={{ alignSelf: 'flex-end', paddingVertical: 6 }}>
            <Text style={text.link}>Close</Text>
          </Pressable>
        </View>
      ) : null}
    </Dialog>
  );
}

/** The browser plays the video in the page; on a phone it opens in the system player. */
function ProofVideo({ url }: { url: string }) {
  if (Platform.OS === 'web') {
    return createElement('video', { src: url, controls: true, playsInline: true, style: { width: '100%', maxHeight: 420, background: '#000' } });
  }
  return <Button label="Play video" variant="secondary" onPress={() => { void Linking.openURL(url); }} />;
}

function StageStatusCell({ stage }: { stage: Stage }) {
  if (stage.status === 'completed') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <CheckIcon size={16} />
        <Text style={[text.body, { color: tones.green.text, fontFamily: font.medium }]}>Completed</Text>
      </View>
    );
  }
  return stage.status === 'in_progress' ? <Badge label="In progress" tone="blue" /> : <Badge label="Not started" tone="grey" />;
}

/** "Process stages – all 13, filled by the vendor app (read-only here)". */
export function ProcessStagesTable({ job, newStages, newMediaIds }: {
  job: JobDetail;
  /** stages the vendor changed since the team last opened the PO → blue row + NEW */
  newStages?: Set<StageName>; newMediaIds?: Set<string>;
}) {
  const [preview, setPreview] = useState<ProofItem | null>(null);
  return (
    <PortalCard padded={false} title="Process stages – all 13, filled by the vendor app (read-only here)">
      <Table columns={STAGE_COLUMNS} minWidth={600}
        footer={<Text style={text.meta}>
          Every PO runs through all 13 stages in this order. There are no planned dates per stage: SOP is set when the vendor
          starts a stage, EOP when the vendor completes it with a photo or video.
        </Text>}>
        {job.stages.map((s) => (
          <TableRow key={s.id} columns={STAGE_COLUMNS} testID={`stage-row-${s.position}`} isNew={newStages?.has(s.name)} cells={[
            <View key="n" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Text style={[text.body, { fontFamily: font.medium }]}>{s.name}</Text>
              {newStages?.has(s.name) ? <NewPill /> : null}
            </View>,
            s.startDate ? formatShort(s.startDate) : '—',
            s.endDate ? formatShort(s.endDate) : '—',
            <StageStatusCell key="st" stage={s} />,
            <StageProofCell key="proof" items={proofItems(job, s.id)} onOpen={setPreview} newMediaIds={newMediaIds} />,
          ]} />
        ))}
      </Table>
      <MediaPreviewDialog item={preview} onClose={() => setPreview(null)} />
    </PortalCard>
  );
}

// ---------- Date request details (inside the "Needs your action" panel) ----------
/** Label left, value right – one fact per line. */
function KeyValue({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      <Text style={[text.meta, { width: 64, paddingTop: 1 }]}>{label}</Text>
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <Text style={text.body}>{children}</Text> : children}</View>
    </View>
  );
}

/** The vendor's own words: grey box with a colored line on the left. */
function Quote({ children, tone = 'purple' }: { children: string; tone?: Tone }) {
  return (
    <View style={{ borderLeftWidth: 3, borderLeftColor: tones[tone].strong, backgroundColor: colors.bgLight,
      paddingVertical: 6, paddingHorizontal: 10, borderRadius: 4 }}>
      <Text style={[text.bodySmall, { fontStyle: 'italic' }]}>“{children}”</Text>
    </View>
  );
}

/** "+3 days" / "−2 days" between the current and the requested dispatch date. */
export function dateShiftText(from: string, to: string): string {
  const diff = daysBetween(from, to);
  return `${diff > 0 ? '+' : '−'}${pluralDays(Math.abs(diff))}`;
}

/**
 * Pending date request in the C2 action panel: "Now 18 Dec → Requested 21 Dec  +3 days", Asked / Reason / Comment,
 * "Until you decide, 18 Dec stays valid." Earlier requests are in the timeline ("Dates").
 */
export function DateRequestDetails({ request: r }: { request: DateRequest }) {
  return (
    <View style={{ gap: space.md }} testID="pending-request">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
        <View style={styles.dateBox}>
          <Text style={text.meta}>Now</Text>
          <Text style={[text.title, { fontSize: 17 }]}>{formatShort(r.currentDate)}</Text>
        </View>
        <Text style={[text.title, { color: tones.purple.strong }]}>→</Text>
        <View style={[styles.dateBox, { borderColor: tones.purple.strong, backgroundColor: tones.purple.bgLight }]}>
          <Text style={[text.meta, { color: tones.purple.text }]}>Requested</Text>
          <Text style={[text.title, { fontSize: 17, color: tones.purple.text }]}>{formatShort(r.requestedDate)}</Text>
        </View>
        <Badge label={dateShiftText(r.currentDate, r.requestedDate)} tone="purple" />
      </View>
      <View style={{ gap: 6, maxWidth: 560 }}>
        <KeyValue label="Asked">{formatDateTime(r.createdAt)}</KeyValue>
        <KeyValue label="Reason">{dateRequestReasonLabel(r.reason)}</KeyValue>
        {r.comment?.trim() ? <KeyValue label="Comment"><Quote>{r.comment.trim()}</Quote></KeyValue> : null}
      </View>
      <Text style={text.bodySmall}>
        Until you decide, {formatShort(r.currentDate)} stays valid. Approve → the dispatch date becomes {formatShort(r.requestedDate)}
        {' '}and the vendor sees it in the app. Reject → the vendor sees your comment.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  company: {
    backgroundColor: colors.yellowBg, borderColor: colors.yellowLine, borderWidth: 1, borderRadius: radius.card,
    paddingVertical: space.md, paddingHorizontal: space.lg, gap: space.sm,
  },
  fieldValue: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  otherPos: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.md, rowGap: 4,
    borderTopWidth: 1, borderTopColor: colors.yellowLine, paddingTop: space.sm,
  },
  dateBox: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingVertical: 6, paddingHorizontal: 12, minWidth: 84 },
});
