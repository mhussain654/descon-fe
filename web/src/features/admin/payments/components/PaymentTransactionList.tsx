import { useCallback, useEffect, useState } from 'react';
import { CountryFilterSelect } from '../../shared/CountryFilterSelect';
import { RegisteredDateRangeInputs } from '../../shared/RegisteredDateRangeInputs';
import { DateRangeField } from '../../shared/DateRangeField';
import { flightDateToday as pakistanToday } from '../../../../../../shared/adminCandidates/flightDate';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import { AlertTriangle, CalendarCheck, CircleDollarSign, Clock, CreditCard, WalletCards } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import {
  Badge,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  ForbiddenState,
  Input,
  LoadingState,
  OfflineState,
  Pagination,
  RetryBanner,
  Select,
  type DataTableColumn,
} from '../../../../design-system';
import { formatCurrency, formatDate } from '../../../../../../shared/i18n/locale';
import { ADMIN_PAYMENT_ERROR_KEYS } from '../../../../../../shared/adminPayments/errorMessages';
import {
  ADMIN_PAYMENT_STATUS_KEYS,
  ADMIN_PAYMENT_STATUS_TONES,
  RECONCILIATION_STATE_KEYS,
  RECONCILIATION_STATE_TONES,
} from '../../../../../../shared/adminPayments/paymentLabels';
import type {
  AdminPaymentStatus,
  PaymentListFilters,
  PaymentListSort,
  PaymentPaidTotal,
  PaymentStatusSummaryRow,
  PaymentSummary,
} from '../../../../lib/admin-payments-client';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { CategoryDonutChart, PAYMENT_STATUS_ICON } from '../../reports/components/ReportCharts';
import { ExportCsvButton } from '../../exports/ExportCsvButton';
import { adminPaymentsClient } from '../../../../lib/admin-payments-client';
import { useDebouncedUrlFilter } from '../../documentReviews/hooks/useDebouncedUrlFilter';
import { usePaymentList } from '../hooks/usePaymentList';
import { useAdminFee } from '../hooks/useAdminFee';
import { DEFAULT_PAGE_SIZE, readPaymentListStateFromSearchParams, writePaymentListStateToSearchParams } from '../paymentListUrlState';
import { ListFilterHeader } from '../../shared/ListFilterHeader';

const STATUSES: AdminPaymentStatus[] = ['checkout_pending', 'paid', 'failed', 'cancelled'];

// Literal class strings, not templated from a tone variable -- Tailwind's
// JIT scanner needs each class name written out in source (AGENTS.md).
const STATUS_TILE_CLASSNAME: Record<'success' | 'warning' | 'danger' | 'neutral', string> = {
  success: 'border-t-success bg-success-subtle/55 text-success-emphasis',
  warning: 'border-t-warning bg-warning-subtle/55 text-warning-emphasis',
  danger: 'border-t-danger bg-danger-subtle/55 text-danger-emphasis',
  neutral: 'border-t-border bg-surface-sunken text-text-secondary',
};

const SORT_OPTIONS: { value: PaymentListSort; labelKey: TranslationKey }[] = [
  { value: '-created_at', labelKey: 'adminFinancePaymentSortCreatedDesc' },
  { value: 'created_at', labelKey: 'adminFinancePaymentSortCreatedAsc' },
  { value: '-amount', labelKey: 'adminFinancePaymentSortAmountDesc' },
  { value: 'amount', labelKey: 'adminFinancePaymentSortAmountAsc' },
  { value: '-paid_at', labelKey: 'adminFinancePaymentSortPaidDesc' },
  { value: 'paid_at', labelKey: 'adminFinancePaymentSortPaidAsc' },
  { value: 'status_code', labelKey: 'adminFinancePaymentSortStatusAsc' },
  { value: '-status_code', labelKey: 'adminFinancePaymentSortStatusDesc' },
];

