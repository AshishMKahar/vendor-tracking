/**
 * C6 activity log: type badge per activity type (design.md §3 C6) – one mapping for the whole portal.
 */
import { ActivityType } from '@/data';
import { Badge } from './components';
import { Tone } from './theme';

export const ACTIVITY_STYLE: Record<ActivityType, { label: string; tone: Tone }> = {
  became_late: { label: 'Late', tone: 'red' },
  became_at_risk: { label: 'At risk', tone: 'amber' },
  reminder_sent: { label: 'Reminder sent', tone: 'grey' },
  date_request_created: { label: 'Date request', tone: 'purple' },
  date_request_approved: { label: 'Request approved', tone: 'purple' },
  date_request_rejected: { label: 'Request rejected', tone: 'purple' },
  date_request_withdrawn: { label: 'Request withdrawn', tone: 'purple' },
  stage_completed: { label: 'Upload', tone: 'green' },
  progress_update: { label: 'Upload', tone: 'green' },
  job_created: { label: 'New PO', tone: 'blue' },
  job_accepted: { label: 'Accepted', tone: 'blue' },
  stage_started: { label: 'Stage started', tone: 'blue' },
  escalated: { label: 'Escalated', tone: 'red' },
  po_edited: { label: 'PO edited', tone: 'grey' },
  po_cancelled: { label: 'PO cancelled', tone: 'red' },
};

export function ActivityBadge({ type }: { type: ActivityType }) {
  const s = ACTIVITY_STYLE[type];
  return <Badge label={s.label} tone={s.tone} />;
}
