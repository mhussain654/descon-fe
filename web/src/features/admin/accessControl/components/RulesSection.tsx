import { useState } from 'react';
import { Save } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Card, Input, ValidationMessage } from '../../../../design-system';
import { adminAccessControlClient, type AccessControlSnapshot } from '../../../../lib/admin-access-control-client';
import { accessControlErrorText, useAccessControlChange } from '../hooks/useAccessControl';

const MIN_SUPER_USERS = 1;
const MAX_SUPER_USERS = 20;

/** The access rules: cascade removal and the minimum number of active Super Users. */
export function RulesSection({ snapshot }: { snapshot: AccessControlSnapshot }) {
  const { t } = useLanguage();
  const { rules } = snapshot;
  const [cascade, setCascade] = useState(rules.cascadeRemoval);
  const [minimum, setMinimum] = useState(String(rules.minActiveSuperUsers));
  const save = useAccessControlChange<{ cascadeRemoval: boolean; minActiveSuperUsers: number }>(
    (input) => adminAccessControlClient.updateRules(input),
    'adminAccessControlRulesSaved'
  );
  const minimumValue = Number(minimum);
  const minimumValid = /^\d+$/.test(minimum) && minimumValue >= MIN_SUPER_USERS && minimumValue <= MAX_SUPER_USERS;
  const dirty = cascade !== rules.cascadeRemoval || minimum !== String(rules.minActiveSuperUsers);

  return (
    <Card>
      <div className="divide-y divide-border">
        <div className="flex items-start justify-between gap-4 pb-4">
          <div className="min-w-0">
            <p id="access-rule-cascade-label" className="text-sm font-medium text-text-primary">{t('adminAccessControlCascadeLabel')}</p>
            <p id="access-rule-cascade-description" className="mt-0.5 text-xs text-text-secondary">{t('adminAccessControlCascadeDescription')}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cascade}
            aria-labelledby="access-rule-cascade-label"
            aria-describedby="access-rule-cascade-description"
            onClick={() => setCascade(!cascade)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${cascade ? 'bg-brand' : 'bg-border'}`}
          >
            <span className="sr-only">{cascade ? t('adminAppSettingsOn') : t('adminAppSettingsOff')}</span>
            <span aria-hidden="true" className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${cascade ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0.5 rtl:-translate-x-0.5'}`} />
          </button>
        </div>
        <div className="pt-4 sm:max-w-sm">
          <Input
            label={t('adminAccessControlMinSuperUsersLabel')}
            type="number"
            inputMode="numeric"
            min={MIN_SUPER_USERS}
            max={MAX_SUPER_USERS}
            value={minimum}
            onChange={(event) => setMinimum(event.target.value)}
            helperText={t('adminAccessControlMinSuperUsersHelp')}
            errorMessage={minimumValid ? undefined : t('adminAccessControlMinSuperUsersError')}
          />
          <p className="mt-2 text-xs text-text-secondary">
            {t('adminAccessControlActiveSuperUsers')} {rules.activeSuperUsers}
          </p>
        </div>
      </div>
      {save.isError ? <div className="mt-4"><ValidationMessage>{accessControlErrorText(save.error, t)}</ValidationMessage></div> : null}
      <div className="mt-6">
        <Button
          leadingIcon={<Save className="h-4 w-4" />}
          disabled={!dirty || !minimumValid}
          loading={save.isPending}
          onClick={() => save.mutate({ cascadeRemoval: cascade, minActiveSuperUsers: minimumValue })}
        >
          {t('save')}
        </Button>
      </div>
    </Card>
  );
}
