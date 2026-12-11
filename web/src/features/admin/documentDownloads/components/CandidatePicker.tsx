import { useState } from 'react';
import { Link } from 'react-router';
import { FileDown, FolderOpen, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import { ORDERED_WORKFLOW_STAGE_CODES, workflowStageLabelKey } from '../../../../../../shared/adminCandidates/workflowStageLabels';
import { formatFileSize } from '../../../../../../shared/candidateDocuments/formatting';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useLanguage } from '../../../../contexts/LanguageContext';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  Input,
  MultiSelect,
  Pagination,
  Select,
  toast,
  ValidationMessage,
  type DataTableColumn,
} from '../../../../design-system';
import type { CandidateSet, DocumentDownloadCandidate, DocumentDownloadFilters, DocumentSet, DocumentStatusFilter, SetTotals } from '../../../../lib/admin-document-downloads-client';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useRunningCampaign } from '../../campaigns/hooks/useCampaigns';
import { useCrafts } from '../../candidates/hooks/useReferenceData';
import { useDebouncedValue } from '../../documentReviews/hooks/useDebouncedValue';
import { CountryFilterSelect } from '../../shared/CountryFilterSelect';
import { newDocumentDownloadIdempotencyKey, useCreateDocumentDownload, useDocumentDownloadCandidates } from '../hooks/useDocumentDownloads';
import { preparationTime } from './estimate';

const STATUS_OPTIONS: { value: '' | DocumentStatusFilter; labelKey: TranslationKey }[] = [
  { value: '', labelKey: 'adminDocumentDownloadsStatusAny' },
  { value: 'with_documents', labelKey: 'adminDocumentDownloadsStatusWithDocuments' },
  { value: 'without_documents', labelKey: 'adminDocumentDownloadsStatusWithoutDocuments' },
  { value: 'pending', labelKey: 'adminDocumentDownloadsStatusPending' },
  { value: 'verified', labelKey: 'adminDocumentDownloadsStatusVerified' },
];

interface DownloadAction {
  key: string;
  documentSet: DocumentSet;
  candidateSet: CandidateSet;
  labelKey: TranslationKey;
  /** The label when the list is split into several ZIPs: `%{parts}`. */
  partsLabelKey: TranslationKey;
  icon: LucideIcon;
  outline: boolean;
}

/** One button per kind of ZIP: no option changes what another button does. The Documents filter decides which are shown. */
const ACTIONS: DownloadAction[] = [
  {
    key: 'all',
    documentSet: 'all',
    candidateSet: 'with_documents',
    labelKey: 'adminDocumentDownloadsAllAction',
    partsLabelKey: 'adminDocumentDownloadsAllActionParts',
    icon: FileDown,
    outline: false,
  },
  {
    key: 'verified',
    documentSet: 'verified',
    candidateSet: 'with_documents',
    labelKey: 'adminDocumentDownloadsVerifiedAction',
    partsLabelKey: 'adminDocumentDownloadsVerifiedActionParts',
    icon: ShieldCheck,
    outline: true,
  },
  {
    key: 'everyone',
    documentSet: 'all',
    candidateSet: 'everyone',
    labelKey: 'adminDocumentDownloadsEveryoneAction',
    partsLabelKey: 'adminDocumentDownloadsEveryoneActionParts',
    icon: FolderOpen,
    outline: true,
  },
];

/**
 * Which buttons the Documents filter leaves meaningful. Everyone listed under
 * Has documents / Pending / Verified has files, so empty folders add nothing;
 * under Verified (all verified) and Pending, verified-only would repeat or
 * barely differ from all documents; under No documents there is nothing to zip.
 */
const ACTION_KEYS_BY_FILTER: Record<'' | DocumentStatusFilter, string[]> = {
  '': ['all', 'verified', 'everyone'],
  with_documents: ['all', 'verified'],
  pending: ['all'],
  verified: ['all'],
  without_documents: [],
};

/** The ticked candidates' totals, counted like the server's for a whole list. */
function addSizes(rows: DocumentDownloadCandidate[]): Record<DocumentSet, SetTotals> {
  const sum = (set: DocumentSet) => ({
    candidateCount: rows.filter((row) => row.documents[set].fileCount > 0).length,
    fileCount: rows.reduce((total, row) => total + row.documents[set].fileCount, 0),
    byteSize: rows.reduce((total, row) => total + row.documents[set].byteSize, 0),
  });
  return { all: sum('all'), verified: sum('verified') };
}

