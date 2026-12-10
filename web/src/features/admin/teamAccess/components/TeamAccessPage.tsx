import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { RotateCcw, Save, ShieldCheck, Users } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Select,
  ValidationMessage,
  toast,
} from '../../../../design-system';
import { formatDate } from '../../../../../../shared/i18n/locale';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { staffActorLabel, staffRoleLabel } from '../../../../../../shared/staffActors/staffActor';
import { TEAM_ACCESS_ERROR_KEYS } from '../../../../../../shared/adminTeamAccess/errorMessages';
import { ACCESS_LEVEL_LABEL_KEYS, SCOPE_KIND_LABEL_KEYS, SCOPE_KINDS } from '../../../../../../shared/adminTeamAccess/labels';
import { adminTeamAccessQueries } from '../../../../../../shared/queryKeys/adminTeamAccessQueries';
import {
  adminTeamAccessClient,
  type AccessLevel,
  type ScopeKind,
  type TeamAccessChange,
  type TeamAccessError,
  type TeamMember,
  type TeamMemberAccess,
} from '../../../../lib/admin-team-access-client';

type Translate = (key: TranslationKey) => string;

const LEVEL_LABEL_KEYS = ACCESS_LEVEL_LABEL_KEYS;

// What a chosen-list scope means; "all" already says so in the checklist.
const SCOPE_HELP_KEYS: Partial<Record<ScopeKind, TranslationKey>> = {
  countries: 'adminTeamAccessScopeHelpCountries',
  campaigns: 'adminTeamAccessScopeHelpCampaigns',
};

/** '' means "the tier default"; anything else is a level set for this person. */
type LevelDraft = Record<string, AccessLevel | ''>;

interface Draft {
  levels: LevelDraft;
  countryCodes: string[];
  campaignIds: string[];
  /** '' follows the tier's kind. */
  scopeKind: ScopeKind | '';
}


function errorText(error: TeamAccessError | null, t: Translate): string {
  if (!error) return t('somethingWentWrong');
  return error.message ?? t(TEAM_ACCESS_ERROR_KEYS[error.code] as TranslationKey);
}

function draftFrom(access: TeamMemberAccess): Draft {
  return {
    levels: Object.fromEntries(access.modules.map((row) => [row.code, row.source === 'personal' ? row.level : ''])),
    countryCodes: access.member.countries.map((country) => country.code),
    campaignIds: access.member.campaigns.map((campaign) => campaign.id),
    scopeKind: access.scopeKind.own ?? '',
  };
}

function sameSet(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value) => right.includes(value));
}

/** Only what changed, and only scope picked from the viewer's own options. */
function changeFrom(access: TeamMemberAccess, initial: Draft, draft: Draft): TeamAccessChange {
  const change: TeamAccessChange = {};
  const levels: Record<string, AccessLevel | null> = {};
  for (const [code, value] of Object.entries(draft.levels)) {
    if (value !== initial.levels[code]) levels[code] = value === '' ? null : value;
  }
  if (Object.keys(levels).length > 0) change.levels = levels;
  if (draft.scopeKind !== initial.scopeKind) {
    // The countries or campaigns on offer belong to the old kind: choose them after saving.
    change.scopeKind = draft.scopeKind === '' ? null : draft.scopeKind;
    return change;
  }

  const countryOptions = access.countryOptions.map((country) => country.code);
  if (!sameSet(draft.countryCodes, initial.countryCodes)) {
    change.countryCodes = draft.countryCodes.filter((code) => countryOptions.includes(code));
  }
  const campaignOptions = access.campaignOptions.map((campaign) => campaign.id);
  if (!sameSet(draft.campaignIds, initial.campaignIds)) {
    change.campaignIds = draft.campaignIds.filter((id) => campaignOptions.includes(id));
  }
  return change;
}

function coverageText(member: TeamMember, t: Translate): string {
  if (member.scopeKind === 'all') return t('adminTeamAccessCoversAll');
  const names = member.scopeKind === 'countries' ? member.countries.map((c) => c.name) : member.campaigns.map((c) => c.name);
  return names.length > 0 ? names.join(', ') : t('adminTeamAccessCoversNothing');
}

