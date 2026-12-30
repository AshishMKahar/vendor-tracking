import { useState } from 'react';
import { View } from 'react-native';
import { JobDetail, messageFor } from '@/data';
import { useMovePurchaseOrder, useVendors } from '@/hooks';
import { Button, ErrorText, InfoBox, TextField } from '@/ui/components';
import { ChipSelect } from '@/ui/FilterChips';
import { Dialog } from '@/ui/portal';
import { space } from '@/ui/theme';

/** Correct a PO that was entered under the wrong sales order or vendor. */
export function MovePo({ job }: { job: JobDetail }) {
  const move = useMovePurchaseOrder();
  const { data: vendors } = useVendors();
  const [open, setOpen] = useState(false);
  const [so, setSo] = useState('');
  const [vendorName, setVendorName] = useState('');
  const vendor = vendors?.find((s) => s.vendor.name === vendorName)?.vendor;
  const start = () => { move.reset(); setSo(job.salesOrder.soNumber); setVendorName(job.vendorName); setOpen(true); };
  return (
    <>
      <Button label="Change sales order / vendor" variant="secondary" onPress={start} />
      <Dialog visible={open} title={`Move ${job.poNumber}`} onClose={() => setOpen(false)}>
        <InfoBox tone="grey">The vendor can only be changed before the job is accepted.</InfoBox>
        <TextField label="Sales order number" value={so} onChangeText={setSo} />
        <ChipSelect label="Vendor" allLabel="choose" value={vendorName} options={(vendors ?? []).map((s) => s.vendor.name)} onChange={setVendorName} />
        <ErrorText message={move.error ? messageFor(move.error) : null} />
        <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' }}>
          <Button label="Cancel" variant="secondary" size="sm" onPress={() => setOpen(false)} />
          <Button label="Move PO" size="sm" loading={move.isPending} disabled={!so.trim() || !vendor}
            onPress={() => move.mutate({ jobId: job.id, soNumber: so.trim(), vendorId: vendor!.id }, { onSuccess: () => setOpen(false) })} />
        </View>
      </Dialog>
    </>
  );
}
