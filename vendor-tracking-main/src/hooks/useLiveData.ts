/**
 * Live updates: when anything changes (this device or another one – Supabase realtime in Phase 10),
 * refetch the data queries. Mounted once in the root layout.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { dataService } from '@/data';
import { DATA_KEY } from './queries';

export function useLiveData() {
  const qc = useQueryClient();
  useEffect(() => dataService.onDataChanged(() => {
    qc.invalidateQueries({ queryKey: [DATA_KEY] });
  }), [qc]);
}
