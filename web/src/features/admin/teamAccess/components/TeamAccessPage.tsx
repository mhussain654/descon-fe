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
      <legend className="text-sm font-semibold text-text-primary">
        {t(isCountries ? 'adminTeamAccessCountries' : 'adminTeamAccessCampaigns')}
      </legend>
      {options.length === 0 ? (
        <p className="mt-2 text-sm text-text-secondary">{t('adminTeamAccessNoScopeOptions')}</p>
      ) : (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {options.map((option) => (
            <label key={option.value} className="flex items-center gap-2 text-sm text-text-primary">
              <input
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
  const options = [
    { value: '', label: `${t('adminTeamAccessTierDefault')} (${t(SCOPE_KIND_LABEL_KEYS[access.scopeKind.tier])})` },
    ...SCOPE_KINDS.map((kind) => ({ value: kind, label: t(SCOPE_KIND_LABEL_KEYS[kind]) })),
  ];
  return (
    <div className="mb-4 sm:max-w-xs">
      <Select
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

  const resetToTier = () => {
    const levels = { ...draft.levels };
    for (const row of personalEditable) levels[row.code] = '';
    setDraft({ ...draft, levels });
  };

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">{access.member.name ?? access.member.email}</h2>
          <p className="text-sm text-text-secondary">
            {staffRoleLabel(access.member.role, t)} · {access.member.email}
          </p>
        </div>
        {access.editable ? null : <Badge tone="neutral">{t('adminTeamAccessReadOnly')}</Badge>}
      </div>

      {access.scopeKind.editable ? <ScopeKindPicker access={access} draft={draft} onChange={setDraft} /> : null}
      {draft.scopeKind === initial.scopeKind ? (
        <ScopeChecklist access={access} draft={draft} onChange={setDraft} />
      ) : (
        <p className="text-sm text-text-secondary">{t('adminTeamAccessScopeKindChanged')}</p>
      )}

      <h3 className="mt-6 text-sm font-semibold text-text-primary">{t('adminTeamAccessModules')}</h3>
      <div className="mt-2 divide-y divide-border">
        {access.modules.map((row) => {
          const tierLabel = t(LEVEL_LABEL_KEYS[row.tierLevel]);
          const options = [
            { value: '', label: `${t('adminTeamAccessTierDefault')} (${tierLabel})` },
            ...(['none', ...row.allowedLevels] as AccessLevel[]).map((level) => ({ value: level, label: t(LEVEL_LABEL_KEYS[level]) })),
          ];
          const personal = row.source === 'personal';
          return (
            <div key={row.code} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-text-primary">{row.name}</p>
                <p className="text-xs text-text-secondary">
                  {personal && row.setBy
                    ? `${t('adminTeamAccessSetBy')} ${staffActorLabel(row.setBy, t)}${row.setAt ? ` · ${formatDate(row.setAt, language)}` : ''}`
                    : t('adminTeamAccessFromTier')}
                </p>
              </div>
              <div className="w-full sm:w-56 sm:shrink-0">
                <Select
                  aria-label={row.name}
                  options={options}
                  value={draft.levels[row.code] ?? ''}
                  disabled={!row.editable}
                  onChange={(event) => setDraft({ ...draft, levels: { ...draft.levels, [row.code]: event.target.value as AccessLevel | '' } })}
                />
              </div>
            </div>
          );
        })}
      </div>

      {save.isError ? (
        <div className="mt-4">
          <ValidationMessage>{errorText(save.error, t)}</ValidationMessage>
        </div>
      ) : null}

      {access.editable ? (
        <div className="mt-6 flex flex-wrap gap-2">
          <Button leadingIcon={<Save className="h-4 w-4" />} disabled={!dirty} loading={save.isPending} onClick={() => save.mutate(change)}>
            {t('save')}
          </Button>
          <Button variant="secondary" leadingIcon={<RotateCcw className="h-4 w-4" />} disabled={personalEditable.length === 0} onClick={resetToTier}>
            {t('adminTeamAccessResetToTier')}
          </Button>
          <Button variant="text" disabled={!dirty} onClick={() => setDraft(initial)}>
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
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <ShieldCheck className="h-6 w-6 text-brand" aria-hidden="true" />
        <div>
          <h1 className="text-xl font-semibold text-text-primary">{t('adminTeamAccessTitle')}</h1>
          <p className="text-sm text-text-secondary">{t('adminTeamAccessIntro')}</p>
        </div>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <MemberList selectedId={memberId} onSelect={(id) => setSearchParams({ member: id })} />
        {memberId ? (
          <MemberAccess key={memberId} memberId={memberId} />
        ) : (
          <Card>
            <EmptyState title={t('adminTeamAccessPickMember')} />
          </Card>
        )}
      </div>
    </div>
  );
}
