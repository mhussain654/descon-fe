import { useState } from 'react';
import { Info, Pencil, Plus } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, Button, Card, DataTable, Dialog, DialogContent, DialogFooter, Input, Select, ValidationMessage } from '../../../../design-system';
import { SCOPE_KIND_LABEL_KEYS, SCOPE_KINDS } from '../../../../../../shared/adminTeamAccess/labels';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import type { ScopeKind } from '../../../../../../shared/adminTeamAccess/types';
import { adminAccessControlClient, type AccessControlSnapshot, type AccessTier, type NewTierInput, type TierInput } from '../../../../lib/admin-access-control-client';
import { accessControlErrorText, useAccessControlChange } from '../hooks/useAccessControl';

interface TierDraft {
  code: string;
  nameEn: string;
  nameUr: string;
  rank: string;
  scopeKind: ScopeKind;
  active: boolean;
}

function draftFor(tier?: AccessTier): TierDraft {
  return {
    code: tier?.code ?? '',
    nameEn: tier?.nameEn ?? '',
    nameUr: tier?.nameUr ?? '',
    rank: tier ? String(tier.rank) : '',
    scopeKind: tier?.scopeKind ?? 'campaigns',
    active: tier?.active ?? true,
  };
}

type Save = { mode: 'new'; input: NewTierInput } | { mode: 'edit'; code: string; input: TierInput };

