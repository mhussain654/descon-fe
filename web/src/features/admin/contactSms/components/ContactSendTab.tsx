import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, MessageSquare, Users } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, FilterChip, Input, Pagination, Select, StatTile, ValidationMessage, type DataTableColumn } from '../../../../design-system';
import type { Contact, ContactSentFilter, ContactSmsBatch, ContactSmsTemplate } from '../../../../lib/admin-contact-sms-client';
import type { SmsLocale } from '../../../../../../shared/adminCandidateSms/types';
import { smsMessageLabel } from '../../../../../../shared/adminCandidateSms/messageLabels';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useDebouncedValue } from '../../documentReviews/hooks/useDebouncedValue';
import {
  CONTACTS_PAGE_SIZE,
  newContactSmsIdempotencyKey,
  useContactGroups,
  useContacts,
  useContactSmsBatches,
  useContactSmsTemplates,
  useRemoveMember,
  useStartContactSms,
} from '../hooks/useContactSms';
import { contactSmsErrorMessage } from './ContactGroupsTab';

const LOCALE_KEYS: Record<SmsLocale, TranslationKey> = { en: 'adminContactSmsLanguageEn', ur: 'adminContactSmsLanguageUr' };
const SENT_OPTIONS: { value: ContactSentFilter; labelKey: TranslationKey }[] = [
  { value: 'not_sent', labelKey: 'adminBulkSmsShowNotSent' },
  { value: 'sent', labelKey: 'adminBulkSmsShowSent' },
  { value: 'all', labelKey: 'adminBulkSmsShowAll' },
];
const STATE_LABELS: Record<NonNullable<Contact['smsState']>, { key: TranslationKey; tone: 'neutral' | 'info' | 'success' }> = {
  not_sent: { key: 'adminBulkSmsStateNotSent', tone: 'neutral' },
  queued: { key: 'adminBulkSmsStateQueued', tone: 'info' },
  sent: { key: 'adminBulkSmsStateSent', tone: 'success' },
};

/**
 * Send: choose who -- one or several groups (none = everyone), a search and a
 * campaign -- and the message and its language; then text all of them still
 * to be sent it, or only the contacts ticked. Sent one every few seconds in
 * the Bulk SMS queue; nobody gets the same message twice unless it failed.
 */
