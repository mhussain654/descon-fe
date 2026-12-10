import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { toast } from '../../../../design-system';
import { TEAM_ACCESS_ERROR_KEYS } from '../../../../../../shared/adminTeamAccess/errorMessages';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { adminAccessControlQueries } from '../../../../../../shared/queryKeys/adminAccessControlQueries';
import {
  adminAccessControlClient,
  type AccessControlError,
  type AccessControlSnapshot,
} from '../../../../lib/admin-access-control-client';

export function useAccessControlSnapshot() {
  const { language } = useLanguage();
  return useQuery<AccessControlSnapshot, AccessControlError>({
    queryKey: adminAccessControlQueries.snapshot(language),
    queryFn: () => adminAccessControlClient.getSnapshot(),
  });
}

/**
 * A change on the page: every write answers with the whole page's data, which
 * replaces the cache. Other languages' copies are dropped so they reload.
 */
export function useAccessControlChange<TInput>(
  write: (input: TInput) => Promise<AccessControlSnapshot>,
  savedKey: TranslationKey,
  onSaved?: () => void
) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  return useMutation<AccessControlSnapshot, AccessControlError, TInput>({
    mutationFn: write,
    onSuccess: (snapshot) => {
      void queryClient.invalidateQueries({ queryKey: adminAccessControlQueries.all, refetchType: 'none' });
      queryClient.setQueryData(adminAccessControlQueries.snapshot(language), snapshot);
      toast.success(t(savedKey));
      onSaved?.();
    },
  });
}

export function accessControlErrorText(error: AccessControlError | null, t: (key: TranslationKey) => string): string {
  if (!error) return t('somethingWentWrong');
  return error.message ?? t(TEAM_ACCESS_ERROR_KEYS[error.code] as TranslationKey);
}
