import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '../../contexts/LanguageContext';
import { useStaffAuth } from '../../contexts/StaffAuthContext';
import { Button, Card, Input, RetryBanner, toast } from '../../design-system';
import { staffProfileClient, type StaffProfileError } from '../../lib/staff-profile-client';

const ownNameKey = (staffId: string) => ['staffOwnName', staffId] as const;

/** Lets the signed-in staff member set their own name, shown with their role wherever their actions appear. */
export function StaffNameCard() {
  const { t } = useLanguage();
  const { session } = useStaffAuth();
  const queryClient = useQueryClient();
  const staffId = session?.staffId ?? 'anonymous';

  const nameQuery = useQuery<string | null, StaffProfileError>({
    queryKey: ownNameKey(staffId),
    queryFn: () => staffProfileClient.getOwnName(),
    enabled: !!session,
  });
  const [draft, setDraft] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const mutation = useMutation<string | null, StaffProfileError, string>({
    mutationFn: (name) => staffProfileClient.setOwnName(name),
    onSuccess: (name) => {
      queryClient.setQueryData(ownNameKey(staffId), name);
      setDraft(null);
      toast.success(t('staffProfileNameSavedToast'));
    },
  });

  const value = draft ?? nameQuery.data ?? '';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!value.trim()) return setMissing(true);
    setMissing(false);
    mutation.mutate(value.trim());
  };
  const errorMessage = missing ? t('staffAdminNameRequired') : mutation.error ? mutation.error.message ?? t('somethingWentWrong') : undefined;

  return (
    <Card>
      <h2 className="font-semibold text-text-primary">{t('staffProfileNameTitle')}</h2>
      <p className="mb-4 text-sm text-text-secondary">{t('staffProfileNameDescription')}</p>
      {nameQuery.isError ? (
        <RetryBanner message={t('somethingWentWrong')} retryLabel={t('retry')} onRetry={() => nameQuery.refetch()} />
      ) : (
        <form className="flex flex-col gap-3 sm:flex-row sm:items-start" onSubmit={submit}>
          <div className="flex-1">
            <Input
              label={t('staffAdminNameLabel')}
              placeholder={t('staffAdminEnterName')}
              value={value}
              maxLength={100}
              onChange={(event) => setDraft(event.target.value)}
              errorMessage={errorMessage}
              disabled={nameQuery.isLoading || mutation.isPending}
            />
          </div>
          <Button type="submit" className="sm:mt-6" loading={mutation.isPending} disabled={nameQuery.isLoading}>
            {t('staffProfileNameSave')}
          </Button>
        </form>
      )}
    </Card>
  );
}
