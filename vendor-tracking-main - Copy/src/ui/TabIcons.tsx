/**
 * Bottom tab icons (V2 tab bar: Jobs, Calendar, Alerts, Chat, Profile), drawn with plain views –
 * no icon font package needed. `color` comes from the tab bar (blue active, grey inactive).
 */
import { View } from 'react-native';

type IconProps = { color: string; size?: number };

export function JobsIcon({ color, size = 24 }: IconProps) {
  const bar = { height: 2.5, borderRadius: 2, backgroundColor: color };
  return (
    <View style={{ width: size, height: size, justifyContent: 'center', gap: 4, paddingHorizontal: 2 }}>
      <View style={{ ...bar, width: '100%' }} />
      <View style={{ ...bar, width: '80%' }} />
      <View style={{ ...bar, width: '60%' }} />
    </View>
  );
}

export function CalendarIcon({ color, size = 24 }: IconProps) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size - 4, height: size - 5, borderWidth: 2, borderColor: color, borderRadius: 4, borderTopWidth: 5, marginTop: 2 }} />
      <View style={{ position: 'absolute', top: 1, left: 6, width: 2, height: 5, backgroundColor: color, borderRadius: 1 }} />
      <View style={{ position: 'absolute', top: 1, right: 6, width: 2, height: 5, backgroundColor: color, borderRadius: 1 }} />
    </View>
  );
}

export function BellIcon({ color, size = 24 }: IconProps) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size - 8, height: size - 9, borderWidth: 2, borderColor: color, borderTopLeftRadius: 9, borderTopRightRadius: 9, borderBottomWidth: 0 }} />
      <View style={{ width: size - 3, height: 2, backgroundColor: color, borderRadius: 1 }} />
      <View style={{ width: 6, height: 3, backgroundColor: color, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, marginTop: 1 }} />
    </View>
  );
}

export function ChatIcon({ color, size = 24 }: IconProps) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size - 4, height: size - 8, borderWidth: 2, borderColor: color, borderRadius: 5, borderBottomLeftRadius: 0 }} />
      <View style={{ width: 0, height: 0, alignSelf: 'flex-start', marginLeft: 2, borderTopWidth: 4, borderRightWidth: 5, borderTopColor: color, borderRightColor: 'transparent' }} />
    </View>
  );
}

export function ProfileIcon({ color, size = 24 }: IconProps) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: color }} />
      <View style={{ width: size - 6, height: 8, borderWidth: 2, borderColor: color, borderTopLeftRadius: 9, borderTopRightRadius: 9, borderBottomWidth: 0 }} />
    </View>
  );
}

/** Portal sidebar: activity log. */
export function ClockIcon({ color, size = 24 }: IconProps) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size - 5, height: size - 5, borderRadius: size, borderWidth: 2, borderColor: color }} />
      <View style={{ position: 'absolute', left: size / 2 - 1, top: size * 0.27, width: 2, height: size * 0.27, backgroundColor: color }} />
      <View style={{ position: 'absolute', left: size / 2 - 1, top: size / 2 - 1, width: size * 0.22, height: 2, backgroundColor: color }} />
    </View>
  );
}

/** Portal sidebar: insights. */
export function ChartIcon({ color, size = 24 }: IconProps) {
  const bar = (height: number) => <View style={{ width: size * 0.18, height: size * height, borderRadius: 1, backgroundColor: color }} />;
  return (
    <View style={{ width: size, height: size, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2, paddingBottom: 2 }}>
      {bar(0.35)}{bar(0.75)}{bar(0.55)}
    </View>
  );
}