/**
 * The filters and the candidate list, with ticks kept across pages (a filter
 * change clears them). The buttons ask for a ZIP of the ticked candidates, or
 * of everyone the filters match when none is ticked: only those with documents,
 * or everyone with empty folders for the rest. Past the server's per-ZIP limit
 * the server splits the list into parts, one ZIP each; the page says how many.
 * A started request calls `onStarted`, which takes the page to the Downloads tab.
 * The Document types choice (the server's list; none chosen means every type)
 * narrows what goes in the ZIP for everyone chosen, and the sizes shown with it.
 */
export function CandidatePicker({ onStarted }: { onStarted?: () => void }) {
  const { t, language } = useLanguage();
  const crafts = useCrafts();
  const running = useRunningCampaign();
  const create = useCreateDocumentDownload();
  const [searchDraft, setSearchDraft] = useState('');
  const search = useDebouncedValue(searchDraft.trim(), 400);
  const [choices, setChoices] = useState<Omit<DocumentDownloadFilters, 'search'>>({});
  const [page, setPage] = useState(1);
  const [ticked, setTicked] = useState<Map<string, DocumentDownloadCandidate>>(new Map());
  const [started, setStarted] = useState<string | null>(null);
  const [lastSearch, setLastSearch] = useState(search);

  // A new search shows a new list: start again from its first page, unticked.
  if (search !== lastSearch) {
    setLastSearch(search);
    setPage(1);
    setTicked(new Map());
  }

  const filters: DocumentDownloadFilters = { ...choices, search: search || undefined };
  const candidates = useDocumentDownloadCandidates(filters, page);
  const data = candidates.data;
  const rows = data?.candidates ?? [];
  const number = (value: number) => formatNumber(value, language);
  const size = (bytes: number) => formatFileSize(bytes, language);

  const choose = (patch: Omit<DocumentDownloadFilters, 'search'>) => {
    setChoices((current) => ({ ...current, ...patch }));
    setPage(1);
    setTicked(new Map());
  };
  // The list stays the same, but the ticked rows' sizes no longer match, so ticks are cleared.
  const chooseTypes = (documentTypeCodes: string[]) => {
    setChoices((current) => ({ ...current, documentTypeCodes: documentTypeCodes.length ? documentTypeCodes : undefined }));
    setTicked(new Map());
  };
  const toggle = (row: DocumentDownloadCandidate) =>
    setTicked((current) => {
      const next = new Map(current);
      if (next.has(row.id)) next.delete(row.id);
      else next.set(row.id, row);
      return next;
    });
  const allOnPageTicked = rows.length > 0 && rows.every((row) => ticked.has(row.id));
  const togglePage = () =>
    setTicked((current) => {
      const next = new Map(current);
      rows.forEach((row) => (allOnPageTicked ? next.delete(row.id) : next.set(row.id, row)));
      return next;
    });

  const byHand = ticked.size > 0;
  const count = byHand ? ticked.size : data?.totals.candidateCount ?? 0;
  const sizes = byHand ? addSizes([...ticked.values()]) : data?.totals;
  const limits = data?.limits;
  // How many candidates, and so how many ZIPs, each button would ask for.
  const inZip = (action: DownloadAction) => (action.candidateSet === 'everyone' ? count : sizes?.[action.documentSet].candidateCount ?? 0);
  const partsFor = (action: DownloadAction) => (limits ? Math.ceil(inZip(action) / limits.maxCandidates) : 1);
  const shownActions = ACTIONS.filter((action) => ACTION_KEYS_BY_FILTER[choices.documentStatus ?? ''].includes(action.key));
  const nothingToZip = shownActions.length === 0;
  const tooManyFor = (action: DownloadAction) => !!limits && partsFor(action) > limits.maxParts;
  const tooMany = shownActions.some(tooManyFor);
  const split = shownActions.some((action) => partsFor(action) > 1 && !tooManyFor(action));
  // A ZIP of empty folders only is no use, so a button needs files in its set.
  const blocked = (action: DownloadAction) => !sizes?.[action.documentSet].fileCount || tooManyFor(action);
  const actionLabel = (action: DownloadAction) => {
    const parts = partsFor(action);
    return parts <= 1 ? t(action.labelKey) : interpolate(t(action.partsLabelKey), { parts: number(parts) });
  };

  const start = ({ key, documentSet, candidateSet }: DownloadAction) => {
    setStarted(key);
    create.mutate(
      {
        documentSet,
        candidateSet,
        // Ticks are always within the filtered list; the filters also name the file (its craft).
        filters,
        ...(byHand ? { candidateIds: [...ticked.keys()] } : {}),
        idempotencyKey: newDocumentDownloadIdempotencyKey(),
      },
      {
        onSuccess: (downloads) => {
          setTicked(new Map());
          toast.success(
            downloads.length > 1
              ? interpolate(t('adminDocumentDownloadsStartedPartsToast'), { count: number(downloads.length) })
              : t('adminDocumentDownloadsStartedToast')
          );
          onStarted?.();
        },
      }
    );
  };

  const stageName = (code: string) => {
    const key = workflowStageLabelKey(code);
    return key ? t(key) : code;
  };

  const columns: DataTableColumn<DocumentDownloadCandidate>[] = [
    {
      key: 'tick',
      header: t('adminDocumentDownloadsColumnTick'),
      headerClassName: 'w-10',
      phone: 'hidden',
      render: (row) => (
        <input
          type="checkbox"
          className="h-4 w-4 accent-brand"
          checked={ticked.has(row.id)}
          onChange={() => toggle(row)}
          aria-label={interpolate(t('adminDocumentDownloadsSelectCandidate'), { name: row.fullName })}
        />
      ),
    },
    {
      key: 'name',
      header: t('adminDocumentDownloadsColumnName'),
      render: (row) => (
        <Link to={`/admin/candidates/${encodeURIComponent(row.id)}`} className="font-semibold text-brand hover:underline">
          {row.fullName}
        </Link>
      ),
    },
    { key: 'cnic', header: t('adminDocumentDownloadsColumnCnic'), render: (row) => <span dir="ltr" className="whitespace-nowrap">{row.cnic}</span> },
    { key: 'file', header: t('adminDocumentDownloadsColumnFileNumber'), render: (row) => row.registrationNumber ?? t('notAvailable') },
    { key: 'stage', header: t('adminDocumentDownloadsStageLabel'), render: (row) => stageName(row.stageCode) },
    { key: 'craft', header: t('adminDocumentDownloadsCraftLabel'), render: (row) => row.craft?.name ?? t('notAvailable') },
    {
      key: 'documents',
      header: t('adminDocumentDownloadsColumnDocuments'),
      render: (row) =>
        row.documents.all.fileCount === 0
          ? t('adminDocumentDownloadsNoFiles')
          : interpolate(t('adminDocumentDownloadsFiles'), { count: number(row.documents.all.fileCount), size: size(row.documents.all.byteSize) }),
    },
  ];

  const createError = create.isError ? create.error.message || t('somethingWentWrong') : undefined;

  return (
    <>
      <Card className="mb-5 p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-subtle text-brand">
            <Users className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-semibold text-text-primary">{t('adminDocumentDownloadsChooseTitle')}</h2>
            <p className="text-xs text-text-secondary">{t('adminDocumentDownloadsChooseDescription')}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label={t('adminDocumentDownloadsSearchLabel')}
            placeholder={t('adminDocumentDownloadsSearchPlaceholder')}
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
          {/* Inside one campaign everyone shares its country. */}
          {running.data === null ? <CountryFilterSelect value={choices.countryCode} onChange={(countryCode) => choose({ countryCode })} t={t} /> : null}
          <Select
            label={t('adminDocumentDownloadsCraftLabel')}
            value={choices.craftCode ?? ''}
            onChange={(event) => choose({ craftCode: event.target.value || undefined })}
            options={[
              { value: '', label: t('adminDocumentDownloadsAllCrafts') },
              ...(crafts.data ?? []).map((craft) => ({ value: craft.code, label: craft.name })),
            ]}
          />
          <Select
            label={t('adminDocumentDownloadsStageLabel')}
            value={choices.stageCode ?? ''}
            onChange={(event) => choose({ stageCode: event.target.value || undefined })}
            options={[
              { value: '', label: t('adminDocumentDownloadsAllStages') },
              ...ORDERED_WORKFLOW_STAGE_CODES.map((code) => ({ value: code, label: stageName(code) })),
            ]}
          />
          <Select
            label={t('adminDocumentDownloadsStatusLabel')}
            value={choices.documentStatus ?? ''}
            onChange={(event) => choose({ documentStatus: (event.target.value || undefined) as DocumentStatusFilter | undefined })}
            options={STATUS_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
          />
          <MultiSelect
            label={t('adminDocumentDownloadsTypesLabel')}
            options={(data?.documentTypes ?? []).map((type) => ({ value: type.code, label: type.name }))}
            value={choices.documentTypeCodes ?? []}
            onChange={chooseTypes}
            placeholder={t('adminDocumentDownloadsAllTypes')}
            countLabel={(selected) => interpolate(t('adminDocumentDownloadsTypesSelected'), { count: number(selected) })}
            searchPlaceholder={t('adminDocumentDownloadsTypesSearch')}
            noMatchText={t('adminDocumentDownloadsTypesNoMatch')}
            emptyText={t('adminDocumentDownloadsTypesEmpty')}
            clearLabel={t('adminDocumentDownloadsTypesClear')}
            helperText={t('adminDocumentDownloadsTypesHint')}
          />
        </div>
      </Card>

      <QueryStateView query={candidates}>
        {rows.length === 0 ? (
          <div className="mb-5">
            <EmptyState title={t('adminDocumentDownloadsEmptyTitle')} description={t('adminDocumentDownloadsEmptyDescription')} />
          </div>
        ) : (
          <>
            <Card className="mb-5 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-semibold text-text-primary">
                    {interpolate(t(byHand ? 'adminDocumentDownloadsForTicked' : 'adminDocumentDownloadsForEveryone'), { count: number(count) })}
                    {sizes ? <> · {interpolate(t('adminDocumentDownloadsWithDocuments'), { count: number(sizes.all.candidateCount) })}</> : null}
                  </p>
                  {sizes && limits && !nothingToZip ? (
                    <p className="mt-1 text-sm text-text-secondary">
                      {interpolate(t('adminDocumentDownloadsEstimate'), {
                        allSize: size(sizes.all.byteSize),
                        verifiedSize: size(sizes.verified.byteSize),
                        time: preparationTime(sizes.all, limits, t, language),
                      })}
                    </p>
                  ) : null}
                  {byHand ? (
                    <button type="button" onClick={() => setTicked(new Map())} className="mt-1 text-sm font-semibold text-brand hover:underline">
                      {t('adminDocumentDownloadsClearSelection')}
                    </button>
                  ) : null}
                  {limits && split ? (
                    <p className="mt-2 text-sm text-text-secondary">
                      {interpolate(t('adminDocumentDownloadsPartsHint'), { max: number(limits.maxCandidates) })}
                    </p>
                  ) : null}
                </div>
                {nothingToZip ? <p className="max-w-sm text-sm text-text-secondary">{t('adminDocumentDownloadsNothingToDownload')}</p> : null}
                <div className="flex flex-wrap gap-2">
                  {shownActions.map((action) => {
                    const Icon = action.icon;
                    return (
                      <Button
                        key={action.key}
                        variant={action.outline ? 'outline' : undefined}
                        onClick={() => start(action)}
                        loading={create.isPending && started === action.key}
                        disabled={create.isPending || blocked(action)}
                      >
                        <Icon className="me-1.5 h-4 w-4" aria-hidden="true" />
                        {actionLabel(action)}
                      </Button>
                    );
                  })}
                </div>
              </div>
              {tooMany && limits ? (
                <div className="mt-3">
                  <ValidationMessage>{interpolate(t('adminDocumentDownloadsTooMany'), { count: number(limits.maxCandidates * limits.maxParts) })}</ValidationMessage>
                </div>
              ) : null}
              {createError ? (
                <div className="mt-3">
                  <ValidationMessage>{createError}</ValidationMessage>
                </div>
              ) : null}
            </Card>
            <Card noPadding className="mb-5 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 border-b border-border px-4 py-2">
                <input type="checkbox" id="document-downloads-tick-page" className="h-4 w-4 accent-brand" checked={allOnPageTicked} onChange={togglePage} />
                <label htmlFor="document-downloads-tick-page" className="text-sm text-text-secondary">
                  {t('adminDocumentDownloadsSelectPage')}
                </label>
              </div>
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
    </>
  );
}
