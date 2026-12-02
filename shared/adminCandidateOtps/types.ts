// Contract for the developer-only OTP tab on the admin candidate page,
// mirroring descon-be's openapi.yaml:
//   GET  /api/v1/admin/candidates/{candidate_id}/otps
//   POST /api/v1/admin/candidates/{candidate_id}/otps
import type { Language } from '../i18n/translations';
import type { StaffActorRef } from '../staffActors/staffActor';

export type CandidateOtpStatus = 'pending' | 'used' | 'expired' | 'locked';

/** One sign-in code sent to the candidate. Never carries the code itself. */
export interface CandidateOtp {
  sentAt: string;
  expiresAt: string;
  status: CandidateOtpStatus;
  usedAt?: string;
  wrongAttempts: number;
  /** The developer who sent it; undefined when the candidate asked in the app. */
  sentBy?: StaffActorRef;
}

export interface CandidateOtpOverview {
  /** The candidate's own language, preselected for a new code. */
  defaultLocale: Language;
  /** The sender a new code goes out from, e.g. "DESCON MPS". */
  senderName?: string;
  otps: CandidateOtp[];
}

/** A newly sent code: returned once, to read out to the candidate. */
export interface SentCandidateOtp extends CandidateOtp {
  code: string;
  /** Whether send.pk accepted the SMS; the code is returned either way. */
  smsSent: boolean;
  smsErrorCode?: string;
}

export type AdminCandidateOtpErrorCode =
  | 'VALIDATION_FAILED'
  | 'FORBIDDEN'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AdminCandidateOtpError {
  code: AdminCandidateOtpErrorCode;
  /** The server's localized message, when it sent one. */
  message?: string;
}

export interface AdminCandidateOtpsClient {
  getOverview(candidateId: string): Promise<CandidateOtpOverview>;
  /** Not retried: each call creates a new code. */
  send(candidateId: string, locale: Language): Promise<SentCandidateOtp>;
}
