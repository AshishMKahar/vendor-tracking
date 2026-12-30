/**
 * C5 "+ Add vendor" (decided 29 Dec): only the purchase team creates vendors – here or through the Excel import.
 * The new vendor starts without login; its page opens next, where "Create login" is.
 */
import { View } from 'react-native';
import { Vendor } from '@/data';
import { useAddVendorForm } from '@/hooks';
import { Button, ErrorText } from '@/ui/components';
import { Dialog } from '@/ui/portal';
import { space } from '@/ui/theme';
import { VendorFormFields } from '@/ui/VendorAccount';

export function AddVendorDialog({ visible, onClose, onCreated }: {
  visible: boolean; onClose: () => void; onCreated: (vendor: Vendor) => void;
}) {
  const form = useAddVendorForm(onCreated);
  const close = () => { form.reset(); onClose(); };
  return (
    <Dialog visible={visible} title="Add vendor" onClose={close} maxWidth={520}>
      <VendorFormFields values={form.values} onChange={form.set} nameError={form.nameError} />
      <ErrorText message={form.error} />
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' }}>
        <Button label="Cancel" variant="secondary" size="sm" onPress={close} />
        <Button label="Add vendor" size="sm" loading={form.creating} onPress={form.submit} />
      </View>
    </Dialog>
  );
}
