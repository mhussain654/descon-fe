import { useState } from 'react';
import { Save } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Card, ValidationMessage } from '../../../../design-system';
import { ACCESS_LEVEL_LABEL_KEYS, GRANTABLE_LEVELS } from '../../../../../../shared/adminTeamAccess/labels';
import type { AccessLevel } from '../../../../../../shared/adminTeamAccess/types';
import { adminAccessControlClient, type AccessControlSnapshot, type AccessModuleSetting } from '../../../../lib/admin-access-control-client';
import { accessControlErrorText, useAccessControlChange } from '../hooks/useAccessControl';
import { AccessSwitch } from './AccessSwitch';

function sameLevels(left: AccessLevel[], right: AccessLevel[]) {
  return left.length === right.length && left.every((level) => right.includes(level));
}

function ModuleRow({ access }: { access: AccessModuleSetting }) {
  const { t } = useLanguage();
  const [levels, setLevels] = useState<AccessLevel[]>(access.allowedLevels);
  const [active, setActive] = useState(access.active);
  const save = useAccessControlChange<{ allowedLevels?: AccessLevel[]; active?: boolean }>(
    (input) => adminAccessControlClient.updateModule(access.code, input),
    'adminAccessControlModuleSaved'
  );
  const levelsChanged = !sameLevels(levels, access.allowedLevels);
  const dirty = levelsChanged || active !== access.active;
  const toggle = (level: AccessLevel, checked: boolean) =>
    setLevels(checked ? GRANTABLE_LEVELS.filter((item) => item === level || levels.includes(item)) : levels.filter((item) => item !== level));

  return (
    <li className="grid gap-3 px-4 py-3 lg:grid-cols-[14rem_minmax(0,1fr)_7rem_6rem] lg:items-center lg:gap-4">
      <div className="min-w-0">
        <p className="font-medium text-text-primary">{access.name}</p>
        {access.locked ? <p className="text-xs text-text-secondary">{t('adminAccessControlModuleLocked')}</p> : null}
      </div>
      <fieldset className="min-w-0" disabled={access.locked}>
        <legend className="sr-only">{`${t('adminAccessControlModuleLevels')}: ${access.name}`}</legend>
        <p aria-hidden="true" className="mb-1 text-xs text-text-secondary lg:hidden">
          {t('adminAccessControlModuleLevels')}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {GRANTABLE_LEVELS.map((level) => (
            <label key={level} className="flex items-center gap-2 text-sm text-text-primary">
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={levels.includes(level)} onChange={(event) => toggle(level, event.target.checked)} />
              {t(ACCESS_LEVEL_LABEL_KEYS[level])}
            </label>
          ))}
        </div>
        {save.isError ? <ValidationMessage>{accessControlErrorText(save.error, t)}</ValidationMessage> : null}
      </fieldset>
      <div className="flex items-center gap-2">
        <AccessSwitch
          checked={active}
          onChange={setActive}
          disabled={access.locked}
          label={`${t('adminAccessControlModuleActive')}: ${access.name}`}
        />
        <span aria-hidden="true" className="text-sm text-text-secondary lg:hidden">
          {t('adminAccessControlModuleActive')}
        </span>
      </div>
      <div>
        {access.locked ? null : (
          <Button
            size="sm"
            variant="outline"
            leadingIcon={<Save className="h-4 w-4" />}
            disabled={!dirty || levels.length === 0}
            loading={save.isPending}
            aria-label={`${t('save')}: ${access.name}`}
            onClick={() => save.mutate({ ...(levelsChanged ? { allowedLevels: levels } : {}), ...(active !== access.active ? { active } : {}) })}
          >
            {t('save')}
          </Button>
        )}
      </div>
    </li>
  );
}

/** Which levels each part of the app offers, and whether it is in use. */
export function ModulesSection({ snapshot }: { snapshot: AccessControlSnapshot }) {
  const { t } = useLanguage();
  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">{t('adminAccessControlModulesIntro')}</p>
      <Card noPadding>
        <div
          aria-hidden="true"
          className="hidden border-b border-border bg-surface-sunken px-4 py-2 text-xs font-semibold uppercase tracking-wide text-text-secondary lg:grid lg:grid-cols-[14rem_minmax(0,1fr)_7rem_6rem] lg:gap-4"
        >
          <span>{t('adminAccessControlDefaultsColumnModule')}</span>
          <span>{t('adminAccessControlModuleLevels')}</span>
          <span>{t('adminAccessControlModuleActive')}</span>
          <span />
        </div>
        <ul className="divide-y divide-border">
          {snapshot.modules.map((access) => (
            <ModuleRow key={`${access.code}:${access.allowedLevels.join(',')}:${access.active}`} access={access} />
          ))}
        </ul>
      </Card>
    </div>
  );
}