export function ContactSendTab({ groupIds, onGroupsChange }: { groupIds: string[]; onGroupsChange: (groupIds: string[]) => void }) {
  const { t, language } = useLanguage();
  const groups = useContactGroups();
  const templates = useContactSmsTemplates();
  const batches = useContactSmsBatches();
  const start = useStartContactSms();
  const removeMember = useRemoveMember();
  const [searchDraft, setSearchDraft] = useState('');
  const search = useDebouncedValue(searchDraft.trim(), 400);
  const [campaign, setCampaign] = useState('');
  const [messageCode, setMessageCode] = useState('');
  const [locale, setLocale] = useState<SmsLocale | ''>('');
  const [sent, setSent] = useState<ContactSentFilter>('not_sent');
  const [page, setPage] = useState(1);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [started, setStarted] = useState<ContactSmsBatch | null>(null);
  const number = (value: number) => formatNumber(value, language);
  const messageName = (template: ContactSmsTemplate) => smsMessageLabel(template, t, language);

  const groupKey = groupIds.join(',');
  const chosen = (templates.data ?? []).find((template) => template.messageCode === messageCode);
  const query = useMemo(
    () => ({ groupIds, search: search || undefined, campaign: campaign || undefined, messageCode: messageCode || undefined, sent, page, pageSize: CONTACTS_PAGE_SIZE }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- groupIds is compared by value through groupKey
    [groupKey, search, campaign, messageCode, sent, page]
  );
  const contacts = useContacts(query);

  // A new audience starts on page one with nothing ticked; choosing another message keeps the ticks.
  useEffect(() => {
    setPage(1);
    setTicked(new Set());
  }, [groupKey, search, campaign, sent]);
  useEffect(() => setPage(1), [messageCode]);
  // Urdu first when the message has it, since most contacts read Urdu; the developer can switch.
  useEffect(() => {
    setLocale(chosen ? (chosen.locales.includes('ur') ? 'ur' : chosen.locales[0] ?? '') : '');
  }, [chosen]);

  const result = contacts.data;
  const summary = result?.summary;
  const batchLimit = result?.batchLimit ?? 500;
  const remaining = summary?.remaining ?? 0;
  const tickedCount = ticked.size;
  const nextCount = tickedCount > 0 ? Math.min(tickedCount, batchLimit) : Math.min(remaining, batchLimit);
  const minutes = Math.max(1, Math.ceil(nextCount / (result?.perMinute ?? 20)));
  const singleGroup = groupIds.length === 1 ? (groups.data ?? []).find((group) => group.id === groupIds[0]) : undefined;
  const pageRows = result?.contacts ?? [];
  const allOnPageTicked = pageRows.length > 0 && pageRows.every((contact) => ticked.has(contact.id));

  const toggleGroup = (id: string) => onGroupsChange(groupIds.includes(id) ? groupIds.filter((value) => value !== id) : [...groupIds, id]);
  const toggleTick = (id: string) =>
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const togglePage = () =>
    setTicked((current) => {
      const next = new Set(current);
      pageRows.forEach((contact) => (allOnPageTicked ? next.delete(contact.id) : next.add(contact.id)));
      return next;
    });

  const send = () => {
    if (!idempotencyKey || !chosen || !locale) return;
    start.mutate(
      {
        messageCode,
        locale,
        limit: nextCount,
        groupIds,
        search: search || undefined,
        campaign: campaign || undefined,
        contactIds: tickedCount > 0 ? [...ticked] : undefined,
        idempotencyKey,
      },
      {
        onSuccess: (batch) => {
          setStarted(batch);
          setIdempotencyKey(null);
          setTicked(new Set());
        },
      }
    );
  };

  const columns: DataTableColumn<Contact>[] = [
    {
      key: 'tick',
      header: t('adminContactSmsColumnSelect'),
      render: (contact) => (
        <input
          type="checkbox"
          className="h-4 w-4 accent-brand"
          checked={ticked.has(contact.id)}
          onChange={() => toggleTick(contact.id)}
          aria-label={interpolate(t('adminContactSmsTickContact'), { name: contact.fullName ?? contact.mobileNumber })}
        />
      ),
    },
    { key: 'name', header: t('adminContactSmsColumnName'), render: (contact) => contact.fullName ?? <span className="text-text-tertiary">—</span>, phone: 'title' },
    { key: 'mobile', header: t('adminContactSmsColumnMobile'), render: (contact) => <span dir="ltr">{contact.mobileNumber}</span> },
    { key: 'campaign', header: t('adminContactSmsColumnCampaign'), render: (contact) => contact.campaignName ?? '—' },
    {
      key: 'groups',
      header: t('adminContactSmsColumnGroups'),
      render: (contact) => (contact.groups.length > 0 ? contact.groups.map((group) => group.name).join(', ') : '—'),
    },
    ...(chosen
      ? [
          {
            key: 'sms',
            header: t('adminContactSmsColumnSms'),
            render: (contact: Contact) => {
              const state = STATE_LABELS[contact.smsState ?? 'not_sent'];
              return <Badge tone={state.tone}>{t(state.key)}</Badge>;
            },
          },
        ]
      : []),
    ...(singleGroup
      ? [
          {
            key: 'remove',
            header: t('adminContactSmsColumnActions'),
            render: (contact: Contact) => (
              <Button size="sm" variant="outline" loading={removeMember.isPending && removeMember.variables?.contactId === contact.id} onClick={() => removeMember.mutate({ groupId: singleGroup.id, contactId: contact.id })}>
                {t('adminContactSmsRemoveFromGroup')}
              </Button>
            ),
          },
        ]
      : []),
  ];

  const batchColumns: DataTableColumn<ContactSmsBatch>[] = [
    {
      key: 'message',
      header: t('adminContactSmsColumnMessage'),
      render: (batch) => {
        const template = (templates.data ?? []).find((item) => item.messageCode === batch.messageCode);
        return template ? messageName(template) : batch.messageName ?? batch.messageCode;
      },
    },
    {
      key: 'progress',
      header: t('adminContactSmsColumnProgress'),
      render: (batch) =>
        interpolate(t('adminContactSmsBatchProgress'), {
          sent: number(batch.counts.sent),
          pending: number(batch.counts.pending),
          failed: number(batch.counts.failed + batch.counts.skipped),
        }),
    },
    { key: 'by', header: t('adminContactSmsColumnBy'), render: (batch) => staffActorLabel(batch.createdBy, t) },
    { key: 'at', header: t('adminContactSmsColumnStarted'), render: (batch) => formatDate(batch.createdAt, language, { dateStyle: 'medium', timeStyle: 'short' }) },
  ];

  return (
    <>
      <Card className="mb-5 p-5">
        <h2 className="font-semibold text-text-primary">{t('adminContactSmsAudienceTitle')}</h2>
        <p className="mb-3 text-xs text-text-secondary">{t('adminContactSmsAudienceDescription')}</p>
        <QueryStateView query={groups}>
          <div className="mb-4 flex flex-wrap gap-2" aria-label={t('adminContactSmsColumnGroups')}>
            <FilterChip selected={groupIds.length === 0} onClick={() => onGroupsChange([])}>
              {t('adminContactSmsAllContacts')}
            </FilterChip>
            {(groups.data ?? []).map((group) => (
              <FilterChip key={group.id} selected={groupIds.includes(group.id)} onClick={() => toggleGroup(group.id)}>
                {group.name} · {number(group.memberCount)}
              </FilterChip>
            ))}
          </div>
        </QueryStateView>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Input label={t('adminContactSmsSearchLabel')} placeholder={t('adminContactSmsSearchPlaceholder')} value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} />
          <Select
            label={t('adminContactSmsColumnCampaign')}
            value={campaign}
            onChange={(event) => setCampaign(event.target.value)}
            options={[{ value: '', label: t('adminContactSmsAllCampaigns') }, ...(result?.campaigns ?? []).map((name) => ({ value: name, label: name }))]}
          />
          <Select
            label={t('adminBulkSmsTemplateLabel')}
            helperText={t('adminContactSmsTemplateHint')}
            helperSize="xs"
            value={messageCode}
            onChange={(event) => setMessageCode(event.target.value)}
            options={[{ value: '', label: t('adminBulkSmsTemplatePlaceholder') }, ...(templates.data ?? []).map((template) => ({ value: template.messageCode, label: messageName(template) }))]}
          />
          <Select
            label={t('adminContactSmsLanguageLabel')}
            value={locale}
            disabled={!chosen}
            onChange={(event) => setLocale(event.target.value as SmsLocale)}
            options={(chosen?.locales ?? []).map((value) => ({ value, label: t(LOCALE_KEYS[value]) }))}
          />
          {chosen ? (
            <Select
              label={t('adminBulkCallShowLabel')}
              value={sent}
              onChange={(event) => setSent(event.target.value as ContactSentFilter)}
              options={SENT_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
            />
          ) : null}
        </div>
        {templates.isSuccess && (templates.data ?? []).length === 0 ? <p className="mt-4 text-sm text-text-secondary">{t('adminContactSmsNoTemplates')}</p> : null}
      </Card>

      {summary ? (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile value={number(summary.matching)} label={t('adminContactSmsTileMatching')} className="bg-brand-subtle/45 text-brand" />
          <StatTile value={chosen && summary.sent !== undefined ? number(summary.sent) : '—'} label={t('adminContactSmsTileSent')} className="bg-success-subtle/55 text-success-emphasis" />
          <StatTile value={chosen ? number(remaining) : '—'} label={t('adminContactSmsTileRemaining')} className="bg-warning-subtle/55 text-warning-emphasis" />
          <StatTile value={number(tickedCount)} label={t('adminContactSmsTileTicked')} className="bg-info-subtle/55 text-info-emphasis" />
        </div>
      ) : null}

      {chosen ? (
        <Card className="mb-5 p-5">
          {nextCount > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-semibold text-text-primary">
                  {interpolate(t(tickedCount > 0 ? 'adminContactSmsNextTicked' : 'adminContactSmsNextBatch'), { count: number(nextCount) })}
                </p>
                <p className="mt-1 text-sm text-text-secondary">{interpolate(t('adminBulkSmsPace'), { perMinute: number(result?.perMinute ?? 20), minutes: number(minutes) })}</p>
                {tickedCount === 0 && remaining > batchLimit ? (
                  <p className="mt-1 text-sm text-text-secondary">{interpolate(t('adminContactSmsMoreRemain'), { remaining: number(remaining), count: number(nextCount) })}</p>
                ) : null}
                {summary?.missingName ? (
                  <p className="mt-1 text-sm text-warning-emphasis">{interpolate(t('adminContactSmsMissingName'), { count: number(summary.missingName) })}</p>
                ) : null}
              </div>
              <Button
                onClick={() => {
                  start.reset();
                  setIdempotencyKey(newContactSmsIdempotencyKey());
                }}
                disabled={!locale || start.isPending}
              >
                <MessageSquare className="me-1.5 h-4 w-4" aria-hidden="true" />
                {interpolate(t('adminContactSmsSendAction'), { count: number(nextCount) })}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-text-secondary">{t('adminContactSmsNothingLeft')}</p>
          )}
        </Card>
      ) : (
        <p className="mb-5 px-1 text-sm text-text-secondary">{t('adminContactSmsChooseMessage')}</p>
      )}

      {started ? (
        <Card className="mb-5 border-success p-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />
            <p role="status" className="text-sm text-text-primary">
              {interpolate(t('adminBulkSmsStartedDescription'), { count: number(started.selectedCount), time: formatDate(started.sendsUntil, language, { timeStyle: 'short' }) })}
            </p>
          </div>
        </Card>
      ) : null}

      <QueryStateView query={contacts}>
        {pageRows.length === 0 ? (
          <EmptyState title={t('adminContactSmsNoContactsTitle')} description={t('adminContactSmsNoMatchDescription')} />
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1 text-sm text-text-secondary">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-brand" aria-hidden="true" />
                <strong className="font-semibold text-text-primary">{number(result?.pagination.totalCount ?? 0)}</strong>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" className="h-4 w-4 accent-brand" checked={allOnPageTicked} onChange={togglePage} />
                  {t('adminContactSmsTickPage')}
                </label>
                {tickedCount > 0 ? (
                  <button type="button" onClick={() => setTicked(new Set())} className="font-medium text-brand hover:underline">
                    {interpolate(t('adminContactSmsClearTicked'), { count: number(tickedCount) })}
                  </button>
                ) : null}
              </div>
            </div>
            {removeMember.error ? <div className="mb-3"><ValidationMessage tone="error">{contactSmsErrorMessage(removeMember.error, t)}</ValidationMessage></div> : null}
            <Card noPadding className="min-w-0 overflow-hidden">
              <DataTable columns={columns} rows={pageRows} getRowId={(contact) => contact.id} />
            </Card>
            {result && result.pagination.totalPages > 1 ? (
              <div className="mt-4">
                <Pagination page={result.pagination.page} pageCount={result.pagination.totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
              </div>
            ) : null}
          </>
        )}
      </QueryStateView>

      {(batches.data ?? []).length > 0 ? (
        <>
          <h2 className="mb-3 mt-6 px-1 font-semibold text-text-primary">{t('adminContactSmsBatchesTitle')}</h2>
          <Card noPadding className="min-w-0 overflow-hidden">
            <DataTable columns={batchColumns} rows={batches.data ?? []} getRowId={(batch) => batch.id} />
          </Card>
        </>
      ) : null}

      <ConfirmDialog
        open={idempotencyKey !== null}
        onOpenChange={(open) => {
          if (!open) {
            setIdempotencyKey(null);
            start.reset();
          }
        }}
        title={t('adminContactSmsConfirmTitle')}
        description={interpolate(t('adminContactSmsConfirmDescription'), {
          count: number(nextCount),
          message: chosen ? messageName(chosen) : '',
          language: locale ? t(LOCALE_KEYS[locale]) : '',
        })}
        confirmLabel={t('adminBulkSmsConfirmAction')}
        cancelLabel={t('adminBulkCallCancelAction')}
        closeLabel={t('dsClose')}
        onConfirm={send}
        isConfirming={start.isPending}
      >
        {start.error ? <ValidationMessage>{contactSmsErrorMessage(start.error, t)}</ValidationMessage> : null}
      </ConfirmDialog>
    </>
  );
}
