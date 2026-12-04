import { useEffect, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import { ErrorState, ForbiddenState, LoadingState, OfflineState, Pagination, RetryBanner } from '../../../../design-system';
import { formatDate } from '../../../../../../shared/i18n/locale';
import { AUTHENTICATION_LOG_ERROR_KEYS } from '../../../../../../shared/adminAuthenticationLogs/errorMessages';
import type { AuthenticationLogError, SignInListResult } from '../../../../../../shared/adminAuthenticationLogs/types';
import type { Language, TranslationKey } from '../../../../../../shared/i18n/translations';

export type Translate = (key: TranslationKey) => string;

/** Date and time in Pakistan, as the day filter and the CSV count them, or "Never" when there is no such activity yet. */
export function formatActivityTime(value: string | undefined, language: Language, t: Translate): string {
  return value ? formatDate(value, language, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' }) : t('adminAuthLogsNever');
}

/**
 * Loading, error and offline states shared by both tabs and both history
 * dialogs. An expired session or a deactivated account signs the developer
 * out, as on every other admin page.
 */
export function QueryStatus<T>({
  query,
  t,
  children,
}: {
  query: UseQueryResult<T, AuthenticationLogError>;
  t: Translate;
  children: (data: T) => ReactNode;
}) {
  const { signOut } = useStaffAuth();
  const errorCode = query.error?.code;

  useEffect(() => {
    if (errorCode === 'SESSION_EXPIRED') signOut('expired');
    else if (errorCode === 'INACTIVE_ACCOUNT') signOut('manual');
  }, [errorCode, signOut]);

  if (query.isLoading) return <LoadingState message={t('loading')} />;

  if (query.isError && !query.data) {
    const error = query.error;
    if (error?.code === 'OFFLINE') {
      return <OfflineState title={t('dsOfflineTitle')} description={t('dsOfflineDescription')} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
    }
    if (error?.code === 'FORBIDDEN') return <ForbiddenState title={t('dsForbiddenTitle')} description={t('dsForbiddenDescription')} />;
    if (error?.code === 'SESSION_EXPIRED' || error?.code === 'INACTIVE_ACCOUNT') return null;
    const messageKey = (error ? AUTHENTICATION_LOG_ERROR_KEYS[error.code] : 'somethingWentWrong') as TranslationKey;
    return <ErrorState message={error?.message || t(messageKey)} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
  }

  if (!query.data) return null;

  return (
    <>
      {query.isError ? (
        <div className="mb-4">
          <RetryBanner message={t('adminAuthLogsLoadError')} retryLabel={t('retry')} onRetry={() => query.refetch()} />
        </div>
      ) : null}
      {children(query.data)}
    </>
  );
}

export function ListPagination<Row>({ result, onPageChange, t }: { result: SignInListResult<Row>; onPageChange: (page: number) => void; t: Translate }) {
  if (result.pagination.totalPages <= 1) return null;
  return (
    <div className="mt-4">
      <Pagination
        page={result.pagination.page}
        pageCount={result.pagination.totalPages}
        onPageChange={onPageChange}
        previousLabel={t('dsPreviousPage')}
        nextLabel={t('dsNextPage')}
      />
    </div>
  );
}

/** A big count with its label under it, e.g. "4 / OTPs sent", in a history dialog's summary. */
export function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border-subtle bg-surface-sunken/50 px-3 py-2">
      <dt className="text-xs text-text-tertiary">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold text-text-primary">{value}</dd>
    </div>
  );
}
