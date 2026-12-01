import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { adminBulkSmsClient } from '../../../../lib/admin-bulk-sms-client';
import type { AdminBulkSmsError, BulkSmsBatch, StartBulkSmsInput } from '../../../../lib/admin-bulk-sms-client';
import { adminBulkSmsQueries } from '../../../../../../shared/queryKeys/adminBulkSmsQueries';

/** A fresh Idempotency-Key, minted each time the confirm dialog opens: a retry inside it replays the same batch. */
export function newBulkSmsIdempotencyKey(): string {
  return `admin-bulk-sms-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Starts a bulk SMS; who is still to send to and the recent batches both change. */
export function useStartBulkSms() {
  const { language } = useLanguage();
  const queryClient = useQueryClient();
  return useMutation<BulkSmsBatch, AdminBulkSmsError, StartBulkSmsInput>({
    mutationFn: (input) => adminBulkSmsClient.startBatch(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminBulkSmsQueries.candidatesAll });
      queryClient.invalidateQueries({ queryKey: adminBulkSmsQueries.batches(language) });
    },
  });
}
