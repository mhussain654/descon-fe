// Translation keys for what the Ready for approval tab shows from the server.
// A code this build does not know gets a safe fallback, never a raw code.
import type { TranslationKey } from '../i18n/translations';
import type { ReadyBankDetailStatus } from './types';

const SKIP_REASON_LABEL_KEYS: Record<string, TranslationKey> = {
  bank_details_missing: 'adminDocumentApprovalSkipBankMissing',
  bank_details_rejected: 'adminDocumentApprovalSkipBankRejected',
  expired_pcc: 'adminDocumentApprovalSkipExpiredPcc',
  documents_not_ready: 'adminDocumentApprovalSkipNotReady',
  unexpected_error: 'adminBulkStageReasonUnexpected',
};

export const approvalSkipReasonKey = (reason: string): TranslationKey =>
  SKIP_REASON_LABEL_KEYS[reason] ?? 'adminDocumentApprovalSkipOther';

const SKIP_REASON_SENTENCE_KEYS: Record<string, TranslationKey> = {
  bank_details_missing: 'adminDocumentApprovalSkippedBankMissing',
  bank_details_rejected: 'adminDocumentApprovalSkippedBankRejected',
  expired_pcc: 'adminDocumentApprovalSkippedExpiredPcc',
};

/** The confirm pop-up's line for a skip reason, e.g. "1 will be skipped because their bank details are missing". */
export const approvalSkipSentenceKey = (reason: string): TranslationKey =>
  SKIP_REASON_SENTENCE_KEYS[reason] ?? 'adminDocumentApprovalSkippedOther';

export const READY_BANK_DETAIL_KEYS: Record<ReadyBankDetailStatus, TranslationKey> = {
  submitted: 'candidateDocumentsStatusPendingReview',
  verified: 'verified',
  rejected: 'rejected',
  missing: 'adminDocumentApprovalBankMissing',
};

export const READY_BANK_DETAIL_TONES: Record<ReadyBankDetailStatus, 'info' | 'success' | 'danger' | 'warning'> = {
  submitted: 'info',
  verified: 'success',
  rejected: 'danger',
  missing: 'warning',
};
