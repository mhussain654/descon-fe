import { WORKFLOW_STAGE_LABEL_KEYS } from '../adminWorkflow/canonicalStages';
import type { TranslationKey } from '../i18n/translations';

/** Backend WorkflowStage catalog, including country-specific deployment stages. */
export const CANDIDATE_LIST_STAGE_LABEL_KEYS: Record<string, TranslationKey> = {
  ...WORKFLOW_STAGE_LABEL_KEYS,
  campaign_nomination: 'adminListStageCampaignNomination',
  medical_pending: 'adminListStageMedicalPending',
  medical_completed: 'adminListStageMedicalCompleted',
  medical_appointment: 'adminListStageMedicalAppointment',
  medical_fit: 'adminListStageMedicalFit',
  gamca_medical_pending: 'adminListStageGamcaMedicalPending',
  gamca_medical_completed: 'adminListStageGamcaMedicalCompleted',
  e_number_processing: 'adminListStageENumberProcessing',
  e_number_requested: 'adminListStageENumberRequested',
  e_number_received: 'adminListStageENumberReceived',
  biometric_completed: 'adminListStageBiometricCompleted',
  visa_stamping_case_prepared: 'adminListStageVisaStampingCasePrepared',
  visa_processing: 'adminListStageVisaProcessing',
  visa_stamping_case_sent: 'adminListStageVisaStampingCaseSent',
  protection_call: 'adminListStageProtectionCall',
  ticket_handover: 'adminListStageTicketHandover',
};

/**
 * Stages no current process has any more (Campaign Nomination, Dec 2026). Their
 * labels stay above for old history entries, but they are not offered as a
 * filter or a choice.
 */
export const RETIRED_STAGE_CODES: readonly string[] = ['campaign_nomination'];

/** Every stage a candidate can be at today, for stage filters. */
export const SELECTABLE_STAGE_CODES = Object.keys(CANDIDATE_LIST_STAGE_LABEL_KEYS).filter(
  (code) => !RETIRED_STAGE_CODES.includes(code)
);

/** Every stage in the backend's own order (WorkflowStage::CANONICAL_STAGES positions), for lists that should read as the candidate's journey. */
export const ORDERED_WORKFLOW_STAGE_CODES = [
  'registered',
  'documents_pending',
  'documents_uploaded',
  'under_verification',
  'verified',
  'medical_pending',
  'medical_completed',
  'medical_appointment',
  'medical_fit',
  'gamca_medical_pending',
  'gamca_medical_completed',
  'e_number_processing',
  'e_number_requested',
  'e_number_received',
  'biometric_completed',
  'visa_stamping_case_prepared',
  'fee_pending',
  'fee_paid',
  'documents_shared_with_qatar_bu',
  'qvc_appointment_booked',
  'qvc_completed_outcome_received',
  'visa_processing',
  'visa_stamping_case_sent',
  'visa_issued_or_rejected',
  'protection_call',
  'appeared_for_protection',
  'ticket_handover',
  'flight_details_uploaded',
  'mobilized',
] as const;

/** The translation key for a stage code, or undefined for a code this build does not know. */
export function workflowStageLabelKey(code: string): TranslationKey | undefined {
  return CANDIDATE_LIST_STAGE_LABEL_KEYS[code];
}

/** Sorts anything with a stage code into the journey order; an unknown code goes last. */
export function sortByWorkflowStageOrder<T>(items: readonly T[], codeOf: (item: T) => string): T[] {
  const order = (code: string) => {
    const index = (ORDERED_WORKFLOW_STAGE_CODES as readonly string[]).indexOf(code);
    return index === -1 ? ORDERED_WORKFLOW_STAGE_CODES.length : index;
  };
  return [...items].sort((a, b) => order(codeOf(a)) - order(codeOf(b)));
}

/**
 * The stages a stage list or filter offers under the running campaign: its
 * country's stages (`campaign.stageCodes`), else -- all campaigns, or a campaign
 * with no country -- every current stage, in journey order. A code this build
 * has no label for is left out. `selected` (a filter already applied) is kept,
 * so switching campaign never hides what is picked.
 */
export function campaignStageCodes(campaign: { stageCodes?: readonly string[] } | null | undefined, selected?: string): string[] {
  const known = (code: string) => !!workflowStageLabelKey(code) && !RETIRED_STAGE_CODES.includes(code);
  const codes = campaign?.stageCodes
    ? sortByWorkflowStageOrder(campaign.stageCodes.filter(known), (code) => code)
    : ORDERED_WORKFLOW_STAGE_CODES.filter(known);
  return selected && !codes.includes(selected) ? sortByWorkflowStageOrder([...codes, selected], (code) => code) : codes;
}
