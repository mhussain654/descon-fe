import { useEffect, useState } from 'react';
import { Info, MessageSquare, Pencil, Plus, Trash2 } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, ForbiddenState, Input, LoadingState, OfflineState, Select } from '../../../../design-system';
import { formatDate } from '../../../../../../shared/i18n/locale';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { smsMessageLabel } from '../../../../../../shared/adminCandidateSms/messageLabels';
import { smsVariableLabelKey } from '../../../../../../shared/adminCandidateSms/messageLabels';
import { ORDERED_WORKFLOW_STAGE_CODES, workflowStageLabelKey } from '../../../../../../shared/adminCandidates/workflowStageLabels';
import { CUSTOM_SMS_VARIABLES, type CustomSmsVariable } from '../../../../../../shared/adminAppSettings/types';
import type { SmsTemplate } from '../../../../lib/admin-app-settings-client';
import { useSmsTemplates } from '../hooks/useSmsTemplates';
import { useCreateSmsTemplate, useDeleteSmsTemplate, useUpdateSmsTemplate } from '../hooks/useUpdateSmsTemplate';

/**
 * Settings' SMS settings tab: each send.pk message's English and Urdu template
 * ids and on/off switch, editable in place -- plus messages a developer adds
 * themselves, each with its own name, the values its template uses and the
 * stage it is sent on automatically.
 */
export function SmsTemplateList() {
  const { t } = useLanguage();
  const { signOut } = useStaffAuth();
  const query = useSmsTemplates();
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (query.error?.code === 'SESSION_EXPIRED') signOut('expired');
    else if (query.error?.code === 'INACTIVE_ACCOUNT') signOut('manual');
  }, [query.error, signOut]);

  if (query.isLoading) return <LoadingState message={t('loading')} />;

  if (query.isError) {
    const error = query.error;
    if (error?.code === 'OFFLINE') {
      return <OfflineState title={t('dsOfflineTitle')} description={t('dsOfflineDescription')} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
    }
    if (error?.code === 'FORBIDDEN') return <ForbiddenState title={t('dsForbiddenTitle')} description={t('dsForbiddenDescription')} />;
    if (error?.code === 'SESSION_EXPIRED' || error?.code === 'INACTIVE_ACCOUNT') return null;
    return <ErrorState message={error?.message || t('somethingWentWrong')} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
  }

  const templates = query.data ?? [];
  if (templates.length === 0) {
    return <EmptyState title={t('adminSmsTemplatesEmptyTitle')} description={t('adminSmsTemplatesEmptyDescription')} />;
  }

  return (
    <>
      <p className="mb-4 text-sm text-text-secondary">{t('adminSmsTemplatesIntro')}</p>
      <div role="note" className="mb-4 flex items-start gap-2 rounded-xl border border-info bg-info-subtle px-4 py-3 text-sm text-info-emphasis">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>{t('adminSmsTemplatesManualNote')}</p>
      </div>
      <div className="mb-4 flex justify-end">
        <Button size="sm" onClick={() => setAdding(true)} disabled={adding}>
          <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {t('adminSmsTemplatesAddAction')}
        </Button>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {adding ? <EditMode onDone={() => setAdding(false)} /> : null}
        {templates.map((template) => <SmsTemplateRow key={template.messageCode} template={template} />)}
      </div>
    </>
  );
}

function SmsTemplateRow({ template }: { template: SmsTemplate }) {
  const [isEditing, setIsEditing] = useState(false);

  if (!isEditing) return <ViewMode template={template} onEdit={() => setIsEditing(true)} />;
  return <EditMode template={template} onDone={() => setIsEditing(false)} />;
}

function ViewMode({ template, onEdit }: { template: SmsTemplate; onEdit: () => void }) {
  const { t, language } = useLanguage();
  const label = smsMessageLabel(template, t, language);
  const status = !template.templateIdEn
    ? { tone: 'warning' as const, label: t('adminSmsTemplatesStatusNoTemplate') }
    : template.enabled
      ? { tone: 'success' as const, label: t('adminSmsTemplatesStatusAutomatic') }
      : { tone: 'neutral' as const, label: t('adminSmsTemplatesStatusManual') };

  return (
    <Card className="h-full border-t-4 border-t-brand p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-subtle text-brand"><MessageSquare className="h-4 w-4" aria-hidden="true" /></span>
          <h3 className="text-sm font-semibold text-text-primary">{label}</h3>
          <Badge tone={status.tone}>{status.label}</Badge>
          {template.custom ? <Badge tone="info">{t('adminSmsTemplatesCustomBadge')}</Badge> : null}
        </div>
        <Button variant="outline" size="sm" onClick={onEdit} aria-label={`${t('adminSmsTemplatesEditAction')}: ${label}`}>
          <Pencil className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {t('adminSmsTemplatesEditAction')}
        </Button>
      </div>
      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border-subtle bg-surface-sunken p-3">
        <TemplateId label={t('adminSmsTemplatesEnglishId')} value={template.templateIdEn} />
        <TemplateId label={t('adminSmsTemplatesUrduId')} value={template.templateIdUr} />
      </dl>
      {template.custom ? (
        <p className="mt-3 text-xs text-text-secondary">
          {t('adminSmsTemplatesSendOnStageLabel')}: {template.workflowStageCode ? stageLabel(template.workflowStageCode, t) : t('adminSmsTemplatesManualOnly')}
        </p>
      ) : null}
      <Variables variables={template.variables} />
      <p className="mt-3 text-xs text-text-tertiary">
        {t('adminAiCallSettingsUpdatedBy')}:{' '}
        {template.updatedBy ? `${template.updatedBy.role} (${template.updatedBy.id})` : t('adminCommunicationSystemActor')} ·{' '}
        {formatDate(template.updatedAt, language, { dateStyle: 'medium', timeStyle: 'short' })}
      </p>
    </Card>
  );
}