function MemberList({ selectedId, onSelect }: { selectedId?: string; onSelect: (id: string) => void }) {
  const { t, language } = useLanguage();
  const [page, setPage] = useState(1);
  const list = useQuery<Awaited<ReturnType<typeof adminTeamAccessClient.listMembers>>, TeamAccessError>({
    queryKey: adminTeamAccessQueries.list(page, language),
    queryFn: () => adminTeamAccessClient.listMembers(page),
    placeholderData: keepPreviousData,
  });

  if (list.isPending) return <LoadingState message={t('loading')} />;
  if (list.isError) return <ErrorState message={errorText(list.error, t)} retryLabel={t('retry')} onRetry={() => list.refetch()} />;

  return (
    <Card noPadding>
      <DataTable
        columns={[
          {
            key: 'name',
            header: t('adminTeamAccessColumnMember'),
            phone: 'title',
            render: (member) => (
              <div>
                <p className="break-words font-medium text-text-primary">{member.name ?? member.email}</p>
                {member.name ? <p className="break-words text-xs text-text-secondary">{member.email}</p> : null}
              </div>
            ),
          },
          { key: 'role', header: t('adminTeamAccessColumnRole'), phone: 'aside', render: (member) => staffRoleLabel(member.role, t) },
          { key: 'covers', header: t('adminTeamAccessColumnCovers'), phone: 'meta', render: (member) => coverageText(member, t) },
        ]}
        rows={list.data.items}
        getRowId={(member) => member.id}
        phoneLayout="list"
        onRowClick={(member) => onSelect(member.id)}
        rowLabel={(member) => member.name ?? member.email}
        rowClassName={(member) => (member.id === selectedId ? 'bg-brand/5' : undefined)}
        emptyState={<EmptyState icon={<Users className="h-10 w-10 text-text-tertiary" />} title={t('adminTeamAccessEmpty')} />}
      />
      {list.data.pagination.totalPages > 1 ? (
        <div className="border-t border-border p-3">
          <Pagination
            page={page}
            pageCount={list.data.pagination.totalPages}
            onPageChange={setPage}
            previousLabel={t('dsPreviousPage')}
            nextLabel={t('dsNextPage')}
          />
        </div>
      ) : null}
    </Card>
  );
}

