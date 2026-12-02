import { useEffect, useState } from 'react';
import { Save, Stethoscope } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import {
  Button,
  Card,
  ErrorState,
  ForbiddenState,
  HelperText,
  Input,
  LoadingState,
  OfflineState,
  Textarea,
  ValidationMessage,
} from '../../../../design-system';
import { formatDate } from '../../../../../../shared/i18n/locale';
import type { AdminQvcAppointmentSettingUpdateInput } from '../../../../lib/admin-qvc-appointment-setting-client';
import { useQvcAppointmentSetting } from '../hooks/useQvcAppointmentSetting';
import { useUpdateQvcAppointmentSetting } from '../hooks/useUpdateQvcAppointmentSetting';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';

/**
 * The default QVC appointment (centre, address, date, time) filled in when staff
 * book a candidate's QVC appointment. Staff can still change them for that
 * candidate, and each booking keeps its own copy -- so saving here only affects
 * bookings made afterwards. Same shape as MedicalAppointmentSettingForm.
 */
export function QvcAppointmentSettingForm() {
  const { t, language } = useLanguage();
  const { signOut } = useStaffAuth();
  const query = useQvcAppointmentSetting();
  const mutation = useUpdateQvcAppointmentSetting();
  const [values, setValues] = useState<AdminQvcAppointmentSettingUpdateInput | null>(null);

  useEffect(() => {
    if (query.data && values === null) {
      setValues({
        centerName: query.data.centerName ?? '',
        centerAddress: query.data.centerAddress ?? '',
        appointmentOn: query.data.appointmentOn ?? '',
        appointmentTime: query.data.appointmentTime ?? '',
      });
    }
  }, [query.data, values]);

  useEffect(() => {
    const code = query.error?.code ?? mutation.error?.code;
    if (code === 'SESSION_EXPIRED') signOut('expired');
    else if (code === 'INACTIVE_ACCOUNT') signOut('manual');
  }, [query.error, mutation.error, signOut]);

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

  if (values === null || !query.data) return null;

  const settings = query.data;
  const update = (field: keyof AdminQvcAppointmentSettingUpdateInput) => (value: string) =>
    setValues((current) => (current ? { ...current, [field]: value } : current));
  const errorMessage = mutation.isError && mutation.error.code === 'VALIDATION_FAILED' ? mutation.error.message : undefined;

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center gap-3 border-b border-border-subtle bg-surface-sunken px-5 py-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-subtle text-brand">
          <Stethoscope className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-semibold text-text-primary">{t('adminQvcAppointmentSettingCardTitle')}</h2>
          <p className="text-xs text-text-secondary">{t('adminQvcAppointmentSettingCardDescription')}</p>
        </div>
      </div>
      <div className="space-y-4 p-5">
        <Input
          label={t('adminWorkflowQvcCenterNameLabel')}
          value={values.centerName}
          maxLength={150}
          onChange={(event) => update('centerName')(event.target.value)}
        />
        <Textarea
          label={t('adminWorkflowQvcCenterAddressLabel')}
          value={values.centerAddress}
          maxLength={500}
          rows={2}
          onChange={(event) => update('centerAddress')(event.target.value)}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            type="date"
            label={t('adminWorkflowQvcAppointmentDateLabel')}
            value={values.appointmentOn}
            onChange={(event) => update('appointmentOn')(event.target.value)}
          />
          <Input
            type="time"
            label={t('adminWorkflowQvcAppointmentTimeLabel')}
            value={values.appointmentTime}
            onChange={(event) => update('appointmentTime')(event.target.value)}
          />
        </div>
        <HelperText>{t('adminQvcAppointmentSettingHelper')}</HelperText>

        {errorMessage ? <ValidationMessage>{errorMessage}</ValidationMessage> : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
          <HelperText>
            {t('adminAiCallSettingsUpdatedBy')}:{' '}
            {settings.updatedBy ? staffActorLabel(settings.updatedBy, t) : t('adminCommunicationSystemActor')} ·{' '}
            {formatDate(settings.updatedAt, language, { dateStyle: 'medium', timeStyle: 'short' })}
          </HelperText>
          <Button onClick={() => mutation.mutate(values)} loading={mutation.isPending}>
            <Save className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t('adminQvcAppointmentSettingSaveAction')}
          </Button>
        </div>
      </div>
    </Card>
  );
}
