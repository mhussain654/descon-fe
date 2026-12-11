// Translation keys for what the Bulk stage update page shows from the server:
// the values set for everyone (field names and choices) and why a candidate is
// held or was skipped. A code this build does not know gets a safe fallback,
// never a raw code on screen.
import type { TranslationKey } from '../i18n/translations';

export const BULK_FIELD_LABEL_KEYS: Record<string, TranslationKey> = {
  medical_center_name: 'adminWorkflowMedicalCenterNameLabel',
  medical_center_address: 'adminWorkflowMedicalCenterAddressLabel',
  medical_appointment_date: 'adminWorkflowMedicalAppointmentDateLabel',
  medical_appointment_time: 'adminWorkflowMedicalAppointmentTimeLabel',
  medical_outcome_code: 'adminWorkflowMedicalOutcomeLabel',
  medical_result_date: 'adminWorkflowMedicalResultDateLabel',
  appointment_date: 'adminWorkflowQvcAppointmentDateLabel',
  qvc_center_name: 'adminWorkflowQvcCenterNameLabel',
  qvc_center_address: 'adminWorkflowQvcCenterAddressLabel',
  qvc_appointment_time: 'adminWorkflowQvcAppointmentTimeLabel',
  qvc_outcome_code: 'adminWorkflowQvcOutcomeLabel',
  biometric_completed_on: 'adminWorkflowBiometricCompletedOnLabel',
  protection_call_status: 'adminWorkflowProtectionCallStatusLabel',
  protection_call_on: 'adminWorkflowProtectionCallOnLabel',
  appeared_for_protection_on: 'adminWorkflowProtectionAppearedOnLabel',
  ticket_handed_over_on: 'adminWorkflowTicketHandedOverOnLabel',
  mobilized_on: 'adminWorkflowMobilizedOnLabel',
};

export const BULK_VALUE_LABEL_KEYS: Record<string, TranslationKey> = {
  fit: 'adminWorkflowMedicalFitOption',
  unfit: 'adminWorkflowMedicalUnfitOption',
  approved: 'adminWorkflowQvcStatusApproved',
  re_medical: 'adminWorkflowQvcStatusReMedical',
  rejected: 'adminWorkflowQvcStatusRejected',
  scheduled: 'adminWorkflowProtectionCallScheduledOption',
  completed: 'adminWorkflowProtectionCallCompletedOption',
};

/** Why a candidate is held in the list, or was left out of or skipped by a move. */
export const BULK_REASON_LABEL_KEYS: Record<string, TranslationKey> = {
  visa_issued_required: 'adminBulkStageReasonVisaIssuedRequired',
  medical_fit_required: 'adminBulkStageReasonMedicalFitRequired',
  flight_not_departed: 'adminBulkStageReasonFlightNotDeparted',
  flight_details_required: 'adminBulkStageReasonFlightDetailsRequired',
  flight_mobilization_date_invalid: 'adminBulkStageReasonMobilizedBeforeFlight',
  qvc_approval_required: 'adminBulkStageReasonQvcApprovalRequired',
  qvc_rejected: 'adminBulkStageReasonQvcRejected',
  payment_required: 'adminWorkflowBlockingReasonPaymentRequired',
  documents_required: 'adminWorkflowBlockingReasonDocumentsRequired',
  workflow_transition_stale: 'adminBulkStageReasonStageChanged',
  unexpected_error: 'adminBulkStageReasonUnexpected',
};

export const bulkFieldLabelKey = (name: string): TranslationKey => BULK_FIELD_LABEL_KEYS[name] ?? 'adminBulkStageFieldUnknown';

export const bulkReasonLabelKey = (reason: string): TranslationKey => BULK_REASON_LABEL_KEYS[reason] ?? 'adminBulkStageReasonOther';

/** A value as staff read it: a choice's label, or the value itself (a date, a centre name). */
export function bulkValueLabel(value: string, t: (key: TranslationKey) => string): string {
  const key = BULK_VALUE_LABEL_KEYS[value];
  return key ? t(key) : value;
}
