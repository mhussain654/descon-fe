import { useQuery } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { adminBulkSmsClient } from '../../../../lib/admin-bulk-sms-client';
import type { AdminBulkSmsError, BulkSmsTemplate } from '../../../../lib/admin-bulk-sms-client';
import { adminBulkSmsQueries } from '../../../../../../shared/queryKeys/adminBulkSmsQueries';

/** The messages a bulk SMS can send -- a small list, so unpaginated. */
export function useBulkSmsTemplates() {
  const { language } = useLanguage();
  return useQuery<BulkSmsTemplate[], AdminBulkSmsError>({
    queryKey: adminBulkSmsQueries.templates(language),
    queryFn: () => adminBulkSmsClient.listTemplates(),
  });
}
