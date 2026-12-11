import { useEffect, useState } from 'react';
import { useCampaignStageCodes } from '../../campaigns/hooks/useCampaigns';
import type { RegisteredDateRange } from '../../../../../../shared/adminCandidates/registeredDates';
import { CountryFilterSelect } from '../../shared/CountryFilterSelect';
import { RegisteredDateRangeInputs } from '../../shared/RegisteredDateRangeInputs';
import { Link } from 'react-router';
import { CheckCircle2, PhoneCall, Users } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, Input, Pagination, Select, StatTile, ValidationMessage, type DataTableColumn } from '../../../../design-system';
import type { BulkCallBatch, BulkCallCalledFilter, BulkCallCandidateRow, BulkCallCandidatesQuery } from '../../../../lib/admin-bulk-calls-client';
import { BULK_CALL_ERROR_KEYS } from '../../../../../../shared/adminBulkCalls/errorMessages';
import { bulkCallOutcomeText, bulkCallStateLabel, bulkCallStateTone } from '../../../../../../shared/adminBulkCalls/labels';
import { workflowStageLabelKey } from '../../../../../../shared/adminCandidates/workflowStageLabels';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { ExportCsvButton } from '../../exports/ExportCsvButton';
import { adminBulkCallsClient } from '../../../../lib/admin-bulk-calls-client';
import { useDebouncedValue } from '../../documentReviews/hooks/useDebouncedValue';
import { useBulkCallCandidates } from '../hooks/useBulkCallCandidates';
import { useRobocallVoices } from '../hooks/useRobocallVoices';
import { useStartBulkCall } from '../hooks/useStartBulkCall';
import { QueryStateView } from './QueryStateView';

const PAGE_SIZE = 25;
const CALLED_OPTIONS: { value: BulkCallCalledFilter; labelKey: TranslationKey }[] = [
  { value: 'not_called', labelKey: 'adminBulkCallShowNotCalled' },
  { value: 'called', labelKey: 'adminBulkCallShowCalled' },
  { value: 'all', labelKey: 'adminBulkCallShowAll' },
];

function stageName(code: string, t: (key: TranslationKey) => string): string {
  if (!code) return t('adminBulkCallStagePlaceholder');
  const key = workflowStageLabelKey(code);
  return key ? t(key) : code;
}

/** Today in Pakistan (YYYY-MM-DD): the default "call again if last called before" day. */
function pakistanToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
}

/**
 * The bulk-call page's working area: choose a call type and any filters (each
 * optional, stage included), see who is still to be called (and who already
 * was), and start a batch for the next few -- at most the batch limit the
 * backend enforces. "Already called" (or "Everyone") calls people again: those
 * last called before the chosen day, so nobody gets two calls in one round.
 * After a batch the list refreshes, so what is left is always visible and
 * another batch can be started for the rest.
 */
