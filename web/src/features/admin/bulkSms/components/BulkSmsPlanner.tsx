import { useEffect, useState } from 'react';
import { useCampaignStageCodes } from '../../campaigns/hooks/useCampaigns';
import { Link } from 'react-router';
import { CheckCircle2, MessageSquare, Users } from 'lucide-react';
import type { RegisteredDateRange } from '../../../../../../shared/adminCandidates/registeredDates';
import { CountryFilterSelect } from '../../shared/CountryFilterSelect';
import { RegisteredDateRangeInputs } from '../../shared/RegisteredDateRangeInputs';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, Input, Pagination, Select, StatTile, ValidationMessage, type DataTableColumn } from '../../../../design-system';
import type { BulkSmsBatch, BulkSmsCandidateRow, BulkSmsCandidatesQuery, BulkSmsSentFilter, BulkSmsTemplate } from '../../../../lib/admin-bulk-sms-client';
import { BULK_SMS_ERROR_KEYS } from '../../../../../../shared/adminBulkSms/errorMessages';
import { smsMessageLabel, smsVariableLabelKey } from '../../../../../../shared/adminCandidateSms/messageLabels';
import { workflowStageLabelKey } from '../../../../../../shared/adminCandidates/workflowStageLabels';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { ExportCsvButton } from '../../exports/ExportCsvButton';
import { adminBulkSmsClient } from '../../../../lib/admin-bulk-sms-client';
import { useDebouncedValue } from '../../documentReviews/hooks/useDebouncedValue';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useBulkSmsCandidates } from '../hooks/useBulkSmsCandidates';
import { useBulkSmsTemplates } from '../hooks/useBulkSmsTemplates';
import { newBulkSmsIdempotencyKey, useStartBulkSms } from '../hooks/useStartBulkSms';

const PAGE_SIZE = 25;

const SENT_OPTIONS: { value: BulkSmsSentFilter; labelKey: TranslationKey }[] = [
  { value: 'not_sent', labelKey: 'adminBulkSmsShowNotSent' },
  { value: 'sent', labelKey: 'adminBulkSmsShowSent' },
  { value: 'all', labelKey: 'adminBulkSmsShowAll' },
];

const STATE_LABELS: Record<BulkSmsCandidateRow['smsState'], { key: TranslationKey; tone: 'neutral' | 'info' | 'success' }> = {
  not_sent: { key: 'adminBulkSmsStateNotSent', tone: 'neutral' },
  queued: { key: 'adminBulkSmsStateQueued', tone: 'info' },
  sent: { key: 'adminBulkSmsStateSent', tone: 'success' },
};

function stageName(code: string, t: (key: TranslationKey) => string): string {
  if (!code) return t('adminBulkCallStagePlaceholder');
  const key = workflowStageLabelKey(code);
  return key ? t(key) : code;
}

/** Today in Pakistan (YYYY-MM-DD): the default "send again if last sent before" day. */
function pakistanToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
}

/** What the system fills into the template, e.g. "Candidate name, Country", or that the text is fixed. */
function templateValues(template: BulkSmsTemplate, t: (key: TranslationKey) => string): string {
  if (template.variables.length === 0) return t('adminBulkSmsTemplateFixedText');
  return interpolate(t('adminBulkSmsTemplateFills'), { values: template.variables.map((name) => t(smsVariableLabelKey(name))).join(', ') });
}

/**
 * The bulk SMS page's working area: choose a message and any filters (each
 * optional, stage included), see who is still to be sent it (and who already
 * was), and start a batch for the next few -- at most the batch limit the
 * backend enforces. The backend sends them one by one at a steady pace.
 * "Already sent" (or "Everyone") sends it again to those last sent it before the
 * chosen day, so nobody gets it twice in one round. After a batch the list
 * refreshes, so another batch can be started for the rest.
 */
