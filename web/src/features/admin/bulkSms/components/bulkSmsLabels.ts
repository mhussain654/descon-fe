import type { SmsDeliveryStatus } from '../../../../../../shared/adminCandidateSms/types';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import type { BulkSmsBatch } from '../../../../lib/admin-bulk-sms-client';
import { smsMessageLabel } from '../../../../../../shared/adminCandidateSms/messageLabels';
import { workflowStageLabelKey } from '../../../../../../shared/adminCandidates/workflowStageLabels';

export const SMS_STATUS: Record<SmsDeliveryStatus, { key: TranslationKey; tone: 'info' | 'success' | 'danger' | 'warning' }> = {
  pending: { key: 'adminCandidateSmsStatusPending', tone: 'info' },
  sent: { key: 'adminCandidateSmsStatusSent', tone: 'success' },
  failed: { key: 'adminCandidateSmsStatusFailed', tone: 'danger' },
  skipped: { key: 'adminCandidateSmsStatusSkipped', tone: 'warning' },
};

const ERROR_KEYS: Partial<Record<string, TranslationKey>> = {
  candidate_inactive: 'adminBulkCallSkipCandidateInactive',
  not_configured: 'adminBulkSmsErrorNotConfigured',
  insufficient_credit: 'adminBulkSmsErrorNoCredit',
  invalid_recipient: 'adminBulkSmsErrorInvalidNumber',
};

/** Why an SMS did not go out, in words when it is a known reason, otherwise send.pk's own code. */
export function bulkSmsErrorText(code: string, t: (key: TranslationKey) => string): string {
  const key = ERROR_KEYS[code];
  return key ? t(key) : interpolateCode(t('adminBulkSmsErrorOther'), code);
}

function interpolateCode(template: string, code: string): string {
  return template.replace('%{code}', code);
}

export function bulkSmsStageName(batch: BulkSmsBatch, t: (key: TranslationKey) => string): string {
  if (!batch.workflowStageCode) return t('adminBulkCallStagePlaceholder');
  const key = workflowStageLabelKey(batch.workflowStageCode);
  return key ? t(key) : batch.workflowStageCode;
}

export function bulkSmsMessageName(batch: BulkSmsBatch, t: (key: TranslationKey) => string, language: string): string {
  return smsMessageLabel({ messageCode: batch.messageCode, name: batch.messageName }, t, language);
}
