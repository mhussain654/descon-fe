import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRightLeft, ClipboardList, Users } from 'lucide-react';
import { formatCurrency, formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { bulkReasonLabelKey } from '../../../../../../shared/adminBulkStageUpdates/labels';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, Button, Card, DataTable, EmptyState, Input, Pagination, Select, ValidationMessage, type DataTableColumn } from '../../../../design-system';
import type { BulkStageCandidate, BulkStageChoice, BulkStageFilters } from '../../../../lib/admin-bulk-stage-updates-client';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useCrafts } from '../../candidates/hooks/useReferenceData';
import { useDebouncedValue } from '../../documentReviews/hooks/useDebouncedValue';
import {
  newBulkStageUpdateIdempotencyKey,
  useBulkStageCandidates,
  useBulkStagePreview,
  useBulkStageUpdate,
  useCreateBulkStageUpdate,
} from '../hooks/useBulkStageUpdates';
import { BulkStageConfirmDialog } from './BulkStageConfirmDialog';
import { BulkStageForm, defaultValues, evidenceFrom, missingFields } from './BulkStageForm';
import { BulkStageUpdateResult } from './BulkStageUpdateResult';

type Choices = Pick<BulkStageFilters, 'stageCode' | 'toStageCode' | 'craftCode'>;

/**
 * Move candidates: pick the stage they are at (and a craft, or search), the
 * next stage, fill in the values for all of them, then move the ticked ones.
 * One page holds up to 100, every movable one ticked; Select all / Unselect
 * all act on the page. Unticked candidates stay unticked while the page is
 * open. Held candidates (e.g. visa not issued, flight not left) are listed last
 * with the reason and cannot be ticked. Moved candidates leave the list, so the
 * next ones come up on page 1.
 */