/** Edits a message, or adds a new custom one when no `template` is given. */
function EditMode({ template, onDone }: { template?: SmsTemplate; onDone: () => void }) {
  const { t, language } = useLanguage();
  const isNew = !template;
  const isCustom = isNew || template.custom;
  const [messageCode, setMessageCode] = useState('');
  const [nameEn, setNameEn] = useState(template?.nameEn ?? '');
  const [nameUr, setNameUr] = useState(template?.nameUr ?? '');
  const [templateIdEn, setTemplateIdEn] = useState(template?.templateIdEn ?? '');
  const [templateIdUr, setTemplateIdUr] = useState(template?.templateIdUr ?? '');
  const [enabled, setEnabled] = useState(template?.enabled ?? false);
  const [stageCode, setStageCode] = useState(template?.workflowStageCode ?? '');
  const [variables, setVariables] = useState<CustomSmsVariable[]>((template?.variables ?? []) as CustomSmsVariable[]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const update = useUpdateSmsTemplate();
  const create = useCreateSmsTemplate();
  const remove = useDeleteSmsTemplate();
  const mutation = isNew ? create : update;
  const label = template ? smsMessageLabel(template, t, language) : t('adminSmsTemplatesAddTitle');
  const missingStage = isCustom && enabled && !stageCode;
  const missingName = isCustom && (!nameEn.trim() || !nameUr.trim() || (isNew && !messageCode.trim()));

  const save = () => {
    if (missingStage || missingName) return;
    const custom = isCustom ? { nameEn, nameUr, workflowStageCode: stageCode, customVariables: variables } : {};
    const input = { templateIdEn, templateIdUr, ...(isNew || template.canDisable ? { enabled } : {}), ...custom };
    if (isNew) create.mutate({ ...input, messageCode, nameEn, nameUr }, { onSuccess: onDone });
    else update.mutate({ messageCode: template.messageCode, input }, { onSuccess: onDone });
  };

  const toggleVariable = (variable: CustomSmsVariable) =>
    setVariables((current) => (current.includes(variable) ? current.filter((value) => value !== variable) : [...current, variable]));

  const errorMessage = mutation.isError ? mutation.error.message || t('somethingWentWrong') : undefined;
  const deleteError = remove.isError ? remove.error.message || t('somethingWentWrong') : undefined;

  return (
    <Card className="h-full border-t-4 border-t-warning p-5 shadow-md">
      <h3 className="mb-3 text-sm font-semibold text-text-primary">{label}</h3>
      <div className="space-y-3">
        {isNew ? (
          <Input
            label={t('adminSmsTemplatesCodeLabel')}
            helperText={t('adminSmsTemplatesCodeHint')}
            value={messageCode}
            onChange={(event) => setMessageCode(event.target.value)}
            dir="ltr"
            maxLength={50}
            autoComplete="off"
          />
        ) : null}
        {isCustom ? (
          <>
            <Input label={t('adminSmsTemplatesNameEnLabel')} value={nameEn} onChange={(event) => setNameEn(event.target.value)} maxLength={120} autoComplete="off" />
            <Input label={t('adminSmsTemplatesNameUrLabel')} value={nameUr} onChange={(event) => setNameUr(event.target.value)} dir="rtl" maxLength={120} autoComplete="off" />
          </>
        ) : null}
        <Input
          label={t('adminSmsTemplatesEnglishId')}
          helperText={t('adminSmsTemplatesEnglishHint')}
          value={templateIdEn}
          onChange={(event) => setTemplateIdEn(event.target.value)}
          errorMessage={errorMessage}
          dir="ltr"
          inputMode="numeric"
          maxLength={20}
          autoComplete="off"
        />
        <Input
          label={t('adminSmsTemplatesUrduId')}
          helperText={t('adminSmsTemplatesUrduHint')}
          value={templateIdUr}
          onChange={(event) => setTemplateIdUr(event.target.value)}
          dir="ltr"
          inputMode="numeric"
          maxLength={20}
          autoComplete="off"
        />
        {isNew || template.canDisable ? (
          <Select
            label={t('adminSmsTemplatesSendLabel')}
            value={enabled ? 'on' : 'off'}
            onChange={(event) => setEnabled(event.target.value === 'on')}
            options={[
              { value: 'on', label: t('adminAppSettingsOn') },
              { value: 'off', label: t('adminAppSettingsOff') },
            ]}
          />
        ) : (
          <p className="rounded-lg bg-warning-subtle px-3 py-2 text-xs text-warning-emphasis">{t('adminSmsTemplatesOtpAlwaysOn')}</p>
        )}
        {isCustom ? (
          <>
            <Select
              label={t('adminSmsTemplatesSendOnStageLabel')}
              helperText={missingStage ? undefined : t('adminSmsTemplatesSendOnStageHint')}
              errorMessage={missingStage ? t('adminSmsTemplatesStageRequired') : undefined}
              value={stageCode}
              onChange={(event) => setStageCode(event.target.value)}
              options={[
                { value: '', label: t('adminSmsTemplatesManualOnly') },
                ...ORDERED_WORKFLOW_STAGE_CODES.map((code) => ({ value: code, label: stageLabel(code, t) })),
              ]}
            />
            <fieldset>
              <legend className="mb-1.5 text-xs font-medium text-text-tertiary">{t('adminSmsTemplatesVariables')}</legend>
              <div className="flex flex-wrap gap-4">
                {CUSTOM_SMS_VARIABLES.map((variable) => (
                  <label key={variable} className="inline-flex items-center gap-2 text-sm text-text-primary">
                    <input type="checkbox" checked={variables.includes(variable)} onChange={() => toggleVariable(variable)} className="h-4 w-4 accent-brand" />
                    {t(smsVariableLabelKey(variable))} <code dir="ltr" className="text-xs text-text-secondary">#{variable}#</code>
                  </label>
                ))}
              </div>
            </fieldset>
            {missingName ? <p className="text-xs text-text-tertiary">{t('adminSmsTemplatesNameRequired')}</p> : null}
          </>
        ) : (
          <Variables variables={template.variables} />
        )}
        {deleteError ? <p className="text-xs text-danger-emphasis">{deleteError}</p> : null}
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {template?.custom ? (
          <Button variant="text" size="sm" className="me-auto" onClick={() => setConfirmDelete(true)} disabled={remove.isPending}>
            <Trash2 className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {t('adminSmsTemplatesDeleteAction')}
          </Button>
        ) : null}
        <Button variant="outline" size="sm" onClick={onDone} disabled={mutation.isPending}>
          {t('adminSmsTemplatesCancelAction')}
        </Button>
        <Button size="sm" onClick={save} loading={mutation.isPending} disabled={missingStage || missingName}>
          {t('adminSmsTemplatesSaveAction')}
        </Button>
      </div>
      {template?.custom ? (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={t('adminSmsTemplatesDeleteTitle')}
          description={t('adminSmsTemplatesDeleteDescription')}
          confirmLabel={t('adminSmsTemplatesDeleteAction')}
          confirmVariant="destructive"
          cancelLabel={t('adminSmsTemplatesCancelAction')}
          closeLabel={t('dsClose')}
          onConfirm={() => {
            setConfirmDelete(false);
            remove.mutate(template.messageCode, { onSuccess: onDone });
          }}
          isConfirming={remove.isPending}
        />
      ) : null}
    </Card>
  );
}

function stageLabel(code: string, t: (key: TranslationKey) => string): string {
  const key = workflowStageLabelKey(code);
  return key ? t(key) : code;
}

function TemplateId({ label, value }: { label: string; value: string | null }) {
  const { t } = useLanguage();

  return (
    <div className="min-w-0">
      <dt className="mb-1 text-xs font-medium text-text-tertiary">{label}</dt>
      <dd>
        {value ? (
          <span dir="ltr" className="font-mono text-sm text-text-primary">{value}</span>
        ) : (
          <span className="text-sm italic text-text-tertiary">{t('adminSmsTemplatesNotSet')}</span>
        )}
      </dd>
    </div>
  );
}

/** The values the message sends, written the way send.pk templates use them (#name#). */
function Variables({ variables }: { variables: string[] }) {
  const { t } = useLanguage();

  return (
    <div className="mt-3">
      <p className="mb-1.5 text-xs font-medium text-text-tertiary">{t('adminSmsTemplatesVariables')}</p>
      {variables.length === 0 ? (
        <p className="text-xs text-text-tertiary">{t('adminSmsTemplatesNoVariables')}</p>
      ) : (
        <div dir="ltr" className="flex flex-wrap gap-1.5">
          {variables.map((variable) => (
            <code key={variable} className="rounded-md bg-surface-sunken px-1.5 py-0.5 text-xs text-text-secondary">#{variable}#</code>
          ))}
        </div>
      )}
    </div>
  );
}
