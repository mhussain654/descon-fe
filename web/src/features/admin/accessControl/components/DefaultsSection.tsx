import { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Card, Select, ValidationMessage } from '../../../../design-system';
import { ACCESS_LEVEL_LABEL_KEYS } from '../../../../../../shared/adminTeamAccess/labels';
import type { AccessLevel } from '../../../../../../shared/adminTeamAccess/types';
import { adminAccessControlClient, type AccessControlSnapshot } from '../../../../lib/admin-access-control-client';
import { accessControlErrorText, useAccessControlChange } from '../hooks/useAccessControl';

type Grid = Record<string, Record<string, AccessLevel>>;

function gridFrom(snapshot: AccessControlSnapshot): Grid {
  return Object.fromEntries(
    snapshot.tiers.map((tier) => [
      tier.code,
      Object.fromEntries(snapshot.modules.map((access) => [access.code, snapshot.defaults[tier.code]?.[access.code] ?? 'none'])),
    ])
  );
}

/** Per tier, only the modules whose default changed (none clears it). */
function changesFrom(initial: Grid, draft: Grid): [string, Record<string, AccessLevel | null>][] {
  return Object.entries(draft)
    .map(([tier, levels]): [string, Record<string, AccessLevel | null>] => [
      tier,
      Object.fromEntries(
        Object.entries(levels)
          .filter(([module, level]) => level !== initial[tier]?.[module])
          .map(([module, level]) => [module, level === 'none' ? null : level])
      ),
    ])
    .filter(([, levels]) => Object.keys(levels).length > 0);
}

/** Each tier's default level on every part of the app, tiers in use as columns. */
export function DefaultsSection({ snapshot }: { snapshot: AccessControlSnapshot }) {
  const { t } = useLanguage();
  const initial = useMemo(() => gridFrom(snapshot), [snapshot]);
  const [draft, setDraft] = useState<Grid>(initial);
  useEffect(() => setDraft(initial), [initial]);
  const tiers = snapshot.tiers.filter((tier) => tier.active);
  const changes = changesFrom(initial, draft);

  const save = useAccessControlChange<[string, Record<string, AccessLevel | null>][]>(
    async (pending) => {
      let latest = snapshot;
      for (const [tier, levels] of pending) latest = await adminAccessControlClient.updateTierDefaults(tier, levels);
      return latest;
    },
    'adminAccessControlDefaultsSaved'
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">{t('adminAccessControlDefaultsIntro')}</p>
      <Card noPadding>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="bg-surface-sunken text-xs uppercase tracking-wide text-text-secondary">
              <tr>
                <th scope="col" className="sticky start-0 bg-surface-sunken px-4 py-3 text-start font-semibold">
                  {t('adminAccessControlDefaultsColumnModule')}
                </th>
                {tiers.map((tier) => (
                  <th key={tier.code} scope="col" className="px-3 py-3 text-start font-semibold">
                    {tier.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {snapshot.modules.map((access) => {
                const options = (['none', ...access.allowedLevels] as AccessLevel[]).map((level) => ({ value: level, label: t(ACCESS_LEVEL_LABEL_KEYS[level]) }));
                return (
                  <tr key={access.code} className={access.active ? undefined : 'opacity-60'}>
                    <th scope="row" className="sticky start-0 bg-surface-raised px-4 py-2 text-start font-medium text-text-primary">
                      {access.name}
                    </th>
                    {tiers.map((tier) => (
                      <td key={tier.code} className="min-w-52 px-3 py-1.5">
                        <Select
                          fieldSize="sm"
                          aria-label={`${tier.name}: ${access.name}`}
                          options={options}
                          value={draft[tier.code]?.[access.code] ?? 'none'}
                          disabled={tier.locked}
                          onChange={(event) =>
                            setDraft({ ...draft, [tier.code]: { ...draft[tier.code], [access.code]: event.target.value as AccessLevel } })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      {save.isError ? <ValidationMessage>{accessControlErrorText(save.error, t)}</ValidationMessage> : null}
      <div className="flex flex-wrap gap-2">
        <Button leadingIcon={<Save className="h-4 w-4" />} disabled={changes.length === 0} loading={save.isPending} onClick={() => save.mutate(changes)}>
          {t('adminAccessControlDefaultsSave')}
        </Button>
        <Button variant="text" disabled={changes.length === 0 || save.isPending} onClick={() => setDraft(initial)}>
          {t('dsDialogCancel')}
        </Button>
      </div>
    </div>
  );
}
