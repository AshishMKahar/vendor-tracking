import { useState } from 'react';
import { View } from 'react-native';
import { Button, InfoBox } from './components';
import { space } from './theme';

/** A button that asks before it acts (works on web too, where the system alert does not). */
export function ConfirmButton({ label, question, confirmLabel, onConfirm, loading }: {
  label: string; question: string; confirmLabel: string; onConfirm: () => void; loading?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button label={label} variant="secondary" size="sm" loading={loading} onPress={() => setAsking(true)} />;
  return (
    <View style={{ gap: space.sm }}>
      <InfoBox tone="amber">{question}</InfoBox>
      <Button label={confirmLabel} size="sm" onPress={() => { setAsking(false); onConfirm(); }} />
      <Button label="Keep as it is" variant="secondary" size="sm" onPress={() => setAsking(false)} />
    </View>
  );
}
