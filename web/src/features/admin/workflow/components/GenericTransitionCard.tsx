import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AllowedWorkflowTransition, WorkflowTransitionField } from '../../../../../../shared/adminWorkflow/types';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, ConfirmDialog, Input, ValidationMessage } from '../../../../design-system';
import { toWorkflowBlockingReason, WORKFLOW_BLOCKING_REASON_KEYS } from '../../../../../../shared/adminWorkflow/blockingReasons';
import { transitionGuidanceKey } from '../../../../../../shared/adminWorkflow/staffGuidance';

const FIELD_LABEL_KEYS: Record<string, TranslationKey> = {
  medical_center_name: 'adminWorkflowMedicalCenterNameLabel',
  medical_center_address: 'adminWorkflowMedicalCenterAddressLabel',
  medical_appointment_date: 'adminWorkflowMedicalAppointmentDateLabel',
  medical_appointment_time: 'adminWorkflowMedicalAppointmentTimeLabel',
  medical_outcome_code: 'adminWorkflowMedicalOutcomeLabel',
  medical_result_date: 'adminWorkflowMedicalResultDateLabel',
  e_number: 'adminWorkflowENumberLabel',
  e_number_received_on: 'adminWorkflowENumberReceivedOnLabel',
  biometric_completed_on: 'adminWorkflowBiometricCompletedOnLabel',
  protection_call_status: 'adminWorkflowProtectionCallStatusLabel',
  protection_call_on: 'adminWorkflowProtectionCallOnLabel',
  ticket_handed_over_on: 'adminWorkflowTicketHandedOverOnLabel',
  ticket_reference: 'adminWorkflowTicketReferenceLabel',
};

const ENUM_VALUE_KEYS: Record<string, TranslationKey> = {
  fit: 'adminWorkflowMedicalFitOption',
  unfit: 'adminWorkflowMedicalUnfitOption',
  not_required: 'adminWorkflowMedicalNotRequiredOption',
  scheduled: 'adminWorkflowProtectionCallScheduledOption',
  completed: 'adminWorkflowProtectionCallCompletedOption',
};

interface GenericTransitionCardProps {
  transition: AllowedWorkflowTransition;
  canTransition: boolean;
  currentStageCode: string | undefined;
  isSubmitting: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conflictMessage?: string;
  nonFieldError?: string;
  onSubmit: (toStageCode: string, currentStageCode: string | undefined, evidence: Record<string, string>) => void;
  /** Extra status shown next to the stage name (e.g. the medical report's review status). */
  status?: ReactNode;
  /** A further line under the guidance (e.g. when to skip the medical instead). */
  note?: ReactNode;
  /** Another action shown beside "Complete stage" (e.g. Skip medical). */
  secondaryAction?: ReactNode;
}

function inputType(field: WorkflowTransitionField): 'date' | 'datetime-local' | 'time' | 'text' {
  if (field.type === 'iso_date') return 'date';
  if (field.type === 'iso_datetime') return 'datetime-local';
  if (field.type === 'time') return 'time';
  return 'text';
}

/** The values the form opens with: each field's default (e.g. the admin's default medical appointment), if any. */
function defaultValues(fields: WorkflowTransitionField[]): Record<string, string> {
  return Object.fromEntries(
    fields.flatMap((field) => (field.defaultValue ? [[field.name, field.defaultValue] as const] : []))
  );
}

function fieldLabelKey(fieldName: string): TranslationKey {
  return FIELD_LABEL_KEYS[fieldName] ?? 'adminWorkflowUnsupportedAction';
}

function enumValueLabel(value: string, t: (key: TranslationKey) => string): string {
  const key = ENUM_VALUE_KEYS[value];
  return key ? t(key) : value;
}