export function BulkStageMover() {
  const { t, language } = useLanguage();
  const crafts = useCrafts();
  const [choices, setChoices] = useState<Choices>({});
  const [searchDraft, setSearchDraft] = useState('');
  const search = useDebouncedValue(searchDraft.trim(), 400) || undefined;
  const [page, setPage] = useState(1);
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [values, setValues] = useState<Record<string, string> | null>(null);
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [runningId, setRunningId] = useState<string>();

  const stagesQuery = useBulkStageCandidates({}, 1);
  const nextQuery = useBulkStageCandidates({ stageCode: choices.stageCode, craftCode: choices.craftCode, search }, 1);
  const nextStages = choices.stageCode ? nextQuery.data?.nextStages ?? [] : [];
  // With one next stage (most stages) it is picked for you.
  const toStageCode = choices.toStageCode ?? (nextStages.length === 1 ? nextStages[0].code : undefined);
  const listFilters: BulkStageFilters = { stageCode: choices.stageCode, toStageCode, craftCode: choices.craftCode, search };
  const list = useBulkStageCandidates(listFilters, page);
  const listReady = !!choices.stageCode && !!toStageCode;
  const data = listReady ? list.data : undefined;
  const rows = data?.candidates ?? [];
  const fields = data?.fields ?? [];
  const formValues = values ?? defaultValues(fields);

  const preview = useBulkStagePreview();
  const create = useCreateBulkStageUpdate();
  const running = useBulkStageUpdate(runningId);

  const number = (value: number) => formatNumber(value, language);
  const money = (value: string) => formatCurrency(Number(value), language, 'PKR', { maximumFractionDigits: 2 });

  const resetList = () => {
    setPage(1);
    setUnticked(new Set());
  };
  const choose = (patch: Choices) => {
    setChoices((current) => ({ ...current, ...patch }));
    resetList();
    // A different next stage asks for different values.
    if ('stageCode' in patch || 'toStageCode' in patch) {
      setValues(null);
      setShowErrors(false);
    }
  };
  const [lastSearch, setLastSearch] = useState(search);
  if (search !== lastSearch) {
    setLastSearch(search);
    resetList();
  }

  const movableRows = rows.filter((row) => row.movable);
  const selected = movableRows.filter((row) => !unticked.has(row.id));
  const toggle = (row: BulkStageCandidate) =>
    setUnticked((current) => {
      const next = new Set(current);
      if (next.has(row.id)) next.delete(row.id);
      else next.add(row.id);
      return next;
    });
  const tickAll = (ticked: boolean) =>
    setUnticked((current) => {
      const next = new Set(current);
      movableRows.forEach((row) => (ticked ? next.delete(row.id) : next.add(row.id)));
      return next;
    });

  const choice = (): BulkStageChoice => ({
    fromStageCode: choices.stageCode as string,
    toStageCode: toStageCode as string,
    candidateIds: selected.map((row) => row.id),
    evidence: evidenceFrom(formValues),
    note,
  });

  const review = () => {
    setShowErrors(true);
    if (missingFields(fields, formValues).length > 0 || selected.length === 0) return;
    create.reset();
    preview.mutate(choice(), { onSuccess: () => setConfirmOpen(true) });
  };

  const confirm = () =>
    create.mutate(
      { choice: choice(), idempotencyKey: newBulkStageUpdateIdempotencyKey() },
      {
        onSuccess: (update) => {
          setConfirmOpen(false);
          setRunningId(update.id);
          resetList();
        },
      }
    );

  const columns: DataTableColumn<BulkStageCandidate>[] = [
    {
      key: 'tick',
      header: t('adminBulkStageColumnTick'),
      headerClassName: 'w-10',
      render: (row) => (
        <input
          type="checkbox"
          className="h-4 w-4 accent-brand disabled:opacity-40"
          checked={row.movable && !unticked.has(row.id)}
          disabled={!row.movable}
          onChange={() => toggle(row)}
          aria-label={interpolate(t('adminBulkStageSelectCandidate'), { name: row.fullName })}
        />
      ),
    },
    {
      key: 'name',
      header: t('adminBulkStageColumnName'),
      render: (row) => (
        <div>
          <Link to={`/admin/candidates/${encodeURIComponent(row.id)}`} className="font-semibold text-brand hover:underline">
            {row.fullName}
          </Link>
          {row.holdReason ? (
            <div className="mt-1">
              <Badge tone="warning">{t(bulkReasonLabelKey(row.holdReason) as TranslationKey)}</Badge>
            </div>
          ) : null}
        </div>
      ),
    },
    { key: 'cnic', header: t('adminBulkStageColumnCnic'), render: (row) => <span dir="ltr" className="whitespace-nowrap">{row.cnic}</span> },
    {
      key: 'mobile',
      header: t('adminBulkStageColumnMobile'),
      render: (row) => (row.mobileNumber ? <span dir="ltr" className="whitespace-nowrap">{row.mobileNumber}</span> : t('notAvailable')),
    },
    { key: 'stage', header: t('adminBulkStageColumnStage'), render: (row) => row.currentStage.name },
    { key: 'craft', header: t('adminBulkStageColumnCraft'), render: (row) => row.craft?.name ?? t('notAvailable') },
    {
      key: 'passport',
      header: t('adminBulkStageColumnPassport'),
      render: (row) => (row.passportNumber ? <span dir="ltr">{row.passportNumber}</span> : t('notAvailable')),
    },
    { key: 'file', header: t('adminBulkStageColumnFileNumber'), render: (row) => row.registrationNumber ?? t('notAvailable') },
    {
      key: 'fee',
      header: t('adminBulkStageColumnFee'),
      render: (row) => (
        <span className="whitespace-nowrap">
          {money(row.onboardingFee.amount)}
          {row.onboardingFee.ownFee ? (
            <span className="ms-1">
              <Badge tone="brand">{t('adminBulkStageOwnFee')}</Badge>
            </span>
          ) : null}
        </span>
      ),
    },
  ];

  const toStageName = data?.toStage?.name ?? nextStages.find((stage) => stage.code === toStageCode)?.name ?? '';
  const nothingTicked = showErrors && selected.length === 0;
  const previewError = preview.isError ? preview.error.message || t('somethingWentWrong') : undefined;
  const createError = create.isError ? create.error.message || t('somethingWentWrong') : undefined;

  const stageFilters = (
    <QueryStateView query={stagesQuery}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label={t('adminBulkStageFromLabel')}
          value={choices.stageCode ?? ''}
          onChange={(event) => choose({ stageCode: event.target.value || undefined, toStageCode: undefined })}
          options={[
            { value: '', label: t('adminBulkStageChooseStage') },
            ...(stagesQuery.data?.fromStages ?? []).map((stage) => ({ value: stage.code, label: stage.name })),
          ]}
        />
        <Select
          label={t('adminBulkStageToLabel')}
          value={toStageCode ?? ''}
          disabled={!choices.stageCode || nextStages.length === 0}
          onChange={(event) => choose({ toStageCode: event.target.value || undefined })}
          options={[
            { value: '', label: t('adminBulkStageChooseStage') },
            ...nextStages.map((stage) => ({
              value: stage.code,
              label: interpolate(t('adminBulkStageNextOption'), { stage: stage.name, count: number(stage.count) }),
            })),
          ]}
        />
        <Select
          label={t('adminBulkStageCraftLabel')}
          value={choices.craftCode ?? ''}
          onChange={(event) => choose({ craftCode: event.target.value || undefined })}
          options={[
            { value: '', label: t('adminBulkStageAllCrafts') },
            ...(crafts.data ?? []).map((craft) => ({ value: craft.code, label: craft.name })),
          ]}
        />
        <Input
          label={t('adminBulkStageSearchLabel')}
          placeholder={t('adminBulkStageSearchPlaceholder')}
          value={searchDraft}
          onChange={(event) => setSearchDraft(event.target.value)}
        />
      </div>
      {choices.stageCode && nextQuery.data && nextStages.length === 0 ? (
        <p className="mt-3 text-sm text-text-secondary">{t('adminBulkStageNoNextStage')}</p>
      ) : null}
    </QueryStateView>
  );

  let valuesBody;
  if (!data) valuesBody = <p className="text-sm text-text-secondary">{t('adminBulkStageValuesPick')}</p>;
  else if (fields.length === 0) valuesBody = <p className="text-sm text-text-secondary">{t('adminBulkStageValuesNone')}</p>;
  else {
    valuesBody = (
      <BulkStageForm
        fields={fields}
        values={formValues}
        note={note}
        showErrors={showErrors}
        onChange={(name, value) => setValues({ ...formValues, [name]: value })}
        onNoteChange={setNote}
      />
    );
  }

  return (
    <>
      {running.data ? (
        <Card className="mb-4 p-5" aria-live="polite">
          <BulkStageUpdateResult update={running.data} />
        </Card>
      ) : null}

      {/* Filters and values side by side on wide screens, so the list starts high on the page. */}
      <Card className="mb-4 p-5">
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <section aria-labelledby="bulk-stage-choose-title">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-subtle text-brand">
                <Users className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 id="bulk-stage-choose-title" className="font-semibold text-text-primary">{t('adminBulkStageChooseTitle')}</h2>
                <p className="text-xs text-text-secondary">{t('adminBulkStageChooseDescription')}</p>
              </div>
            </div>
            {stageFilters}
          </section>
          <section aria-labelledby="bulk-stage-values-title" className="border-t border-border pt-5 xl:border-s xl:border-t-0 xl:ps-6 xl:pt-0">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-subtle text-brand">
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 id="bulk-stage-values-title" className="font-semibold text-text-primary">
                  {toStageName ? interpolate(t('adminBulkStageValuesTitle'), { stage: toStageName }) : t('adminBulkStageValuesTitleEmpty')}
                </h2>
                <p className="text-xs text-text-secondary">{t('adminBulkStageValuesDescription')}</p>
              </div>
            </div>
            {valuesBody}
          </section>
        </div>
      </Card>

      {listReady ? (
        <QueryStateView query={list}>
          {rows.length === 0 ? (
            <div className="mb-5">
              <EmptyState title={t('adminBulkStageEmptyTitle')} description={t('adminBulkStageEmptyDescription')} />
            </div>
          ) : (
            <>
              {/* The selection and the Move button stay in view, below the shell header, while the list scrolls. */}
              <div className="sticky top-16 z-10 rounded-t-2xl border border-b-0 border-border bg-surface-raised px-4 py-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => tickAll(true)} disabled={movableRows.length === 0}>
                      {t('adminBulkStageSelectAll')}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => tickAll(false)} disabled={selected.length === 0}>
                      {t('adminBulkStageUnselectAll')}
                    </Button>
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold text-text-primary">
                        {interpolate(t('adminBulkStageOnPage'), { selected: number(selected.length), count: number(movableRows.length) })}
                      </p>
                      <p className="text-xs text-text-secondary">
                        {interpolate(t('adminBulkStageTotals'), {
                          total: number(data?.totals.candidateCount ?? 0),
                          movable: number(data?.totals.movableCount ?? 0),
                          held: number(data?.totals.heldCount ?? 0),
                        })}{' '}
                        · {interpolate(t('adminBulkStagePageLimit'), { max: number(data?.maxCandidates ?? 100) })}
                      </p>
                    </div>
                  </div>
                  <Button onClick={review} loading={preview.isPending} disabled={preview.isPending || create.isPending}>
                    <ArrowRightLeft className="me-1.5 h-4 w-4" aria-hidden="true" />
                    {interpolate(t('adminBulkStageMoveAction'), { count: number(selected.length) })}
                  </Button>
                </div>
                {nothingTicked ? (
                  <div className="mt-2">
                    <ValidationMessage>{t('adminBulkStageNothingSelected')}</ValidationMessage>
                  </div>
                ) : null}
                {showErrors && missingFields(fields, formValues).length > 0 ? (
                  <div className="mt-2">
                    <ValidationMessage>{t('adminBulkStageFillValues')}</ValidationMessage>
                  </div>
                ) : null}
                {previewError ? (
                  <div className="mt-2">
                    <ValidationMessage>{previewError}</ValidationMessage>
                  </div>
                ) : null}
              </div>
              <Card noPadding className="mb-5 min-w-0 overflow-hidden rounded-t-none">
                <DataTable columns={columns} rows={rows} getRowId={(row) => row.id} />
              </Card>
              {data && data.totalPages > 1 ? (
                <div className="mb-5">
                  <Pagination page={data.page} pageCount={data.totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
                </div>
              ) : null}
            </>
          )}
        </QueryStateView>
      ) : null}

      <BulkStageConfirmDialog
        preview={preview.data ?? null}
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        onConfirm={confirm}
        isConfirming={create.isPending}
        errorMessage={createError}
      />
    </>
  );
}
