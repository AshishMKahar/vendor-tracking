/**
 * C7 New purchase order – the "Enter manually" tab of the C1 "+ Add POs" dialog. State: `useNewPurchaseOrder`.
 * Company fields; an existing SO locks the vendor, a new SO needs one.
 */
import { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addDays, formatShort, latestAllowedDispatchDate, REMINDER_DAYS_BEFORE_DISPATCH, STAGE_NAMES, vendorContactText } from '@/data';
import type { NewPurchaseOrderForm } from '@/hooks';
import { LinkText, LockIcon, Select, TextField } from '@/ui/components';
import { DateField } from '@/ui/DateField';
import { colors, font, radius, space, text, tones } from '@/ui/theme';

/** Half-width field in the two-column yellow form (full width on narrow windows). */
function Half({ children }: { children: ReactNode }) {
  return <View style={{ flexBasis: '48%', flexGrow: 1, minWidth: 240 }}>{children}</View>;
}

/** Read-only value styled like an input (vendor taken from the SO, vendor contact). */
function ReadOnly({ label, value, locked }: { label: string; value: string; locked?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={text.label}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.line, borderRadius: radius.input,
        paddingHorizontal: 14, paddingVertical: 12, backgroundColor: locked ? colors.bgLight : colors.white }}
        accessibilityLabel={`${label}: ${value}`}>
        <Text style={[text.body, { fontSize: 16, color: locked ? colors.mutedDark : colors.ink }]}>{value}</Text>
        {locked ? <LockIcon /> : null}
      </View>
    </View>
  );
}

export function NewPoForm({ form }: { form: NewPurchaseOrderForm }) {
  const { values: v, set, existingSo, isNewSo, vendor, vendors, suggestions, fieldError, spec } = form;
  const reminders = v.dispatchDate ? REMINDER_DAYS_BEFORE_DISPATCH.map((n) => formatShort(addDays(v.dispatchDate, -n))) : null;

  return (
    <View style={{ gap: space.md }}>
      <View style={{ backgroundColor: colors.yellowBg, borderColor: colors.yellowLine, borderWidth: 1, borderRadius: radius.card,
        padding: space.lg, gap: space.md }} testID="new-po-form">
        <Text style={[text.bodySmall, { fontFamily: font.medium }]}>
          Company fields · <Text style={{ color: colors.muted }}>* required</Text>
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          <Half><TextField label="PO number *" value={v.poNumber} onChangeText={set.setPoNumber} placeholder="PO2627/03540"
            autoCapitalize="characters" error={fieldError('poNumber')} /></Half>
          <Half>
            <View style={{ gap: 6 }}>
              <TextField label="Sales order * (pick existing or create new)" value={v.soNumber} onChangeText={set.setSoNumber}
                placeholder="SO2526/01543" autoCapitalize="characters" error={fieldError('soNumber')}
                helper={existingSo ? `Existing sales order – vendor ${existingSo.vendorName} is taken from it`
                  : isNewSo ? 'New sales order – pick the vendor' : undefined} />
              {suggestions.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {suggestions.map((s) => (
                    <Pressable key={s.soNumber} accessibilityRole="button" accessibilityLabel={`Use ${s.soNumber}`}
                      onPress={() => set.setSoNumber(s.soNumber)}
                      style={{ paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: colors.white,
                        borderWidth: 1, borderColor: colors.line }}>
                      <Text style={[text.meta, { color: colors.ink }]}>{s.soNumber} · {s.vendorName}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </Half>
          <Half>
            {existingSo ? <ReadOnly label="Vendor (taken from the sales order)" value={existingSo.vendorName} locked />
              : isNewSo ? (
                <Select label="Vendor * (new sales order)" value={v.vendorId} placeholder="Choose the vendor …" error={fieldError('vendorId')}
                  options={vendors.map((x) => ({ value: x.id, label: x.name }))} onChange={set.setVendorId} />
              ) : <ReadOnly label="Vendor" value="Enter the sales order first" locked />}
          </Half>
          <Half><ReadOnly label="Vendor contact" value={vendor ? vendorContactText(vendor) : '—'} /></Half>
          <Half><TextField label="Part ID / description *" value={v.part} onChangeText={set.setPart} placeholder="880120 MOUNTING PLATE"
            error={fieldError('part')} /></Half>
          <Half><TextField label="Quantity *" value={v.quantity} onChangeText={set.setQuantity} keyboardType="number-pad" placeholder="4"
            error={fieldError('quantity')} /></Half>
          <Half><DateField label="PO date *" value={v.poDate} onChange={set.setPoDate} error={fieldError('poDate')} /></Half>
          <Half><DateField label="Dispatch date *" value={v.dispatchDate} onChange={set.setDispatchDate} min={v.poDate} max={latestAllowedDispatchDate()}
            error={fieldError('dispatchDate')} /></Half>
        </View>
        <View style={{ backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: radius.input, padding: space.md, gap: space.sm }}>
          <Text style={text.label}>Specifications</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md }}>
            <LinkText label={spec.file ? 'Replace file' : '+ Upload drawing / spec (PDF)'} onPress={() => { void spec.pick(); }} />
            {spec.file ? (
              <>
                <Text style={[text.body, { color: tones.blue.text }]} testID="spec-file-name">{spec.file.name} uploaded</Text>
                <LinkText label="Remove" tone="grey" onPress={spec.clear} />
              </>
            ) : null}
          </View>
          {spec.message ? <Text style={text.meta}>{spec.message}</Text> : null}
          <TextField label="Optional text" value={v.specText} onChangeText={set.setSpecText} multiline
            placeholder="material, tolerances, surface treatment …" />
        </View>
      </View>

      <View style={{ gap: 4 }} testID="what-happens-next">
        <Text style={text.section}>WHAT HAPPENS NEXT</Text>
        {[
          `All ${STAGE_NAMES.length} stages (RM → Dispatch) are added automatically – no planned dates per stage.`,
          'The vendor gets a "New job assigned" alert and must accept the job in the app.',
          reminders
            ? `Reminders are scheduled ${REMINDER_DAYS_BEFORE_DISPATCH.join(' and ')} days before the dispatch date (${reminders.join(' and ')}).`
            : `Reminders are scheduled ${REMINDER_DAYS_BEFORE_DISPATCH.join(' and ')} days before the dispatch date.`,
          'Only the vendor can request a new dispatch date; you approve or reject it.',
        ].map((line) => <Text key={line} style={text.meta}>• {line}</Text>)}
      </View>
    </View>
  );
}