export function GenericTransitionCard({
  transition,
  canTransition,
  currentStageCode,
  isSubmitting,
  open,
  onOpenChange,
  conflictMessage,
  nonFieldError,
  onSubmit,
  status,
  note,
  secondaryAction,
}: GenericTransitionCardProps) {
  const { t } = useLanguage();
  const [values, setValues] = useState<Record<string, string>>({});
  const [missingFields, setMissingFields] = useState<string[]>([]);

  const supportedFields = transition.fields.every((field) => field.type !== 'unknown' && FIELD_LABEL_KEYS[field.name]);
  const ownEvidenceReasons = useMemo(
    () => new Set(transition.fields.filter((field) => field.required).map((field) => `${field.name}_required`)),
    [transition.fields]
  );
  const genuineBlockingReasons = transition.blockingReasons.filter((reason) => !ownEvidenceReasons.has(reason));
  const canAttempt = supportedFields && (transition.allowed || genuineBlockingReasons.length === 0);

  // Opening the form fills in the defaults; staff may change them before moving
  // the candidate, and what they send is saved for that candidate. Only on
  // opening -- a background refetch while it is open must not undo their edits.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      setValues(defaultValues(transition.fields));
    } else if (!open) {
      setValues({});
      setMissingFields([]);
    }
    wasOpen.current = open;
  }, [open, transition.fields]);

  const confirm = () => {
    const missing = transition.fields
      .filter((field) => field.required && !values[field.name]?.trim())
      .map((field) => field.name);
    if (missing.length > 0) {
      setMissingFields(missing);
      return;
    }

    setMissingFields([]);
    // Optional fields left (or cleared to) blank are not sent: the backend
    // rejects blank strings, and an absent field simply isn't recorded.
    const filled = Object.fromEntries(Object.entries(values).filter(([, value]) => value.trim() !== ''));
    onSubmit(transition.code, currentStageCode, filled);
  };

  return (
    <div className="rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-text-primary">{transition.name}</span>
            {status}
          </div>
          <p className="mt-1 text-sm text-text-secondary">{t(transitionGuidanceKey(transition.code))}</p>
          {note ? <p className="mt-1 text-sm text-text-secondary">{note}</p> : null}
        </div>
        {secondaryAction || (canAttempt && canTransition) ? (
          <div className="flex flex-wrap items-center gap-2">
            {secondaryAction}
            {canAttempt && canTransition ? (
              <Button type="button" onClick={() => onOpenChange(true)}>
                {t('adminWorkflowGenericTransitionAction')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {genuineBlockingReasons.length > 0 ? (
        <ul className="mt-3 space-y-1">
          {genuineBlockingReasons.map((reason) => (
            <li key={reason}>
              <ValidationMessage tone="error">
                {t(WORKFLOW_BLOCKING_REASON_KEYS[toWorkflowBlockingReason(reason)] as TranslationKey)}
              </ValidationMessage>
            </li>
          ))}
        </ul>
      ) : null}
      {!supportedFields ? <ValidationMessage tone="error">{t('adminWorkflowUnsupportedAction')}</ValidationMessage> : null}
      {canAttempt && !canTransition ? (
        <p className="mt-3 text-xs text-text-tertiary">{t('adminWorkflowViewOnlyNotice')}</p>
      ) : null}

      <ConfirmDialog
        open={open}
        onOpenChange={onOpenChange}
        title={transition.name}
        description={t('adminWorkflowGenericTransitionConfirmDescription')}
        confirmLabel={t('adminWorkflowGenericTransitionAction')}
        cancelLabel={t('adminWorkflowCancelAction')}
        closeLabel={t('dsClose')}
        onConfirm={confirm}
        isConfirming={isSubmitting}
      >
        <div className="space-y-4">
          {transition.fields.map((field) =>
            field.type === 'enum' ? (
              <label key={field.name} className="block text-sm text-text-primary">
                <span className="mb-1 block">{t(fieldLabelKey(field.name))}</span>
                <select
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2"
                  value={values[field.name] ?? ''}
                  onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                >
                  <option value="">{t('adminWorkflowSelectOption')}</option>
                  {field.values.map((value) => (
                    <option key={value} value={value}>
                      {enumValueLabel(value, t)}
                    </option>
                  ))}
                </select>
                {missingFields.includes(field.name) ? (
                  <span className="mt-1 block text-xs text-danger">{t('adminWorkflowRequiredFieldError')}</span>
                ) : null}
              </label>
            ) : (
              <Input
                key={field.name}
                type={inputType(field)}
                label={t(fieldLabelKey(field.name))}
                value={values[field.name] ?? ''}
                onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                errorMessage={missingFields.includes(field.name) ? t('adminWorkflowRequiredFieldError') : undefined}
              />
            )
          )}
          {conflictMessage ? <ValidationMessage tone="error">{conflictMessage}</ValidationMessage> : null}
          {nonFieldError ? <ValidationMessage tone="error">{nonFieldError}</ValidationMessage> : null}
        </div>
      </ConfirmDialog>
    </div>
  );
}