function ScopeChecklist({ access, draft, onChange }: { access: TeamMemberAccess; draft: Draft; onChange: (draft: Draft) => void }) {
  const { t } = useLanguage();
  const kind = access.member.scopeKind;
  if (kind === 'all') return <p className="text-sm text-text-secondary">{t('adminTeamAccessCoversAll')}</p>;

  const isCountries = kind === 'countries';
  const options = isCountries
    ? access.countryOptions.map((country) => ({ value: country.code, label: country.name }))
    : access.campaignOptions.map((campaign) => ({ value: campaign.id, label: `${campaign.name} (${campaign.code})` }));
  const selected = isCountries ? draft.countryCodes : draft.campaignIds;
  const optionValues = options.map((option) => option.value);
  const heldElsewhere = isCountries
    ? access.member.countries.filter((country) => !optionValues.includes(country.code)).map((country) => country.name)
    : access.member.campaigns.filter((campaign) => !optionValues.includes(campaign.id)).map((campaign) => campaign.name);

  const toggle = (value: string, checked: boolean) => {
    const next = checked ? [...selected, value] : selected.filter((item) => item !== value);
    onChange(isCountries ? { ...draft, countryCodes: next } : { ...draft, campaignIds: next });
  };

  return (
    <fieldset>
      <legend className="text-sm font-medium text-text-primary">
        {t(isCountries ? 'adminTeamAccessCountries' : 'adminTeamAccessCampaigns')}
      </legend>
      {options.length === 0 ? (
        <p className="mt-2 text-sm text-text-secondary">{t('adminTeamAccessNoScopeOptions')}</p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {options.map((option) => (
            <label
              key={option.value}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-sm has-[:disabled]:cursor-not-allowed has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${
                selected.includes(option.value) ? 'border-brand bg-brand/10 text-text-primary' : 'border-border text-text-secondary'
              }`}
            >
              <input
                className="h-3.5 w-3.5 accent-brand"
                type="checkbox"
                checked={selected.includes(option.value)}
                disabled={!access.editable}
                onChange={(event) => toggle(option.value, event.target.checked)}
              />
              {option.label}
            </label>
          ))}
        </div>
      )}
      {heldElsewhere.length > 0 ? (
        <p className="mt-2 text-xs text-text-secondary">
          {t('adminTeamAccessAlsoCovers')} {heldElsewhere.join(', ')}
        </p>
      ) : null}
    </fieldset>
  );
}

function ScopeKindPicker({ access, draft, onChange }: { access: TeamMemberAccess; draft: Draft; onChange: (draft: Draft) => void }) {
  const { t } = useLanguage();
  // The role's own kind is the blank choice, so it is not listed twice.
  const options = [
    { value: '', label: t(SCOPE_KIND_LABEL_KEYS[access.scopeKind.tier]) },
    ...SCOPE_KINDS.filter((kind) => kind !== access.scopeKind.tier || kind === draft.scopeKind).map((kind) => ({
      value: kind,
      label: t(SCOPE_KIND_LABEL_KEYS[kind]),
    })),
  ];
  return (
    <div className="sm:max-w-xs">
      <Select
        fieldSize="sm"
        label={t('adminTeamAccessScopeKind')}
        options={options}
        value={draft.scopeKind}
        onChange={(event) => onChange({ ...draft, scopeKind: event.target.value as ScopeKind | '' })}
      />
    </div>
  );
}

function MemberAccess({ memberId }: { memberId: string }) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const query = useQuery<TeamMemberAccess, TeamAccessError>({
    queryKey: adminTeamAccessQueries.access(memberId, language),
    queryFn: () => adminTeamAccessClient.getAccess(memberId),
  });
  const initial = useMemo(() => (query.data ? draftFrom(query.data) : undefined), [query.data]);
  const [draft, setDraft] = useState<Draft | undefined>(initial);
  useEffect(() => setDraft(initial), [initial]);

  const save = useMutation<TeamMemberAccess, TeamAccessError, TeamAccessChange>({
    mutationFn: (change) => adminTeamAccessClient.updateAccess(memberId, change),
    onSuccess: (updated) => {
      queryClient.setQueryData(adminTeamAccessQueries.access(memberId, language), updated);
      void queryClient.invalidateQueries({ queryKey: [...adminTeamAccessQueries.all, 'list'] });
      toast.success(t('adminTeamAccessSaved'));
    },
  });

  if (query.isPending) return <LoadingState message={t('loading')} />;
  if (query.isError) return <ErrorState message={errorText(query.error, t)} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
  if (!draft || !initial) return null;

  const access = query.data;
  const change = changeFrom(access, initial, draft);
  const dirty = Object.keys(change).length > 0;
  const personalEditable = access.modules.filter((row) => row.editable && draft.levels[row.code] !== '');

  const scopeHelpKey = SCOPE_HELP_KEYS[draft.scopeKind || access.scopeKind.tier];

  const resetToTier = () => {
    const levels = { ...draft.levels };
    for (const row of personalEditable) levels[row.code] = '';
    setDraft({ ...draft, levels });
  };

  return (
    <Card noPadding>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="break-words text-base font-semibold text-text-primary">{access.member.name ?? access.member.email}</h2>
            <Badge tone="neutral">{staffRoleLabel(access.member.role, t)}</Badge>
          </div>
          <p className="break-all text-xs text-text-secondary">{access.member.email}</p>
        </div>
        {access.editable ? null : <Badge tone="neutral">{t('adminTeamAccessReadOnly')}</Badge>}
      </div>

      <section className="space-y-3 border-b border-border px-5 py-4" aria-labelledby="team-access-covers">
        <h3 id="team-access-covers" className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
          {t('adminTeamAccessColumnCovers')}
        </h3>
        {access.scopeKind.editable ? <ScopeKindPicker access={access} draft={draft} onChange={setDraft} /> : null}
        {scopeHelpKey ? <p className="text-xs text-text-secondary">{t(scopeHelpKey)}</p> : null}
        {draft.scopeKind === initial.scopeKind ? (
          <ScopeChecklist access={access} draft={draft} onChange={setDraft} />
        ) : (
          <p className="text-sm text-text-secondary">{t('adminTeamAccessScopeKindChanged')}</p>
        )}
      </section>

      <section aria-labelledby="team-access-modules">
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h3 id="team-access-modules" className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
            {t('adminTeamAccessModules')}
          </h3>
        </div>
        <ul className="divide-y divide-border border-t border-border">
          {access.modules.map((row) => {
            // The role's own level is the blank choice, so it is not listed twice.
            const options = [
              { value: '', label: t(LEVEL_LABEL_KEYS[row.tierLevel]) },
              ...(['none', ...row.allowedLevels] as AccessLevel[])
                .filter((level) => level !== row.tierLevel || level === draft.levels[row.code])
                .map((level) => ({ value: level, label: t(LEVEL_LABEL_KEYS[level]) })),
            ];
            const custom = (draft.levels[row.code] ?? '') !== '';
            const setBy =
              row.source === 'personal' && row.setBy
                ? `${t('adminTeamAccessSetBy')} ${staffActorLabel(row.setBy, t)}${row.setAt ? ` · ${formatDate(row.setAt, language)}` : ''}`
                : null;
            return (
              <li key={row.code} className="flex flex-col gap-1.5 px-5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-text-primary">{row.name}</span>
                    {custom ? <Badge tone="info">{t('adminTeamAccessCustom')}</Badge> : null}
                  </div>
                  {setBy ? <p className="text-xs text-text-secondary">{setBy}</p> : null}
                </div>
                <div className="w-full sm:w-52 sm:shrink-0">
                  <Select
                    fieldSize="sm"
                    aria-label={row.name}
                    options={options}
                    value={draft.levels[row.code] ?? ''}
                    disabled={!row.editable}
                    onChange={(event) => setDraft({ ...draft, levels: { ...draft.levels, [row.code]: event.target.value as AccessLevel | '' } })}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {save.isError ? (
        <div className="px-5 pt-3">
          <ValidationMessage>{errorText(save.error, t)}</ValidationMessage>
        </div>
      ) : null}

      {access.editable ? (
        <div className="flex flex-wrap gap-2 rounded-b-2xl sm:sticky sm:bottom-0 border-t border-border bg-surface-raised px-5 py-3">
          <Button size="sm" leadingIcon={<Save className="h-4 w-4" />} disabled={!dirty} loading={save.isPending} onClick={() => save.mutate(change)}>
            {t('save')}
          </Button>
          <Button size="sm" variant="secondary" leadingIcon={<RotateCcw className="h-4 w-4" />} disabled={personalEditable.length === 0} onClick={resetToTier}>
            {t('adminTeamAccessResetToTier')}
          </Button>
          <Button size="sm" variant="text" disabled={!dirty} onClick={() => setDraft(initial)}>
            {t('dsDialogCancel')}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

/** Each level hands access down to the staff below it: module levels, and the countries or campaigns they cover. */
export function TeamAccessPage() {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const memberId = searchParams.get('member') ?? undefined;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 px-4 py-5 sm:px-6 sm:py-6">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-brand" aria-hidden="true" />
        <div>
          <h1 className="text-xl font-semibold text-text-primary">{t('adminTeamAccessTitle')}</h1>
          <p className="text-sm text-text-secondary">{t('adminTeamAccessIntro')}</p>
        </div>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-5">
        <div className="min-w-0 lg:col-span-2">
          <MemberList selectedId={memberId} onSelect={(id) => setSearchParams({ member: id })} />
        </div>
        <div className="min-w-0 lg:col-span-3">
          {memberId ? (
            <MemberAccess key={memberId} memberId={memberId} />
          ) : (
            <Card>
              <EmptyState title={t('adminTeamAccessPickMember')} />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
