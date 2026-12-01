import { useQuery } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { adminBulkSmsClient } from '../../../../lib/admin-bulk-sms-client';
import type { AdminBulkSmsError, BulkSmsBatch } from '../../../../lib/admin-bulk-sms-client';
import { adminBulkSmsQueries } from '../../../../../../shared/queryKeys/adminBulkSmsQueries';

const POLL_MS = 5000;

/** The recent batches; refreshed every few seconds while any of them still has SMS waiting, so the progress moves on its own. */
export function useBulkSmsBatches() {
  const { language } = useLanguage();
  return useQuery<BulkSmsBatch[], AdminBulkSmsError>({
    queryKey: adminBulkSmsQueries.batches(language),
    queryFn: () => adminBulkSmsClient.listBatches(),
    refetchInterval: (query) => (query.state.data?.some((batch) => batch.counts.pending > 0) ? POLL_MS : false),
  });
}

/** One batch with each candidate's SMS; refreshed every few seconds while SMS are still waiting. */
export function useBulkSmsBatch(id: string) {
  const { language } = useLanguage();
  return useQuery<BulkSmsBatch, AdminBulkSmsError>({
    queryKey: adminBulkSmsQueries.batch(language, id),
    queryFn: () => adminBulkSmsClient.getBatch(id),
    refetchInterval: (query) => ((query.state.data?.counts.pending ?? 0) > 0 ? POLL_MS : false),
  });
}