/** The finance workspace's transaction list: search, filters, sort and pagination, all backed by the URL -- mirrors CandidateListWorkspace.tsx's identical structure. No RequireStaffAuth permission prop on this route (view_payments OR manage_payments) -- gating happens here via the query's own FORBIDDEN state, same as AdminCandidateListPage. */
export function PaymentTransactionList() {
  const { t, language } = useLanguage();
  const { signOut } = useStaffAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const { filters, sort, page } = readPaymentListStateFromSearchParams(searchParams);

  const query = usePaymentList(filters, sort, page);

  useEffect(() => {
    if (query.error?.code === 'SESSION_EXPIRED') {
      signOut('expired');
    } else if (query.error?.code === 'INACTIVE_ACCOUNT') {
      signOut('manual');
    }
  }, [query.error, signOut]);

  const updateFilters = useCallback(
    (patch: Partial<PaymentListFilters>, nextSort: PaymentListSort | undefined = sort) => {
      const nextFilters = { ...filters, ...patch };
      setSearchParams(writePaymentListStateToSearchParams(nextFilters, nextSort, { ...page, number: 1 }));
    },
    [filters, sort, page, setSearchParams]
  );

  const [searchDraft, setSearchDraft] = useDebouncedUrlFilter(filters.search ?? '', (value) => updateFilters({ search: value || undefined }));

  const clearFilters = () => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams());
  };

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.status ||
      filters.providerCode ||
      filters.paymentTypeCode ||
      filters.currencyCode ||
      filters.createdFrom ||
      filters.createdTo ||
      filters.paidFrom ||
      filters.paidTo ||
      filters.reconciliationState ||
      filters.countryCode ||
      filters.registeredFrom ||
      filters.registeredTo ||
      sort
  );

  const columns: DataTableColumn<PaymentSummary>[] = [
    {
      key: 'candidate',
      header: t('adminFinancePaymentColumnCandidate'),
      render: (row) => (
        <div className="flex min-w-[220px] items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-subtle text-sm font-semibold text-brand">
            {row.candidate.fullName.trim().charAt(0).toUpperCase() || 'C'}
          </div>
          <div className="min-w-0">
            <Link to={`/admin/finance/payments/${row.id}`} className="block truncate font-semibold text-brand hover:underline">
              {row.candidate.fullName}
            </Link>
            <div className="mt-0.5 text-xs text-text-tertiary">{row.candidate.registrationNumber}</div>
          </div>
        </div>
      ),
    },
    { key: 'fee', header: t('adminFinancePaymentColumnFee'), render: (row) => formatCurrency(Number(row.feeAmount), language, row.currencyCode) },
    {
      key: 'kuickpayFee',
      header: t('adminFinancePaymentColumnKuickpayFee'),
      render: (row) => <span className="text-text-secondary">{formatCurrency(Number(row.kuickpayFeeAmount), language, row.currencyCode)}</span>,
    },
    {
      key: 'amount',
      header: t('adminFinancePaymentColumnCandidatePays'),
      render: (row) => <span className="font-semibold text-text-primary">{formatCurrency(Number(row.amount), language, row.currencyCode)}</span>,
    },
    {
      key: 'status',
      header: t('adminFinancePaymentColumnStatus'),
      render: (row) => <Badge tone={ADMIN_PAYMENT_STATUS_TONES[row.status]}>{t(ADMIN_PAYMENT_STATUS_KEYS[row.status])}</Badge>,
    },
    {
      key: 'provider',
      header: t('adminFinancePaymentColumnProvider'),
      render: (row) => <span className="capitalize text-text-secondary">{row.provider.replaceAll('_', ' ')}</span>,
    },
    {
      key: 'reconciliation',
      header: t('adminFinancePaymentColumnReconciliation'),
      render: (row) => (
        <Badge tone={RECONCILIATION_STATE_TONES[row.reconciliationState]}>{t(RECONCILIATION_STATE_KEYS[row.reconciliationState])}</Badge>
      ),
    },
    {
      key: 'submitted',
      header: t('adminFinancePaymentColumnSubmitted'),
      render: (row) => formatDate(row.createdAt, language, { dateStyle: 'medium', timeStyle: 'short' }),
    },
  ];

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      <div className="admin-page-hero relative mb-5 overflow-hidden rounded-2xl bg-brand shadow-md">
        <div aria-hidden="true" className="absolute -right-14 -top-20 h-52 w-52 rounded-full border-[28px] border-white/10" />
        <div aria-hidden="true" className="absolute -bottom-16 right-40 h-36 w-36 rounded-full bg-white/5" />
        <div className="relative flex items-center gap-4 px-6 py-7 lg:px-8">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white">
            <CreditCard className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="max-w-2xl">
            <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-white/70">{t('adminFinancePaymentEyebrow')}</p>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{t('adminFinancePaymentTitle')}</h1>
            <p className="mt-1 text-sm leading-6 text-white/80">{t('adminFinancePaymentSubtitle')}</p>
          </div>
        </div>
      </div>


      <MoneyTotalsCard paidTotal={query.data?.paidTotal} pendingTotal={query.data?.pendingTotal} t={t} language={language} />
      <PaymentStatusSummaryCard summary={query.data?.summary} t={t} />

      <Card noPadding className="mb-5 p-4 sm:p-5">
        <ListFilterHeader
          title={t('adminFinancePaymentFilterTitle')}
          description={t('adminFinancePaymentFilterSubtitle')}
          sort={{
            label: t('adminListSortLabel'),
            value: sort ?? '',
            options: [
              { value: '', label: t('adminFinancePaymentSortCreatedDesc') },
              ...SORT_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) })),
            ],
            onChange: (value) => updateFilters({}, (value || undefined) as PaymentListSort | undefined),
          }}
          advanced={{
            label: t('adminListAdvancedFilters'),
            open: showAdvancedFilters,
            onToggle: () => setShowAdvancedFilters((value) => !value),
            controls: 'payment-more-filters',
          }}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label={t('adminFinancePaymentSearchLabel')}
            placeholder={t('adminFinancePaymentSearchPlaceholder')}
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
          {/* On phones only search shows until "Advanced filters" is opened, like the other admin lists; wider screens always show these. */}
          <div id="payment-more-filters" className={showAdvancedFilters ? 'contents' : 'hidden sm:contents'}>
          {/* The day the fee was paid, in Pakistan time: "who paid today" is both dates set to today. */}
          <DateRangeField
            label={t('adminFinancePaymentFilterPaidDate')}
            fromLabel={t('adminFinancePaymentFilterPaidFrom')}
            toLabel={t('adminFinancePaymentFilterPaidTo')}
            value={{ from: filters.paidFrom, to: filters.paidTo }}
            onChange={(patch) => updateFilters('from' in patch ? { paidFrom: patch.from } : { paidTo: patch.to })}
          />
          {/* The candidate's country and registered dates: one import batch's payments. */}
          <CountryFilterSelect value={filters.countryCode} onChange={(countryCode) => updateFilters({ countryCode })} t={t} />
          <RegisteredDateRangeInputs value={filters} onChange={updateFilters} t={t} />
          <Select
            label={t('adminFinancePaymentFilterStatusLabel')}
            value={filters.status ?? ''}
            onChange={(event) => updateFilters({ status: (event.target.value || undefined) as AdminPaymentStatus | undefined })}
            options={[
              { value: '', label: t('adminFinancePaymentFilterAllStatuses') },
              ...STATUSES.map((status) => ({ value: status, label: t(ADMIN_PAYMENT_STATUS_KEYS[status]) })),
            ]}
          />
          <Select
            label={t('adminFinancePaymentFilterReconciliationLabel')}
            value={filters.reconciliationState ?? ''}
            onChange={(event) =>
              updateFilters({ reconciliationState: (event.target.value || undefined) as PaymentListFilters['reconciliationState'] })
            }
            options={[
              { value: '', label: t('adminFinancePaymentFilterAllReconciliationStates') },
              { value: 'open', label: t(RECONCILIATION_STATE_KEYS.open) },
              { value: 'resolved', label: t(RECONCILIATION_STATE_KEYS.resolved) },
              { value: 'clean', label: t(RECONCILIATION_STATE_KEYS.clean) },
            ]}
          />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button
            type="button"
            onClick={() => {
              const today = pakistanToday();
              updateFilters({ paidFrom: today, paidTo: today });
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-sm font-medium text-brand transition-colors hover:border-brand/40 hover:bg-brand-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CalendarCheck className="h-4 w-4" aria-hidden="true" />
            {t('adminFinancePaymentFilterPaidToday')}
          </button>
        </div>
        {showAdvancedFilters ? <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            label={t('adminFinancePaymentFilterProviderLabel')}
            value={filters.providerCode ?? ''}
            onChange={(event) => updateFilters({ providerCode: event.target.value || undefined })}
          />
          <Input
            label={t('adminFinancePaymentFilterPaymentTypeLabel')}
            value={filters.paymentTypeCode ?? ''}
            onChange={(event) => updateFilters({ paymentTypeCode: event.target.value || undefined })}
          />
          <Input
            label={t('adminFinancePaymentFilterCurrencyLabel')}
            value={filters.currencyCode ?? ''}
            onChange={(event) => updateFilters({ currencyCode: event.target.value || undefined })}
          />
          <Input
            type="date"
            label={t('adminFinancePaymentFilterCreatedFromLabel')}
            value={filters.createdFrom ?? ''}
            onChange={(event) => updateFilters({ createdFrom: event.target.value || undefined })}
          />
          <Input
            type="date"
            label={t('adminFinancePaymentFilterCreatedToLabel')}
            value={filters.createdTo ?? ''}
            onChange={(event) => updateFilters({ createdTo: event.target.value || undefined })}
          />
        </div> : null}
        {hasActiveFilters ? (
          <div className="mt-4">
            <button type="button" onClick={clearFilters} className="text-sm font-medium text-brand hover:underline">
              {t('adminFinancePaymentClearFilters')}
            </button>
          </div>
        ) : null}
      </Card>

      <div className="mb-3 flex justify-end">
        <ExportCsvButton download={() => adminPaymentsClient.exportPayments(filters, sort)} disabled={!query.data?.pagination?.totalCount} />
      </div>

      <ListContent
        query={query}
        columns={columns}
        page={page}
        onPageChange={(number) => setSearchParams(writePaymentListStateToSearchParams(filters, sort, { ...page, number }))}
        hasActiveFilters={hasActiveFilters}
        t={t}
        language={language}
      />
    </div>
  );
}

