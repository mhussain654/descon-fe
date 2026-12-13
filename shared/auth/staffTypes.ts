// Staff authentication types (MPS-F202, wired to the real MPS-202 backend).
// Mirrors shared/auth/types.ts's candidate-auth shape: a typed client
// interface any implementation (mock for tests, `realStaffAuthClient.ts` for
// the app) must satisfy, so screens are written once against the interface.
//
// Role values and the `StaffSession`/error shapes below come directly from
// descon-be's openapi.yaml (`UserProfile`, `SessionPayload`) and
// `app/models/role.rb`'s `SYSTEM_ROLES` -- not invented here.

import type { TranslationKey } from '../i18n/translations';

/**
 * The system staff tiers (descon-be `Role::SYSTEM_ROLES`), highest first. A
 * developer may add tiers in the backend, so a session or staff row can carry
 * a role code this build does not know: it is shown as "Staff" (see
 * staffRoleLabel) and never makes a response invalid. `developer` is set only
 * from the Rails console -- never offered when inviting or changing a role.
 */
export type StaffRole = 'developer' | 'super_user' | 'business_unit_admin' | 'executive';

/** The tiers that may be given from the Users page, highest first. */
export const ASSIGNABLE_STAFF_ROLES: readonly StaffRole[] = ['super_user', 'business_unit_admin', 'executive'];

export type StaffStatus = 'active' | 'invited' | 'suspended';

/** The one place every screen showing a role's display name gets its label key from. */
export const STAFF_ROLE_LABEL_KEYS: Record<StaffRole, TranslationKey> = {
  developer: 'staffAdminRoleDeveloper',
  super_user: 'staffAdminRoleSuperUser',
  business_unit_admin: 'staffAdminRoleBusinessUnitAdmin',
  executive: 'staffAdminRoleExecutive',
};

/**
 * The backend's role ranks (`roles.rank`), used only to decide whether a role
 * *change* counts as a downgrade (requires confirmation -- MPS-F203). A role
 * this build does not know ranks 0.
 */
export const STAFF_ROLE_RANK: Record<StaffRole, number> = {
  developer: 100,
  super_user: 80,
  business_unit_admin: 60,
  executive: 40,
};

export function isKnownStaffRole(role: string): role is StaffRole {
  return Object.prototype.hasOwnProperty.call(STAFF_ROLE_LABEL_KEYS, role);
}

export function staffRoleRank(role: string): number {
  return isKnownStaffRole(role) ? STAFF_ROLE_RANK[role] : 0;
}

/**
 * Safe identity/session information for UI consumption. Deliberately
 * contains no tokens -- the access and refresh tokens stay private inside
 * the auth client's closure (see realStaffAuthClient.ts) and are never
 * returned to callers, so they can't end up in React state, DevTools,
 * error-reporting breadcrumbs or anywhere else outside the client itself.
 * Anything that needs to make an authenticated request goes through the
 * client's `authenticatedRequest`, not a token pulled out of this object.
 */
export interface StaffSession {
  staffId: string;
  name?: string | null;
  email: string;
  photoUrl?: string | null;
  /** A role code: one of StaffRole, or a tier a developer added. */
  role: string;
  /** Effective permission codes for this session (see staffPermissions.ts for how these are currently derived, pending real backend support). */
  permissions: string[];
  /** Documents need an approver's final decision (the App Settings switch). Absent reads as off. */
  documentApprovalEnabled?: boolean;
  /** ISO 8601 timestamp. */
  expiresAt: string;
}

export interface StaffSignInCredentials {
  email: string;
  password: string;
}

