import { Text } from 'react-native';
import { text } from './theme';

/** A second copy of the app inside the page (web only, /demo). */
export function AppWindow({ path, title }: { path: string; title: string }) {
  void path;
  return <Text style={text.bodySmall}>{title}: only in the browser</Text>;
}
