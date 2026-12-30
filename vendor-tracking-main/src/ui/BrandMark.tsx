import { View } from 'react-native';
import { colors } from './theme';

/** App mark: a wound coil seen from the front. Placeholder until the company sends its logo. */
export function BrandMark({ size = 64 }: { size?: number }) {
  const ring = (share: number, color: string) => (
    <View style={{
      position: 'absolute', width: size * share, height: size * share * 0.72, borderRadius: size * share * 0.3,
      borderWidth: Math.max(1.5, size * 0.045), borderColor: color,
    }} />
  );
  return (
    <View accessibilityRole="image" accessibilityLabel="Vendor Tracking"
      style={{ width: size, height: size, borderRadius: size * 0.22, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' }}>
      {ring(0.78, '#FFFFFF')}
      {ring(0.58, '#BFDBFE')}
      {ring(0.38, '#FFFFFF')}
    </View>
  );
}
