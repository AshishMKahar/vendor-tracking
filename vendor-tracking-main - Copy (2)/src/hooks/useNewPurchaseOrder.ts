/**
 * C7 "Enter manually" (tab of the C1 "+ Add POs" dialog): form state, the SO → vendor rule and the local check.
 * An existing SO locks its vendor, a new SO needs one. Creating adds all 13 stages (data layer).
 */
import { useMemo, useState } from 'react';
import {
  CreatePurchaseOrderInput, Job, messageFor, missingPurchaseOrderFields, PurchaseOrderField, SalesOrderRef, sameKey, todayISO,
  validateCreatePurchaseOrder, Vendor,
} from '@/data';
import { useCreatePurchaseOrder } from './mutations';
import { useSpecFile } from './useSpecFile';

/** Existing SOs shown as suggestions under the SO field. */
const SO_SUGGESTIONS = 6;

export function useNewPurchaseOrder(jobs: Job[], vendors: Vendor[]) {
  const create = useCreatePurchaseOrder();
  const spec = useSpecFile();
  const [poNumber, setPoNumber] = useState('');
  const [soNumber, setSoNumber] = useState('');
  const [vendorId, setVendorId] = useState<string | undefined>();
  const [part, setPart] = useState('');
  const [quantity, setQuantity] = useState('');
  const [poDate, setPoDate] = useState(todayISO());
  const [dispatchDate, setDispatchDate] = useState('');
  const [specText, setSpecText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [showMissing, setShowMissing] = useState(false);

  // existing SOs (each SO has at least one PO) and PO numbers – for the SO suggestions and the local check
  const soRefs: SalesOrderRef[] = useMemo(
    () => [...new Map(jobs.map((j) => [j.salesOrder.soNumber, j.salesOrder])).values()].sort((a, b) => a.soNumber.localeCompare(b.soNumber)),
    [jobs],
  );
  const existingSo = soRefs.find((s) => sameKey(s.soNumber, soNumber));
  const isNewSo = !existingSo && soNumber.trim() !== '';
  const vendor = vendors.find((v) => v.id === (existingSo?.vendorId ?? vendorId));
  const suggestions = existingSo ? [] : soRefs
    .filter((s) => !soNumber.trim() || s.soNumber.toUpperCase().includes(soNumber.trim().toUpperCase()))
    .slice(0, SO_SUGGESTIONS);

  const input: CreatePurchaseOrderInput = {
    poNumber: poNumber.trim(), soNumber: soNumber.trim(), vendorId: existingSo ? undefined : vendorId,
    part: part.trim(), quantity: quantity.trim() ? Number(quantity.trim()) : NaN, poDate, dispatchDate,
    specificationsText: specText.trim() || undefined,
    specificationsFile: spec.file ?? undefined,
  };
  // after the first failed "Create", the missing fields turn red and update while the user types
  const missing = missingPurchaseOrderFields(input, soRefs);
  const fieldError = (f: PurchaseOrderField): string | null => {
    if (!showMissing || !missing.includes(f)) return null;
    return f === 'quantity' && quantity.trim() ? 'Enter a whole number above 0' : 'Required';
  };

  function submit(onCreated: (job: Job) => void) {
    setFormError(null);
    if (missing.length) setShowMissing(true);
    try {
      validateCreatePurchaseOrder(input, soRefs, jobs.map((j) => j.poNumber)); // same rule as the data service – instant feedback
    } catch (e) {
      setFormError(messageFor(e));
      return;
    }
    create.mutate(input, { onSuccess: onCreated });
  }

  function reset() {
    setPoNumber(''); setSoNumber(''); setVendorId(undefined); setPart(''); setQuantity(''); setPoDate(todayISO());
    setDispatchDate(''); setSpecText(''); setFormError(null); setShowMissing(false); spec.clear(); create.reset();
  }

  return {
    values: { poNumber, soNumber, vendorId, part, quantity, poDate, dispatchDate, specText },
    set: { setPoNumber, setSoNumber, setVendorId, setPart, setQuantity, setPoDate, setDispatchDate, setSpecText },
    existingSo, isNewSo, vendor, vendors, suggestions, fieldError, spec,
    error: formError ?? (create.error ? messageFor(create.error) : null),
    creating: create.isPending, submit, reset,
  };
}

export type NewPurchaseOrderForm = ReturnType<typeof useNewPurchaseOrder>;
