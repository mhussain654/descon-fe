// Candidate authentication contract (MPS-F201, wired to the real MPS-201/
// MPS-206 backend), shared by web and mobile.
//
// The real API (see descon-be openapi.yaml's /api/v1/candidate/auth/otp/*)
// has no separate "resend" endpoint and no server-issued challenge id --
// request and verify both re-key off the CNIC itself, with the OTP challenge
// state tracked entirely server-side. `resendOtp`/`verifyOtp` therefore take
// `cnic`, not an opaque challenge handle. This file defines the *behavioral*
// contract a candidate auth client implements; `candidateAuthClient.ts` is
// the in-memory mock (dev/test only) and `realCandidateAuthClient.ts` is the
// real implementation calling shared/api-client.ts.

/**
 * Stable, non-enumerating failure buckets for the candidate auth flow. UI
 * code localizes copy from `code` alone -- never from a raw server message
 * -- so a real backend's exact wording can never leak an English/Urdu
 * mismatch or (worse) reveal whether a CNIC exists.
 */
export type AuthErrorCode =
  // Client-specific, deliberate exception to the usual "never disclose
  // whether an identifier exists" rule (see AGENTS.md's "Security
  // requirements" section, which documents this exact carve-out): this app
  // is reachable only by the client's own already-registered candidates, not
  // the public, and many are first-time smartphone users who mistype a
  // digit; telling them plainly beats leaving them stuck on a silent retry
  // loop. `OTP_REQUEST_FAILED` still covers every *other* request failure
  // (malformed input past client validation, transient errors) identically.
  | 'CNIC_NOT_FOUND'
  | 'OTP_REQUEST_FAILED'
  | 'OTP_INVALID'
  | 'OTP_EXPIRED'
  | 'OTP_MAX_ATTEMPTS'
  | 'RESEND_COOLDOWN'
  | 'CHALLENGE_NOT_FOUND' // mock-only: verify/resend called for a CNIC that never requested a challenge -- the real backend folds this into OTP_INVALID (see VerifyService's missing_challenge? path), so this code is unreachable through the real client
  | 'RATE_LIMITED' // server-enforced 429 (per-IP or per-CNIC throttle), distinct from the client-computed RESEND_COOLDOWN
  | 'SESSION_EXPIRED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVICE_UNAVAILABLE' // no real backend configured for this build (see candidateAuthClient.ts's production guard)
  | 'UNKNOWN';

/** The OTP is always this many digits. Shared so the "is this code complete?" check (screens, the flow hook) can't drift from what the fields themselves render. */
export const OTP_LENGTH = 6;

export interface AuthError {
  code: AuthErrorCode;
  /** Set for RESEND_COOLDOWN and RATE_LIMITED, so the UI can show an accurate countdown instead of a fixed guess. */
  retryAfterSeconds?: number;
  /**
   * Narrow, deliberate exception to this module's usual "localize from
   * `code` alone, never trust a raw server message" rule (see
   * `AuthErrorCode`'s own doc comment for why that rule exists). Only ever
   * meaningfully set for `CNIC_NOT_FOUND`, whose text needs to name the
   * exact CNIC that was actually submitted -- the backend freezes that
   * value into this message at the moment the candidate record lookup
   * fails, which a frontend-side template interpolating the *live* CNIC
   * input field cannot do (that value keeps changing as the candidate types
   * a correction, so the displayed error would silently relabel itself to
   * whatever is currently typed instead of what was actually looked up).
   * UI code should prefer this when present and fall back to the usual
   * `code`-keyed translation otherwise, mirroring the same
   * `error.message || t(KEYS[code])` pattern already used for payment
   * errors elsewhere in this codebase.
   */
  message?: string;
}

/**
 * Returned after requesting (or resending) an OTP. Every timing value here
 * is server-declared -- the UI counts down from these, it never hardcodes
 * its own expiry/cooldown durations (AGENTS.md: "Do not make frontend
 * timing rules the source of truth").
 */
export interface OtpChallenge {
  expiresInSeconds: number;
  resendAfterSeconds: number;
  /** Masked hint of where the code was sent, e.g. "•••• 4821" -- built from the last four digits the backend returns (never from a full number, which the client never receives). Optional: absent if the backend omits the hint. */
  maskedDestination?: string;
  /** The sender the code arrives from ("DESCON MPS", or the short code for a candidate whose network blocks it), set per candidate on the backend. Optional: absent if the backend omits it. */
  senderName?: string;
}

/**
 * Whether the candidate has accepted the currently-required consent policy
 * version (MPS-204). The backend gates every candidate endpoint except the
 * consent endpoint itself on this, so the UI must check it right after
 * login -- before navigating anywhere else -- rather than discovering it
 * from the first 403 a protected screen happens to hit.
 */
export interface ConsentStatus {
  currentPolicyVersion: string;
  accepted: boolean;
  /** ISO 8601 timestamp, or null when not yet accepted. */
  acceptedAt: string | null;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  candidateId: string;
  candidateName: string;
  preferredLocale: 'en' | 'ur';
  /** ISO 8601 timestamp. */
  expiresAt: string;
  consent: ConsentStatus;
}

/**
 * Centralized, typed candidate authentication interface (AGENTS.md /
 * MPS-F201: "Build against a centralized typed authentication interface").
 * Every method rejects with an `AuthError`, mirroring shared/api-client.ts's
 * `ApiError` pattern.
 */
export interface CandidateAuthClient {
  /** Rejects with `CNIC_NOT_FOUND` for a well-formed CNIC that matches no registered candidate (a deliberate disclosure, see `AuthErrorCode`'s doc comment) -- otherwise always succeeds with a challenge. */
  requestOtp(cnic: string): Promise<OtpChallenge>;
  /** Identical to requestOtp on the real backend -- there is no separate resend endpoint, a repeat request just re-delivers within the same cooldown window. Kept as a distinct method so the UI's intent ("the candidate asked to resend") stays explicit and independently testable. */
  resendOtp(cnic: string): Promise<OtpChallenge>;
  verifyOtp(cnic: string, code: string): Promise<AuthSession>;
  /**
   * Exchanges the session's refresh token for a fresh session (new access
   * token and a rotated refresh token) without a new OTP. Rejects with
   * `SESSION_EXPIRED` only when the server confirms the refresh token is
   * invalid, expired, revoked or its account inactive -- any other failure
   * (offline, network, rate limit) is transient and the caller should keep
   * the current session and retry.
   */
  refreshSession(refreshToken: string): Promise<AuthSession>;
  /**
   * Ends the session on the server when the candidate signs out, so a copied
   * refresh token stops working at once. Best effort: it never rejects, and
   * the app signs out locally either way. Optional so stand-in clients need not
   * implement it.
   */
  endSession?(refreshToken: string): Promise<void>;
}