export function BulkSmsPlanner() {
  const { t, language } = useLanguage();
  const templates = useBulkSmsTemplates();
  const start = useStartBulkSms();
  const [messageCode, setMessageCode] = useState('');
  const [stageCode, setStageCode] = useState('');
  const stageCodes = useCampaignStageCodes(stageCode || undefined);
  const [sent, setSent] = useState<BulkSmsSentFilter>('not_sent');
  const [sentBefore, setSentBefore] = useState(pakistanToday);
  const [searchDraft, setSearchDraft] = useState('');
  const [batch, setBatch] = useState<{ countryCode?: string } & RegisteredDateRange>({});
  const search = useDebouncedValue(searchDraft.trim(), 400);
  const [page, setPage] = useState(1);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [started, setStarted] = useState<BulkSmsBatch | null>(null);

  useEffect(() => setPage(1), [messageCode, stageCode, sent, sentBefore, search]);

  const chosen = (templates.data ?? []).find((template) => template.messageCode === messageCode);
  const again = sent !== 'not_sent';
  const mode = { sent, ...(again ? { sentBefore } : {}) };
  const filters = { stageCode: stageCode || undefined, ...mode, search: search || undefined, ...batch };
  const query: BulkSmsCandidatesQuery | undefined = chosen ? { messageCode, ...filters, page, pageSize: PAGE_SIZE } : undefined;
  const candidates = useBulkSmsCandidates(query);
  const summary = candidates.data?.summary;
  const batchLimit = candidates.data?.batchLimit ?? 0;
  const perMinute = candidates.data?.perMinute ?? 0;
  const nextCount = summary ? Math.min(summary.remaining, batchLimit) : 0;
  const number = (value: number) => formatNumber(value, language);
  const messageName = (template: BulkSmsTemplate) => smsMessageLabel(template, t, language);

  const send = () => {
    if (!idempotencyKey) return;
    start.mutate(
      { messageCode, ...filters, limit: nextCount, idempotencyKey },
      {
        onSuccess: (created) => {
          setIdempotencyKey(null);
          setStarted(created);
        },
      }
    );
  };

  const columns: DataTableColumn<BulkSmsCandidateRow>[] = [
    { key: 'name', header: t('adminBulkCallColumnName'), render: (row) => <span className="font-medium text-text-primary">{row.fullName}</span> },
    { key: 'reference', header: t('adminBulkCallColumnRegistrationNumber'), render: (row) => row.registrationNumber ?? t('notAvailable') },
    { key: 'phone', header: t('adminBulkCallColumnPhone'), render: (row) => <span dir="ltr">{row.mobileNumber}</span> },
    { key: 'sms', header: t('adminBulkSmsColumnSms'), render: (row) => <Badge tone={STATE_LABELS[row.smsState].tone}>{t(STATE_LABELS[row.smsState].key)}</Badge> },
    {
      key: 'last',
      header: t('adminBulkSmsColumnLastSms'),
      render: (row) => (row.lastSms ? formatDate(row.lastSms.sentAt ?? row.lastSms.createdAt, language, { dateStyle: 'medium', timeStyle: 'short' }) : t('notAvailable')),
    },
  ];

  const startError = start.isError ? start.error : undefined;
  const startErrorMessage = startError ? startError.message || t((BULK_SMS_ERROR_KEYS[startError.code] ?? 'somethingWentWrong') as TranslationKey) : undefined;
  const minutes = perMinute > 0 ? Math.max(1, Math.ceil(nextCount / perMinute)) : 0;

  return (
    <>
      <Card className="mb-5 p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-subtle text-brand">
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-semibold text-text-primary">{t('adminBulkSmsPlannerTitle')}</h2>
            <p className="text-xs text-text-secondary">{t('adminBulkSmsPlannerDescription')}</p>
          </div>
        </div>
        <QueryStateView query={templates}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label={t('adminBulkSmsTemplateLabel')}
              helperText={chosen ? templateValues(chosen, t) : t('adminBulkSmsTemplateHint')}
              helperSize="xs"
              value={messageCode}
              onChange={(event) => setMessageCode(event.target.value)}
              options={[
                { value: '', label: t('adminBulkSmsTemplatePlaceholder') },
                ...(templates.data ?? []).map((template) => ({ value: template.messageCode, label: messageName(template) })),
              ]}
            />
            <Select
              label={t('adminBulkCallStageLabel')}
              helperText={t('adminBulkCallStageHint')}
              helperSize="xs"
              value={stageCode}
              onChange={(event) => setStageCode(event.target.value)}
              options={[{ value: '', label: t('adminBulkCallStagePlaceholder') }, ...stageCodes.map((code) => ({ value: code, label: stageName(code, t) }))]}
            />
            <Select
              label={t('adminBulkCallShowLabel')}
              helperText={t('adminBulkSmsShowHint')}
              helperSize="xs"
              value={sent}
              onChange={(event) => setSent(event.target.value as BulkSmsSentFilter)}
              options={SENT_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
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
            {again ? (
              <Input
                type="date"
                label={t('adminBulkSmsSentBeforeLabel')}
                helperText={t('adminBulkSmsSentBeforeHint')}
                helperSize="xs"
                value={sentBefore}
                max={pakistanToday()}
                onChange={(event) => setSentBefore(event.target.value || pakistanToday())}
              />
            ) : null}
          </div>
          {templates.isSuccess && (templates.data ?? []).length === 0 ? <p className="mt-4 text-sm text-text-secondary">{t('adminBulkSmsNoTemplates')}</p> : null}
        </QueryStateView>
      </Card>

      {started ? (
        <Card className="mb-5 border-success p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />
              <div>
                <h2 className="font-semibold text-text-primary">{t('adminBulkSmsStartedTitle')}</h2>
                <p className="text-sm text-text-secondary">
                  {interpolate(t('adminBulkSmsStartedDescription'), {
                    count: number(started.selectedCount),
                    time: formatDate(started.sendsUntil, language, { timeStyle: 'short' }),
                  })}
                </p>
              </div>
            </div>
            <Link to={`/admin/bulk-sms/${encodeURIComponent(started.id)}`} className="text-sm font-semibold text-brand hover:underline">
              {t('adminBulkCallViewResults')}
            </Link>
          </div>
        </Card>
      ) : null}

      {!chosen ? (
        <EmptyState title={t('adminBulkCallEmptyTitle')} description={t('adminBulkSmsChooseFirst')} />
      ) : (
        <QueryStateView query={candidates}>
          {summary ? (
            <>
              <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile value={number(summary.matching)} label={t('adminBulkCallTileMatching')} className="bg-brand-subtle/45 text-brand" />
                <StatTile value={number(summary.sent)} label={t('adminBulkSmsTileSent')} className="bg-success-subtle/55 text-success-emphasis" />
                <StatTile value={number(summary.remaining)} label={t(sent === 'sent' ? 'adminBulkSmsTileAgain' : 'adminBulkSmsTileRemaining')} className="bg-warning-subtle/55 text-warning-emphasis" />
                <StatTile value={number(batchLimit)} label={t('adminBulkCallTileLimit')} className="bg-info-subtle/55 text-info-emphasis" />
              </div>
              <Card className="mb-5 p-5">
                {nextCount > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-text-primary">{interpolate(t('adminBulkSmsNextBatch'), { count: number(nextCount) })}</p>
                      <p className="mt-1 text-sm text-text-secondary">{interpolate(t('adminBulkSmsPace'), { perMinute: number(perMinute), minutes: number(minutes) })}</p>
                      {summary.remaining > batchLimit ? (
                        <p className="mt-1 text-sm text-text-secondary">{interpolate(t('adminBulkSmsMoreRemain'), { remaining: number(summary.remaining), count: number(nextCount) })}</p>
                      ) : null}
                    </div>
                    <Button
                      onClick={() => {
                        start.reset();
                        setIdempotencyKey(newBulkSmsIdempotencyKey());
                      }}
                      disabled={start.isPending}
                    >
                      <MessageSquare className="me-1.5 h-4 w-4" aria-hidden="true" />
                      {interpolate(t(sent === 'sent' ? 'adminBulkSmsAgainAction' : 'adminBulkSmsStartAction'), { count: number(nextCount) })}
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-text-secondary">{t('adminBulkSmsNothingLeft')}</p>
                )}
              </Card>
            </>
          ) : null}
          {(candidates.data?.candidates ?? []).length === 0 ? (
            <EmptyState title={t('adminBulkCallEmptyTitle')} description={t(sent === 'not_sent' ? 'adminBulkSmsEmptyNotSent' : 'adminBulkCallEmptyOther')} />
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1">
                <div className="flex items-center gap-2 text-sm text-text-secondary">
                  <Users className="h-4 w-4 text-brand" aria-hidden="true" />
                  <strong className="font-semibold text-text-primary">{number(candidates.data?.pagination.totalCount ?? 0)}</strong>
                </div>
                <ExportCsvButton download={() => adminBulkSmsClient.exportCandidates({ messageCode, ...filters })} />
              </div>
              <Card noPadding className="min-w-0 overflow-hidden">
                <DataTable columns={columns} rows={candidates.data?.candidates ?? []} getRowId={(row) => row.id} />
              </Card>
              {candidates.data && candidates.data.pagination.totalPages > 1 ? (
                <div className="mt-4">
                  <Pagination page={candidates.data.pagination.page} pageCount={candidates.data.pagination.totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
                </div>
              ) : null}
            </>
          )}
        </QueryStateView>
      )}

      <ConfirmDialog
        open={idempotencyKey !== null}
        onOpenChange={(open) => {
          if (!open) {
            setIdempotencyKey(null);
            start.reset();
          }
        }}
        title={t('adminBulkSmsConfirmTitle')}
        description={interpolate(t('adminBulkSmsConfirmDescription'), {
          count: number(nextCount),
          stage: stageName(stageCode, t),
          message: chosen ? messageName(chosen) : '',
        })}
        confirmLabel={t('adminBulkSmsConfirmAction')}
        cancelLabel={t('adminBulkCallCancelAction')}
        closeLabel={t('dsClose')}
        onConfirm={send}
        isConfirming={start.isPending}
      >
        {startErrorMessage ? <ValidationMessage>{startErrorMessage}</ValidationMessage> : null}
      </ConfirmDialog>
    </>
  );
}