export type StaffAuthErrorCode =
  /** Unknown email or wrong password -- unified into one code so the UI can never reveal which. */
  | 'INVALID_CREDENTIALS'
  /** 403 `inactive_account` -- a real, disclosable reason (distinct from INVALID_CREDENTIALS, which never reveals why). */
  | 'INACTIVE_ACCOUNT'
  /** Safe to disclose: describes an attempt-rate pattern, not anything about a specific account. */
  | 'TOO_MANY_ATTEMPTS'
  | 'SESSION_EXPIRED'
  /** A protected resource returned 403 for a reason other than an inactive account (forward-compatible; nothing in the app triggers this today). */
  | 'FORBIDDEN'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  /** 502/503/504 -- the API is down or restarting (deploy, maintenance), not a bug in the request. */
  | 'SERVICE_UNAVAILABLE'
  /** Any other 5xx -- the server failed while handling the request. */
  | 'SERVER_ERROR'
  /** A reply that isn't the API's own (a 4xx with no API error envelope, or a non-JSON body) -- typically an office firewall/proxy block page sitting between the browser and the API. */
  | 'BLOCKED_BY_NETWORK'
  | 'UNKNOWN';

export interface StaffAuthError {
  code: StaffAuthErrorCode;
  /** HTTP status of the failed reply, when there was one -- shown to staff as an error code they can pass to support. Named `httpStatus`, not `status`, because realStaffAuthClient tells an already-mapped StaffAuthError apart from a raw ApiError by `status`. */
  httpStatus?: number;
  /** The API's request id, when the reply carried one -- lets support find the exact request in the server logs. */
  requestId?: string;
}

export interface StaffAuthClient {
  signIn(credentials: StaffSignInCredentials): Promise<StaffSession>;
  /**
   * Recovers the current session on app load, and doubles as the
   * proactive pre-expiry refresh (StaffAuthContext calls this again before
   * the access token expires). Resolves `null` only for a *confirmed*
   * absence of a valid session -- no refresh token, or one the server
   * reports as invalid/expired/revoked. Rejects for anything that couldn't
   * confirm either way (network/offline/service failure) so a caller can
   * tell "definitely logged out" apart from "couldn't check right now" and
   * preserve an existing session across a transient failure instead of
   * discarding it.
   */
  restoreSession(): Promise<StaffSession | null>;
  signOut(): Promise<void>;
  /**
   * Calls `listener` when another tab of this browser signs out, after
   * forgetting this tab's own access token; returns the unsubscribe. Clients
   * with no shared browser sign-in (the mock) leave it out.
   */
  onSignedOutElsewhere?(listener: () => void): () => void;
  /**
   * Runs a bearer-authenticated call through this client's managed session:
   * attaches the current access token, and on a 401 performs one shared
   * (deduped) refresh and retries the request exactly once -- never more,
   * so a persistently-401ing endpoint can't loop. A 403 is surfaced
   * immediately as FORBIDDEN without attempting a refresh (a refreshed
   * token doesn't fix a permission/account problem). If the refresh itself
   * fails, the thrown StaffAuthError distinguishes SESSION_EXPIRED (the
   * refresh token really is invalid/expired/revoked -- the caller should
   * treat this as a forced logout) from NETWORK_ERROR/OFFLINE (session
   * preserved; the caller can retry later). Every other feature's
   * staff-authenticated calls should go through this rather than reading a
   * token directly -- there isn't one to read.
   */
  authenticatedRequest<T>(makeRequest: (accessToken: string) => Promise<T | undefined>): Promise<T | undefined>;
  /**
   * Like `authenticatedRequest`, but for a call whose own success/error
   * shape the caller must inspect directly -- a mutation returning
   * row-level results, or a domain-specific 400/409/422/429 body.
   * `authenticatedRequest` maps every non-401/403 failure into the generic
   * `StaffAuthError` taxonomy, discarding the response entirely (right for
   * an auth-shaped call like sign-in/profile, wrong here). This still
   * attaches the current access token and performs the same 401
   * refresh-and-retry-once semantics -- a still-401 result throws
   * `SESSION_EXPIRED` (forced logout) -- but every other failure
   * (400/403/409/422/429/5xx/network/offline) rethrows the original error
   * from `makeRequest` unchanged.
   */
  authenticatedDataRequest<T>(makeRequest: (accessToken: string) => Promise<T | undefined>): Promise<T | undefined>;
}