export function BulkCallPlanner() {
  const { t, language } = useLanguage();
  const voices = useRobocallVoices();
  const start = useStartBulkCall();
  const [stageCode, setStageCode] = useState('');
  const stageCodes = useCampaignStageCodes(stageCode || undefined);
  const [voiceId, setVoiceId] = useState('');
  const [called, setCalled] = useState<BulkCallCalledFilter>('not_called');
  const [calledBefore, setCalledBefore] = useState(pakistanToday);
  const [searchDraft, setSearchDraft] = useState('');
  // Country and registered dates narrow the call to one import batch.
  const [batch, setBatch] = useState<{ countryCode?: string } & RegisteredDateRange>({});
  const search = useDebouncedValue(searchDraft.trim(), 400);
  const [page, setPage] = useState(1);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [started, setStarted] = useState<BulkCallBatch | null>(null);

  // A changed selection starts again from the first page.
  useEffect(() => setPage(1), [stageCode, voiceId, called, calledBefore, search]);

  const activeVoices = (voices.data ?? []).filter((voice) => voice.active);
  const chosenVoice = activeVoices.find((voice) => voice.id === voiceId);
  const ready = chosenVoice !== undefined;
  const recalling = called !== 'not_called';
  const mode = { called, ...(recalling ? { calledBefore } : {}) };
  const query: BulkCallCandidatesQuery | undefined = ready
    ? { voiceId, stageCode: stageCode || undefined, ...mode, search: search || undefined, page, pageSize: PAGE_SIZE, ...batch }
    : undefined;
  const candidates = useBulkCallCandidates(query);

  const summary = candidates.data?.summary;
  const batchLimit = candidates.data?.batchLimit ?? 0;
  const nextCount = summary ? Math.min(summary.remaining, batchLimit) : 0;
  const number = (value: number) => formatNumber(value, language);

  const startBatch = () =>
    start.mutate(
      { voiceId, stageCode: stageCode || undefined, ...mode, limit: nextCount, search: search || undefined, ...batch },
      {
        onSuccess: (batch) => {
          setConfirmOpen(false);
          setStarted(batch);
        },
      }
    );

  const columns: DataTableColumn<BulkCallCandidateRow>[] = [
    { key: 'name', header: t('adminBulkCallColumnName'), render: (row) => <span className="font-medium text-text-primary">{row.fullName}</span> },
    { key: 'reference', header: t('adminBulkCallColumnRegistrationNumber'), render: (row) => row.registrationNumber ?? t('notAvailable') },
    { key: 'phone', header: t('adminBulkCallColumnPhone'), render: (row) => <span dir="ltr">{row.mobileNumber}</span> },
    {
      key: 'call',
      header: t('adminBulkCallColumnCall'),
      render: (row) => <Badge tone={bulkCallStateTone(row.callState)}>{bulkCallStateLabel(row.callState, t)}</Badge>,
    },
    {
      key: 'last',
      header: t('adminBulkCallColumnLastCall'),
      render: (row) =>
        row.lastCall
          ? [formatDate(row.lastCall.calledAt, language, { dateStyle: 'medium', timeStyle: 'short' }), bulkCallOutcomeText(row.lastCall.outcome, row.lastCall.outcomeReason, t)].filter(Boolean).join(' · ')
          : t('notAvailable'),
    },
  ];

  const startError = start.isError ? start.error : undefined;
  const startErrorMessage = startError ? startError.message || t((BULK_CALL_ERROR_KEYS[startError.code] ?? 'somethingWentWrong') as TranslationKey) : undefined;

  return (
    <>
      <Card className="mb-5 p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-subtle text-brand">
            <PhoneCall className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-semibold text-text-primary">{t('adminBulkCallPlannerTitle')}</h2>
            <p className="text-xs text-text-secondary">{t('adminBulkCallPlannerDescription')}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label={t('adminBulkCallStageLabel')}
            helperText={t('adminBulkCallStageHint')}
            helperSize="xs"
            value={stageCode}
            onChange={(event) => setStageCode(event.target.value)}
            options={[{ value: '', label: t('adminBulkCallStagePlaceholder') }, ...stageCodes.map((code) => ({ value: code, label: stageName(code, t) }))]}
          />
          <Select
            label={t('adminBulkCallVoiceLabel')}
            helperText={t('adminBulkCallVoiceHint')}
            helperSize="xs"
            value={voiceId}
            onChange={(event) => setVoiceId(event.target.value)}
            options={[
              { value: '', label: t('adminBulkCallVoicePlaceholder') },
              ...activeVoices.map((voice) => ({ value: voice.id, label: language === 'ur' && voice.nameUr ? voice.nameUr : voice.nameEn })),
            ]}
          />
          <Select
            label={t('adminBulkCallShowLabel')}
            helperText={t('adminBulkCallShowHint')}
            helperSize="xs"
            value={called}
            onChange={(event) => setCalled(event.target.value as BulkCallCalledFilter)}
            options={CALLED_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
          />
          <Input
            label={t('adminBulkCallSearchLabel')}
            placeholder={t('adminBulkCallSearchPlaceholder')}
            helperText={t('adminBulkCallSearchHint')}
            helperSize="xs"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
          <CountryFilterSelect
            helperText={t('adminBulkCallCountryHint')}
            value={batch.countryCode}
            onChange={(countryCode) => {
              setBatch((current) => ({ ...current, countryCode }));
              setPage(1);
            }}
            t={t}
          />
          <RegisteredDateRangeInputs
            helperText={t('adminBulkCallRegisteredHint')}
            value={batch}
            onChange={(patch) => {
              setBatch((current) => ({ ...current, ...patch }));
              setPage(1);
            }}
            t={t}
          />
          {recalling ? (
            <Input
              type="date"
              label={t('adminBulkCallCalledBeforeLabel')}
              helperText={t('adminBulkCallCalledBeforeHint')}
              helperSize="xs"
              value={calledBefore}
              max={pakistanToday()}
              onChange={(event) => setCalledBefore(event.target.value || pakistanToday())}
            />
          ) : null}
        </div>
        {voices.isSuccess && activeVoices.length === 0 ? <p className="mt-4 text-sm text-text-secondary">{t('adminBulkCallNoCallTypes')}</p> : null}
      </Card>

      {started ? (
        <Card className="mb-5 border-success p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />
              <div>
                <h2 className="font-semibold text-text-primary">{t('adminBulkCallStartedTitle')}</h2>
                <p className="text-sm text-text-secondary">{interpolate(t('adminBulkCallStartedDescription'), { count: number(started.selectedCount) })}</p>
              </div>
            </div>
            <Link to={`/admin/bulk-calls/${encodeURIComponent(started.id)}`} className="text-sm font-semibold text-brand hover:underline">
              {t('adminBulkCallViewResults')}
            </Link>
          </div>
        </Card>
      ) : null}

      {!ready ? (
        <EmptyState title={t('adminBulkCallEmptyTitle')} description={t('adminBulkCallChooseFirst')} />
      ) : (
        <QueryStateView query={candidates}>
          {summary ? (
            <>
              <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile value={number(summary.matching)} label={t('adminBulkCallTileMatching')} className="bg-brand-subtle/45 text-brand" />
                <StatTile value={number(summary.called)} label={t('adminBulkCallTileCalled')} className="bg-success-subtle/55 text-success-emphasis" />
                <StatTile
                  value={number(summary.remaining)}
                  label={t(called === 'called' ? 'adminBulkCallTileRecall' : 'adminBulkCallTileRemaining')}
                  className="bg-warning-subtle/55 text-warning-emphasis"
                />
                <StatTile value={number(batchLimit)} label={t('adminBulkCallTileLimit')} className="bg-info-subtle/55 text-info-emphasis" />
              </div>

              <Card className="mb-5 p-5">
                {nextCount > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-text-primary">{interpolate(t('adminBulkCallNextBatch'), { count: number(nextCount) })}</p>
                      {summary.remaining > batchLimit ? (
                        <p className="mt-1 text-sm text-text-secondary">
                          {interpolate(t('adminBulkCallMoreRemain'), { remaining: number(summary.remaining), count: number(nextCount) })}
                        </p>
                      ) : null}
                    </div>
                    <Button onClick={() => setConfirmOpen(true)} disabled={start.isPending}>
                      <PhoneCall className="me-1.5 h-4 w-4" aria-hidden="true" />
                      {interpolate(t(called === 'called' ? 'adminBulkCallRecallAction' : 'adminBulkCallStartAction'), { count: number(nextCount) })}
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-text-secondary">{t('adminBulkCallNothingLeft')}</p>
                )}
              </Card>
            </>
          ) : null}

          {(candidates.data?.candidates ?? []).length === 0 ? (
            <EmptyState title={t('adminBulkCallEmptyTitle')} description={t(called === 'not_called' ? 'adminBulkCallEmptyNotCalled' : 'adminBulkCallEmptyOther')} />
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1">
                <div className="flex items-center gap-2 text-sm text-text-secondary">
                  <Users className="h-4 w-4 text-brand" aria-hidden="true" />
                  <strong className="font-semibold text-text-primary">{number(candidates.data?.pagination.totalCount ?? 0)}</strong>
                </div>
                <ExportCsvButton download={() => adminBulkCallsClient.exportCandidates({ voiceId, stageCode: stageCode || undefined, ...mode, search: search || undefined, ...batch })} />
              </div>
              <Card noPadding className="min-w-0 overflow-hidden">
                <DataTable columns={columns} rows={candidates.data?.candidates ?? []} getRowId={(row) => row.id} />
              </Card>
              {candidates.data && candidates.data.pagination.totalPages > 1 ? (
                <div className="mt-4">
                  <Pagination
                    page={candidates.data.pagination.page}
                    pageCount={candidates.data.pagination.totalPages}
                    onPageChange={setPage}
                    previousLabel={t('dsPreviousPage')}
                    nextLabel={t('dsNextPage')}
                  />
                </div>
              ) : null}
            </>
          )}
        </QueryStateView>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          setConfirmOpen(open);
          if (!open) start.reset();
        }}
        title={t('adminBulkCallConfirmTitle')}
        description={interpolate(t('adminBulkCallConfirmDescription'), {
          count: number(nextCount),
          stage: stageName(stageCode, t),
          voice: chosenVoice ? (language === 'ur' && chosenVoice.nameUr ? chosenVoice.nameUr : chosenVoice.nameEn) : '',
        })}
        confirmLabel={t('adminBulkCallConfirmAction')}
        cancelLabel={t('adminBulkCallCancelAction')}
        closeLabel={t('dsClose')}
        onConfirm={startBatch}
        isConfirming={start.isPending}
      >
        {startErrorMessage ? <ValidationMessage>{startErrorMessage}</ValidationMessage> : null}
      </ConfirmDialog>
    </>
  );
}