type Translate = (key: TranslationKey) => string;
type Language = Parameters<typeof formatCurrency>[1];

/** The fees paid and still pending under the list's filters. Fees leave out KuickPay's voucher charge, which the candidate pays and KuickPay keeps. */
function MoneyTotalsCard({ paidTotal, pendingTotal, t, language }: { paidTotal?: PaymentPaidTotal | null; pendingTotal?: PaymentPaidTotal | null; t: Translate; language: Language }) {
  const fee = useAdminFee();
  if (!paidTotal && !pendingTotal) return null;
  const kuickpayFee =
    fee.data && Number(fee.data.kuickpayVoucherFee) > 0 ? formatCurrency(Number(fee.data.kuickpayVoucherFee), language, fee.data.currencyCode) : null;
  return (
    <Card noPadding className="mb-5 p-4 sm:p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {paidTotal ? (
          <MoneyTotal
            tone="success"
            title={t('adminFinancePaymentPaidTotalTitle')}
            countText={interpolate(t('adminFinancePaymentPaidTotalCandidates'), { count: paidTotal.candidateCount })}
            total={paidTotal}
            t={t}
            language={language}
          />
        ) : null}
        {pendingTotal ? (
          <MoneyTotal
            tone="warning"
            title={t('adminFinancePaymentPendingTotalTitle')}
            countText={interpolate(t('adminFinancePaymentPendingTotalCandidates'), { count: pendingTotal.candidateCount })}
            total={pendingTotal}
            t={t}
            language={language}
          />
        ) : null}
      </div>
      <p className="mt-4 border-t border-border pt-3 text-xs text-text-tertiary">
        {kuickpayFee ? interpolate(t('adminFinancePaymentKuickpayNote'), { amount: kuickpayFee }) : t('adminFinancePaymentKuickpayNoteNoAmount')}{' '}
        {t('adminFinancePaymentPaidTotalScope')}
      </p>
    </Card>
  );
}

