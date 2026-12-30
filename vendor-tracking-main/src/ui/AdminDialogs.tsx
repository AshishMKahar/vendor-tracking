/**
 * Dialogs of the admin actions (C1, C2, C8): Call vendor, Escalate, Reject with comment.
 * Plain props – the state and the data calls live in `useAdminActions` (src/hooks).
 */
import { useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { AdminActionItem, ESCALATION_REPEAT_WINDOW_MS, DateRequest, formatAlertTime, formatShort, todayISO } from '@/data';
import { managerEmail } from '@/config/company';
import { Button, ErrorText, TextField } from './components';
import { Dialog } from './portal';
import { colors, space, text } from './theme';

export interface VendorContact { name: string; contactPerson?: string; phone?: string }

/** "tel:" address of a phone number ("+91 00000 00001" → "tel:+910000000001"). */
export function telUrl(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

/**
 * Buttons of one "Needs your action" item (design.md C1):
 * late → "Call vendor" + "Escalate"; date request → primary "Review & decide" (→ C2); at risk → "Call vendor".
 */
export function AdminActionButtons({ item, onCall, onEscalate, onReview, escalatedAt }: {
  item: AdminActionItem; onCall: () => void; onEscalate: () => void; onReview: () => void;
  /** Last escalation of this PO (`lastEscalationAt`) → "↑ Escalated today 10:12" + "Escalate again". */
  escalatedAt?: string;
}) {
  if (item.kind === 'date_request') return <Button label="Review & decide" size="sm" onPress={onReview} />;
  const escalated = item.kind === 'late' && escalatedAt;
  const recent = !!escalatedAt && Date.now() - Date.parse(escalatedAt) < ESCALATION_REPEAT_WINDOW_MS;
  return (
    <>
      {escalated ? (
        <Text style={[text.bodySmall, { color: colors.red, alignSelf: 'center' }]} testID="escalated-note">
          ↑ Escalated {formatAlertTime(escalatedAt, todayISO())}
        </Text>
      ) : null}
      <Button label="Call vendor" variant="secondary" size="sm" onPress={onCall} />
      {item.kind === 'late' && !recent ? (
        <Button label={escalated ? 'Escalate again' : 'Escalate'} variant="secondary" size="sm" onPress={onEscalate} />
      ) : null}
    </>
  );
}

/** Shows the vendor's phone number (a laptop browser often can't call) and a "Call now" tel: link. */
export function CallVendorDialog({ contact, onClose }: { contact: VendorContact | null; onClose: () => void }) {
  return (
    <Dialog visible={!!contact} title={`Call ${contact?.name ?? 'vendor'}`} onClose={onClose}>
      {contact?.phone ? (
        <View style={{ gap: 4 }}>
          {contact.contactPerson ? <Text style={[text.body, { color: colors.muted }]}>{contact.contactPerson}</Text> : null}
          <Text selectable style={[text.screenTitle, { fontSize: 24 }]} testID="vendor-phone">{contact.phone}</Text>
        </View>
      ) : (
        <Text style={text.body}>No phone number is saved for this vendor.</Text>
      )}
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' }}>
        <Button label="Close" variant="secondary" size="sm" onPress={onClose} />
        {contact?.phone ? (
          <Button label="Call now" size="sm" onPress={() => { void Linking.openURL(telUrl(contact.phone!)); onClose(); }} />
        ) : null}
      </View>
    </Dialog>
  );
}

/**
 * Escalate a late PO (Q8, wording 29 Dec): the app has no manager account yet, so it does NOT notify anyone – it
 * records the escalation (activity log, "↑ Escalated" on the PO). The dialog says so; the admin tells the manager.
 */
export function EscalateDialog({ poNumber, busy, error, onSubmit, onClose }: {
  poNumber: string | null; busy: boolean; error?: string | null; onSubmit: (note: string) => void; onClose: () => void;
}) {
  const [note, setNote] = useState('');
  useEffect(() => { if (poNumber) setNote(''); }, [poNumber]);
  return (
    <Dialog visible={!!poNumber} title={`Escalate ${poNumber ?? ''}`} onClose={onClose} keepOpen={!!note.trim()}>
      <Text style={text.bodySmall}>
        Use this when calling the vendor did not help. Please inform the Purchase/Materials Manager yourself
        (phone or email).
      </Text>
      <Text style={text.bodySmall}>
        The app records the escalation: it shows on the PO and in the activity log, so the whole team sees it was done.
      </Text>
      <TextField label="Note (optional)" value={note} onChangeText={setNote} multiline placeholder="e.g. vendor not reachable" />
      <ErrorText message={error} />
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button label="Cancel" variant="secondary" size="sm" onPress={onClose} />
        <Button label="Write email to manager" variant="secondary" size="sm" onPress={() => {
          const body = `${poNumber} is late and needs your help. ${note.trim()}`.trim();
          void Linking.openURL(`mailto:${managerEmail ?? ''}?subject=${encodeURIComponent(`Escalation: ${poNumber}`)}&body=${encodeURIComponent(body)}`);
        }} />
        <Button label="Record escalation" variant="danger" size="sm" loading={busy} onPress={() => onSubmit(note)} />
      </View>
    </Dialog>
  );
}

/** Reject a dispatch date request – a comment is required; the vendor sees it (V8b). */
export function RejectDialog({ request, busy, error, onSubmit, onClose }: {
  request: DateRequest | null; busy: boolean; error?: string | null; onSubmit: (comment: string) => void; onClose: () => void;
}) {
  const [comment, setComment] = useState('');
  useEffect(() => { if (request) setComment(''); }, [request]);
  const empty = !comment.trim();
  return (
    <Dialog visible={!!request} title="Reject date request" onClose={onClose} keepOpen={!empty}>
      {request ? (
        <Text style={text.bodySmall}>
          The vendor asked to move the dispatch date {formatShort(request.currentDate)} → {formatShort(request.requestedDate)}.
          If you reject, {formatShort(request.currentDate)} stays and the vendor sees your comment.
        </Text>
      ) : null}
      <TextField label="Comment for the vendor (required)" value={comment} onChangeText={setComment} multiline
        placeholder="e.g. Customer needs the parts on time – please call us" />
      <ErrorText message={error} />
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' }}>
        <Button label="Cancel" variant="secondary" size="sm" onPress={onClose} />
        <Button label="Reject request" variant="danger" size="sm" disabled={empty} loading={busy} onPress={() => onSubmit(comment.trim())} />
      </View>
    </Dialog>
  );
}

export function ApproveDialog({ request, busy, onConfirm, onClose }: {
  request: DateRequest | null; busy: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Dialog visible={!!request} title="Approve date request" onClose={onClose}>
      {request ? (
        <Text style={text.bodySmall}>
          The dispatch date changes from {formatShort(request.currentDate)} to {formatShort(request.requestedDate)}.
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' }}>
        <Button label="Cancel" variant="secondary" size="sm" onPress={onClose} />
        <Button label="Yes, approve" size="sm" loading={busy} onPress={onConfirm} />
      </View>
    </Dialog>
  );
}
