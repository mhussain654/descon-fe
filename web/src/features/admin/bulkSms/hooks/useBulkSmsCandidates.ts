import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { adminBulkSmsClient } from '../../../../lib/admin-bulk-sms-client';
import type { AdminBulkSmsError, BulkSmsCandidatesQuery, BulkSmsCandidatesResult } from '../../../../lib/admin-bulk-sms-client';
import { adminBulkSmsQueries } from '../../../../../../shared/queryKeys/adminBulkSmsQueries';

/**
 * The candidates matching the filters, with whether each was sent the chosen
 * message. Only runs once a message is chosen (`query` is undefined until then).
 * The key holds the whole query, so a response for an old selection can never
 * overwrite the current one.
 */
export function useBulkSmsCandidates(query: BulkSmsCandidatesQuery | undefined) {
  const { language } = useLanguage();
  return useQuery<BulkSmsCandidatesResult, AdminBulkSmsError>({
    queryKey: query ? adminBulkSmsQueries.candidates(language, query) : adminBulkSmsQueries.candidatesAll,
    queryFn: () => adminBulkSmsClient.listCandidates(query as BulkSmsCandidatesQuery),
    enabled: query !== undefined,
    placeholderData: keepPreviousData,
  });
}