// Literal class strings so Tailwind's scanner finds them (AGENTS.md).
const MONEY_TOTAL_ICON_CLASSNAME = {
  success: 'bg-success-subtle text-success-emphasis',
  warning: 'bg-warning-subtle text-warning-emphasis',
} as const;

function MoneyTotal({
  tone,
  title,
  countText,
  total,
  t,
  language,
}: {
  tone: keyof typeof MONEY_TOTAL_ICON_CLASSNAME;
  title: string;
  countText: string;
  total: PaymentPaidTotal;
  t: Translate;
  language: Language;
}) {
  const Icon = tone === 'success' ? WalletCards : Clock;
  const sum = (field: 'amount' | 'kuickpayFeeAmount') =>
    total.amounts.length > 0
      ? total.amounts.map((row) => formatCurrency(Number(row[field]), language, row.currencyCode)).join(' · ')
      : formatCurrency(0, language, 'PKR');
  const hasKuickpayFees = total.amounts.some((row) => Number(row.kuickpayFeeAmount) > 0);
  return (
    <section aria-label={title} className="flex items-start gap-4">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${MONEY_TOTAL_ICON_CLASSNAME[tone]}`}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold text-text-secondary">{title}</h2>
        <p className="mt-0.5 text-2xl font-semibold tracking-tight text-text-primary">{sum('amount')}</p>
        <p className="mt-0.5 text-sm text-text-secondary">{countText}</p>
        {hasKuickpayFees ? (
          <p className="mt-0.5 text-xs text-text-tertiary">{interpolate(t('adminFinancePaymentKuickpayFeesLine'), { amount: sum('kuickpayFeeAmount') })}</p>
        ) : null}
      </div>
    </section>
  );
}

function PaymentStatusSummaryCard({ summary, t }: { summary?: PaymentStatusSummaryRow[]; t: (key: TranslationKey) => string }) {
  if (!summary || summary.length === 0) return null;

  const hasAnyCount = summary.some((row) => row.count > 0);
  if (!hasAnyCount) return null;

  return (
    <Card noPadding className="mb-5 p-4 sm:p-5">
      <h2 className="mb-3 font-semibold text-text-primary">{t('adminFinancePaymentStatusSummaryTitle')}</h2>
      <div className="grid items-center gap-5 sm:grid-cols-[170px_minmax(0,1fr)]">
        {/* Phones skip the donut: the tiles below carry the same numbers. */}
        <div className="relative mx-auto hidden sm:block">
          <CategoryDonutChart
            data={summary.map((row) => ({
              key: row.code,
              label: t(ADMIN_PAYMENT_STATUS_KEYS[row.code]),
              value: row.count,
              tone: ADMIN_PAYMENT_STATUS_TONES[row.code],
            }))}
          />
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-bold tracking-tight text-text-primary">{summary.reduce((sum, row) => sum + row.count, 0)}</span>
            <span className="text-[11px] font-medium text-text-tertiary">{t('adminFinancePaymentTransactionsLabel')}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {summary.map((row) => {
            const Icon = PAYMENT_STATUS_ICON[row.code];
            const tone = ADMIN_PAYMENT_STATUS_TONES[row.code];
            return (
              <div key={row.code} className={`rounded-xl border border-t-4 p-3 shadow-sm sm:p-4 ${STATUS_TILE_CLASSNAME[tone]}`}>
                <div className="mb-1.5 flex items-center justify-between gap-3 sm:mb-3">
                  <span className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{t(ADMIN_PAYMENT_STATUS_KEYS[row.code])}</span>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="text-2xl font-semibold text-text-primary">{row.count}</div>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

interface ListContentProps {
  query: ReturnType<typeof usePaymentList>;
  columns: DataTableColumn<PaymentSummary>[];
  page: { number?: number; size?: number };
  onPageChange: (page: number) => void;
  hasActiveFilters: boolean;
  t: (key: TranslationKey) => string;
  language: Parameters<typeof formatCurrency>[1];
}

function ListContent({ query, columns, page, onPageChange, hasActiveFilters, t, language }: ListContentProps) {
  if (query.isLoading) {
    return <LoadingState message={t('loading')} />;
  }

  if (query.isError && !query.data) {
    const error = query.error;
    if (error?.code === 'OFFLINE') {
      return (
        <OfflineState title={t('dsOfflineTitle')} description={t('dsOfflineDescription')} retryLabel={t('retry')} onRetry={() => query.refetch()} />
      );
    }
    if (error?.code === 'FORBIDDEN') {
      return <ForbiddenState title={t('dsForbiddenTitle')} description={t('dsForbiddenDescription')} />;
    }
    if (error?.code === 'SESSION_EXPIRED' || error?.code === 'INACTIVE_ACCOUNT') {
      // signOut() (triggered above) hands off to RequireStaffAuth's own redirect -- nothing further to render here.
      return null;
    }
    const messageKey = (error ? ADMIN_PAYMENT_ERROR_KEYS[error.code] : 'somethingWentWrong') as TranslationKey;
    return <ErrorState message={error?.message || t(messageKey)} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
  }

  const result = query.data;
  const items = result?.items ?? [];
  const pagination = result?.pagination;

  if (items.length === 0) {
    return hasActiveFilters ? (
      <EmptyState title={t('adminFinancePaymentEmptyFilteredTitle')} description={t('adminFinancePaymentEmptyFilteredDescription')} />
    ) : (
      <EmptyState title={t('adminFinancePaymentEmptyTitle')} description={t('adminFinancePaymentEmptyDescription')} />
    );
  }

  return (
    <div>
      {query.isError ? (
        <div className="mb-4">
          <RetryBanner message={t('adminFinancePaymentLoadError')} retryLabel={t('retry')} onRetry={() => query.refetch()} />
        </div>
      ) : null}
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border border-t-4 border-t-brand bg-brand-subtle/55 flex items-center gap-3 px-3 py-3 shadow-sm sm:block sm:px-4 sm:py-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-raised/75 sm:mb-2 text-brand"><WalletCards className="h-4 w-4" aria-hidden="true" /></div>
          <div className="min-w-0">
            <div className="text-xl font-bold text-brand sm:text-2xl">{pagination?.totalCount ?? items.length}</div>
            <div className="text-xs font-semibold text-text-secondary">{t('adminFinancePaymentTransactionsLabel')}</div>
          </div>
        </div>
        <div className="rounded-xl border border-border border-t-4 border-t-success bg-success-subtle/65 flex items-center gap-3 px-3 py-3 shadow-sm sm:block sm:px-4 sm:py-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-raised/75 sm:mb-2 text-success-emphasis"><CircleDollarSign className="h-4 w-4" aria-hidden="true" /></div>
          <div className="min-w-0">
            <div className="text-xl font-bold text-success-emphasis sm:text-2xl">
              {formatCurrency(items.filter((item) => item.status === 'paid').reduce((total, item) => total + Number(item.feeAmount), 0), language, items[0]?.currencyCode ?? 'PKR')}
            </div>
            <div className="text-xs font-semibold text-text-secondary">{t('adminFinancePaymentVisiblePaidLabel')}</div>
          </div>
        </div>
        <div className="rounded-xl border border-border border-t-4 border-t-danger bg-danger-subtle/65 flex items-center gap-3 px-3 py-3 shadow-sm sm:block sm:px-4 sm:py-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-raised/75 sm:mb-2 text-danger-emphasis"><AlertTriangle className="h-4 w-4" aria-hidden="true" /></div>
          <div className="min-w-0">
            <div className="text-xl font-bold text-danger-emphasis sm:text-2xl">
              {items.filter((item) => item.status === 'failed' || item.reconciliationState === 'open').length}
            </div>
            <div className="text-xs font-semibold text-text-secondary">{t('adminFinancePaymentVisibleAttentionLabel')}</div>
          </div>
        </div>
      </div>
      <Card noPadding className="min-w-0 overflow-hidden [&_tbody_tr:nth-child(even)]:bg-surface-sunken/45 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-brand-subtle/40">
        <DataTable columns={columns} rows={items} getRowId={(row) => row.id} />
      </Card>
      {pagination ? (
        <div className="mt-4">
          <Pagination
            page={pagination.page || page.number || 1}
            pageCount={pagination.totalPages}
            onPageChange={onPageChange}
            previousLabel={t('dsPreviousPage')}
            nextLabel={t('dsNextPage')}
          />
        </div>
      ) : null}
    </div>
  );
}