/** Add or change one tier. `tier` undefined adds a new one. */
function TierDialog({ tier, open, onClose }: { tier?: AccessTier; open: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<TierDraft>(() => draftFor(tier));
  const save = useAccessControlChange<Save>(
    (change) =>
      change.mode === 'new' ? adminAccessControlClient.createTier(change.input) : adminAccessControlClient.updateTier(change.code, change.input),
    'adminAccessControlTierSaved',
    onClose
  );
  const fieldError = (field: string) => (save.error?.field === field ? accessControlErrorText(save.error, t) : undefined);
  const formError = save.isError && !['tier.code', 'tier.name_en', 'tier.rank'].includes(save.error.field ?? '') ? accessControlErrorText(save.error, t) : null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const shared = { nameUr: draft.nameUr.trim() || null, rank: Number(draft.rank), scopeKind: draft.scopeKind };
    if (tier) {
      save.mutate({ mode: 'edit', code: tier.code, input: { ...shared, nameEn: draft.nameEn.trim() || null, active: draft.active } });
    } else {
      save.mutate({ mode: 'new', input: { ...shared, code: draft.code.trim(), nameEn: draft.nameEn.trim() } });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent
        title={t(tier ? 'adminAccessControlEditTier' : 'adminAccessControlAddTier')}
        description={tier ? tier.name : t('adminAccessControlNewTierStartsEmpty')}
        closeLabel={t('dsClose')}
      >
        <form className="space-y-4" onSubmit={submit}>
          {tier ? null : (
            <Input
              label={t('adminAccessControlTierCode')}
              value={draft.code}
              onChange={(event) => setDraft({ ...draft, code: event.target.value })}
              helperText={t('adminAccessControlTierCodeHelp')}
              errorMessage={fieldError('tier.code')}
              pattern="[a-z0-9_]+"
              maxLength={40}
              required
            />
          )}
          <Input
            label={t('adminAccessControlTierNameEn')}
            value={draft.nameEn}
            onChange={(event) => setDraft({ ...draft, nameEn: event.target.value })}
            helperText={tier ? t('adminAccessControlTierNameHelp') : undefined}
            errorMessage={fieldError('tier.name_en')}
            maxLength={60}
            required={!tier}
          />
          <Input
            label={t('adminAccessControlTierNameUr')}
            value={draft.nameUr}
            dir="rtl"
            onChange={(event) => setDraft({ ...draft, nameUr: event.target.value })}
            helperText={t('adminAccessControlTierNameHelp')}
            maxLength={60}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t('adminAccessControlTierRank')}
              type="number"
              inputMode="numeric"
              min={1}
              max={99}
              value={draft.rank}
              onChange={(event) => setDraft({ ...draft, rank: event.target.value })}
              helperText={t('adminAccessControlTierRankHelp')}
              errorMessage={fieldError('tier.rank')}
              required
            />
            <Select
              label={t('adminAccessControlColumnScope')}
              value={draft.scopeKind}
              options={SCOPE_KINDS.map((kind) => ({ value: kind, label: t(SCOPE_KIND_LABEL_KEYS[kind]) }))}
              onChange={(event) => setDraft({ ...draft, scopeKind: event.target.value as ScopeKind })}
            />
          </div>
          {tier ? (
            <label className="flex items-center gap-2 text-sm text-text-primary">
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} />
              {t('adminAccessControlTierInUse')}
            </label>
          ) : null}
          {formError ? <ValidationMessage>{formError}</ValidationMessage> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
              {t('dsDialogCancel')}
            </Button>
            <Button type="submit" loading={save.isPending}>
              {t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const SCOPE_KIND_HELP_KEYS: Record<ScopeKind, TranslationKey> = {
  all: 'adminAccessScopeKindAllHelp',
  countries: 'adminAccessScopeKindCountriesHelp',
  campaigns: 'adminAccessScopeKindCampaignsHelp',
};

/** What rank, scope type and status mean, beside the list. */
function RolesHelp() {
  const { t } = useLanguage();
  return (
    <section aria-labelledby="roles-help-title" className="rounded-xl border border-border bg-surface-sunken px-4 py-3 text-sm text-text-secondary">
      <h2 id="roles-help-title" className="flex items-center gap-2 font-medium text-text-primary">
        <Info className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
        {t('adminAccessControlRolesHelpTitle')}
      </h2>
      <ul className="mt-2 list-disc space-y-1 ps-5">
        <li>{t('adminAccessControlRolesHelpRank')}</li>
        <li>
          {t('adminAccessControlRolesHelpScope')}
          <ul className="mt-1 list-[circle] space-y-0.5 ps-5">
            {SCOPE_KINDS.map((kind) => (
              <li key={kind}>
                <span className="font-medium text-text-primary">{t(SCOPE_KIND_LABEL_KEYS[kind])}</span> — {t(SCOPE_KIND_HELP_KEYS[kind])}
              </li>
            ))}
          </ul>
        </li>
        <li>{t('adminAccessControlRolesHelpStatus')}</li>
      </ul>
    </section>
  );
}

/** The staff tiers, highest first: names, rank, scope type and whether each is in use. */
export function TiersSection({ snapshot }: { snapshot: AccessControlSnapshot }) {
  const { t } = useLanguage();
  const [editing, setEditing] = useState<AccessTier | 'new' | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-text-secondary">{t('adminAccessControlTiersIntro')}</p>
        <Button leadingIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')} className="shrink-0">
          {t('adminAccessControlAddTier')}
        </Button>
      </div>
      <RolesHelp />
      <Card noPadding>
        <DataTable
          rows={snapshot.tiers}
          getRowId={(tier) => tier.code}
          columns={[
            {
              key: 'tier',
              header: t('adminAccessControlColumnTier'),
              render: (tier) => (
                <div className="min-w-0">
                  <p className="font-medium text-text-primary">{tier.name}</p>
                  <p className="break-all text-xs text-text-secondary">{tier.code}</p>
                </div>
              ),
            },
            { key: 'rank', header: t('adminAccessControlColumnRank'), render: (tier) => tier.rank },
            { key: 'scope', header: t('adminAccessControlColumnScope'), render: (tier) => t(SCOPE_KIND_LABEL_KEYS[tier.scopeKind]) },
            { key: 'staff', header: t('adminAccessControlColumnStaff'), render: (tier) => tier.activeStaffCount },
            {
              key: 'status',
              header: t('adminAccessControlColumnStatus'),
              render: (tier) => (
                <Badge tone={tier.active ? 'success' : 'neutral'}>
                  {t(tier.active ? 'adminAccessControlTierActive' : 'adminAccessControlTierInactive')}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: '',
              phoneFullWidth: true,
              render: (tier) =>
                tier.locked ? (
                  <Badge tone="neutral">{t('adminAccessControlTierLocked')}</Badge>
                ) : (
                  <Button variant="outline" size="sm" leadingIcon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(tier)} aria-label={`${t('adminAccessControlEditTier')}: ${tier.name}`}>
                    {t('adminAccessControlEditTier')}
                  </Button>
                ),
            },
          ]}
        />
      </Card>
      {editing ? <TierDialog key={editing === 'new' ? 'new' : editing.code} tier={editing === 'new' ? undefined : editing} open onClose={() => setEditing(null)} /> : null}
    </div>
  );
}
