import { Redirect } from 'expo-router';

/** C10 Report result was never built; the insights page took its place. Old addresses go there. */
export default function ReportResult() {
  return <Redirect href="/admin/reports" />;
}
