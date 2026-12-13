// Real StaffAuthClient implementation (MPS-F204), calling the MPS-202/
// MPS-203/MPS-205 backend documented in descon-be's openapi.yaml:
//   POST   /api/v1/auth/login
//   POST   /api/v1/auth/refresh
//   DELETE /api/v1/auth/logout
//   GET    /api/v1/users/profile
//
// Token storage (OWASP session management; IETF "OAuth 2.0 for
// Browser-Based Apps"): the access token -- the credential that calls
// protected endpoints -- lives in memory only, in this module's closure, and
// is never returned to a caller (not even via StaffSession -- see
// staffTypes.ts). The refresh token never reaches JavaScript at all: the
// backend sets it as an HttpOnly, SameSite=Strict cookie limited to
// /api/v1/auth, so every tab of the browser shares one sign-in and an
// injected script has nothing long-lived to steal. It rotates on every use
// and the backend detects reuse of a stale one.
//
// Tabs share that one cookie, so they must not refresh at the same moment
// (the second would present a token the first just replaced). Refreshes take
// a browser-wide Web Lock; where Web Locks are missing, the backend's short
// grace window answers 409 `refresh_token_superseded` and this client retries
// once with the cookie the browser now holds.
//
// A small localStorage flag says "this browser has a staff sign-in" -- no
// secret, just a hint -- so a tab with no sign-in skips the refresh call on
// load, and every other tab hears (via the `storage` event) the moment one
// tab signs out.
//
// Permissions: `/users/profile` is the authoritative source (UserProfile:
// `{id, email, role, permissions}`) -- login and refresh only issue tokens
// and identify *whose* session it is; every StaffSession is built from a
// dedicated profile fetch immediately after, never derived from `role`
// client-side (AGENTS.md/ticket: "Do not infer permissions from the role").
import type { ApiClient, ApiError } from '../api-client';
import type {
  StaffAuthClient,
  StaffAuthError,
  StaffAuthErrorCode,
  StaffSession,
  StaffSignInCredentials,
} from './staffTypes';

interface SessionPayload {
  access_token: string;
  token_type: string;
  expires_in: number;
  message?: string;
  session: { id: string };
  user: { id: string; email: string; role: string };
}

interface UserProfilePayload {
  id: string;
  name?: string | null;
  email: string;
  photo_url?: string | null;
  role: string;
  permissions: string[];
  document_approval_enabled?: boolean;
}

/** Not a credential: only whether this browser holds a staff sign-in cookie worth trying. */
export const STAFF_SIGNED_IN_FLAG_KEY = 'descon.staffSignedIn';
const REFRESH_LOCK_NAME = 'descon.staffRefresh';
const SUPERSEDED_RETRY_DELAY_MS = 300;
/** The refresh cookie only travels when asked for, including to an API on another origin in development. */
const WITH_COOKIE = { credentials: 'include' as const };

function readSignedInFlag(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(STAFF_SIGNED_IN_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSignedInFlag(signedIn: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (signedIn) localStorage.setItem(STAFF_SIGNED_IN_FLAG_KEY, '1');
    else localStorage.removeItem(STAFF_SIGNED_IN_FLAG_KEY);
  } catch {
    // Best effort: without the flag a new tab just asks the server.
  }
}

/** Runs `task` while no other tab of this browser is refreshing; directly where Web Locks are unavailable. */
async function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? await locks.request(REFRESH_LOCK_NAME, task) : task();
}

function isSuperseded(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as ApiError).serverCode === 'refresh_token_superseded';
}

/** Any role code: a developer may add tiers the build does not know (they read as "Staff"). */
function isStaffRoleCode(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9_]+$/.test(value);
}

/** Runtime-validates the profile response instead of trusting an unchecked cast -- a malformed body must fail safely, never produce a StaffSession with a bogus role or permissions. */
function isValidUserProfile(value: unknown): value is UserProfilePayload {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    (v.name === undefined || typeof v.name === 'string' || v.name === null) &&
    typeof v.email === 'string' &&
    (v.photo_url === undefined || typeof v.photo_url === 'string' || v.photo_url === null) &&
    isStaffRoleCode(v.role) &&
    Array.isArray(v.permissions) &&
    v.permissions.every((permission) => typeof permission === 'string')
  );
}

/** Maps the backend's ErrorItem.code (see openapi.yaml's auth/* examples) to the shared StaffAuthErrorCode taxonomy. */
const SERVER_CODE_TO_AUTH_ERROR: Record<string, StaffAuthErrorCode> = {
  unauthorized: 'INVALID_CREDENTIALS',
  inactive_account: 'INACTIVE_ACCOUNT',
  rate_limited: 'TOO_MANY_ATTEMPTS',
  invalid_refresh_token: 'SESSION_EXPIRED',
  session_revoked: 'SESSION_EXPIRED',
};

function toStaffAuthError(error: unknown): StaffAuthError {
  const apiError = error as ApiError;
  if (!apiError || typeof apiError !== 'object' || !('code' in apiError)) {
    return { code: 'UNKNOWN' };
  }

  // Already a well-formed StaffAuthError (thrown directly by this file, not
  // from a fetch failure) -- shared/api-client.ts's ApiError always carries
  // `status`, so its absence here means this needs no remapping.
  if (!('status' in apiError)) {
    return error as StaffAuthError;
  }

  if (apiError.code === 'OFFLINE') return { code: 'OFFLINE' };
  if (apiError.code === 'NETWORK_ERROR' || apiError.code === 'TIMEOUT') return { code: 'NETWORK_ERROR' };
  if (apiError.code === 'CANCELLED') return { code: 'UNKNOWN' };

  const mapped = apiError.serverCode ? SERVER_CODE_TO_AUTH_ERROR[apiError.serverCode] : undefined;
  if (mapped) return { code: mapped };

  // From here on the reply is an unexpected failure, so carry its status and
  // request id through: staff see them as an error code to send to support.
  const reference = {
    ...(apiError.status ? { httpStatus: apiError.status } : {}),
    ...(apiError.requestId ? { requestId: apiError.requestId } : {}),
  };

  if (SERVICE_UNAVAILABLE_STATUSES.has(apiError.status)) return { code: 'SERVICE_UNAVAILABLE', ...reference };
  if (apiError.code === 'HTTP_5XX') return { code: 'SERVER_ERROR', ...reference };

  // The API always answers a 4xx with its JSON error envelope (so a
  // serverCode). A 4xx without one, or a body that isn't JSON at all, came
  // from something in between -- usually an office firewall or proxy.
  if (apiError.code === 'PARSE_ERROR' || (apiError.code === 'HTTP_4XX' && !apiError.serverCode)) {
    return { code: 'BLOCKED_BY_NETWORK', ...reference };
  }

  // A 403 without a recognized serverCode -- forward-compatible with any
  // future protected endpoint.
  if (apiError.status === 403) return { code: 'FORBIDDEN' };

  return { code: 'UNKNOWN', ...reference };
}

const SERVICE_UNAVAILABLE_STATUSES = new Set([502, 503, 504]);

export interface RealStaffAuthClientOptions {
  apiClient: ApiClient;
}

export function createStaffAuthClient({ apiClient }: RealStaffAuthClientOptions): StaffAuthClient {
  // In-memory only -- see the file-level doc comment on why this never
  // touches storage or leaves this closure.
  let accessToken: string | null = null;

  // Bumped by signIn/signOut so a refresh or sign-in that was already in
  // flight, once it resolves, can tell a newer authoritative action has
  // since superseded it and must not hand back a stale session (AGENTS.md:
  // "Prevent stale requests from changing state after logout, navigation or
  // a newer authentication attempt").
  let epoch = 0;

  /** The authoritative source for role/permissions -- never derived from a token or cached client-side. A 401 here always means "this access token doesn't work", never "wrong password" (that's a login-only concept the generic serverCode map would otherwise misapply). */
  async function fetchProfile(token: string, expiresAt: string): Promise<StaffSession> {
    let data: unknown;
    try {
      data = await apiClient.get('/users/profile', { headers: { Authorization: `Bearer ${token}` } });
    } catch (error) {
      const apiError = error as ApiError;
      if (apiError && typeof apiError === 'object' && apiError.status === 401) {
        throw { code: 'SESSION_EXPIRED' } satisfies StaffAuthError;
      }
      throw toStaffAuthError(error);
    }
    if (!isValidUserProfile(data)) {
      throw { code: 'UNKNOWN' } satisfies StaffAuthError;
    }
    return {
      staffId: data.id,
      name: data.name ?? null,
      email: data.email,
      photoUrl: data.photo_url ?? null,
      role: data.role,
      permissions: data.permissions,
      documentApprovalEnabled: data.document_approval_enabled === true,
      expiresAt,
    };
  }

  // Dedupes concurrent refresh triggers into one request (AGENTS.md/ticket:
  // "concurrent failed API requests should share one refresh operation").
  // Cleared once settled so a later, non-concurrent refresh runs fresh.
  let refreshInFlight: Promise<StaffSession> | null = null;

  function refresh(): Promise<StaffSession> {
    if (refreshInFlight) return refreshInFlight;

    const requestEpoch = epoch;
    refreshInFlight = (async () => {
      let data: SessionPayload | undefined;
      try {
        data = await withRefreshLock(async () => {
          try {
            return await apiClient.post<SessionPayload>('/auth/refresh', undefined, WITH_COOKIE);
          } catch (error) {
            // Another tab replaced the cookie in the same moment: the browser now holds
            // the new one, so one retry succeeds.
            if (!isSuperseded(error)) throw error;
            await new Promise((resolve) => setTimeout(resolve, SUPERSEDED_RETRY_DELAY_MS));
            return apiClient.post<SessionPayload>('/auth/refresh', undefined, WITH_COOKIE);
          }
        });
      } catch (error) {
        const mapped = toStaffAuthError(error);
        // The refresh cookie itself being invalid/expired/revoked is true
        // regardless of who asked (the server has already cleared it), so
        // drop the signed-in flag too. A transient network/offline failure
        // must leave it alone -- the session is still valid, we just
        // couldn't confirm it right now (AGENTS.md/ticket: "A temporary
        // connection failure must not permanently destroy a valid session").
        if (mapped.code === 'SESSION_EXPIRED') {
          accessToken = null;
          writeSignedInFlag(false);
        }
        throw mapped;
      }
      if (!data) throw { code: 'UNKNOWN' } satisfies StaffAuthError;

      if (requestEpoch !== epoch) {
        // A sign-in or sign-out started after this refresh did -- discard
        // this (otherwise valid) result entirely rather than reviving a
        // session a newer, more authoritative action has already ended or
        // replaced. Never hand back a usable session for a superseded
        // request.
        throw { code: 'UNKNOWN' } satisfies StaffAuthError;
      }

      // The browser already holds the rotated cookie; keep the new access
      // token before the slower profile call, so a failure there does not
      // strand this tab without one.
      accessToken = data.access_token;
      writeSignedInFlag(true);

      const expiresAt = new Date(Date.now() + data.expires_in * 1000).toISOString();
      const session = await fetchProfile(data.access_token, expiresAt);

      if (requestEpoch !== epoch) {
        // Superseded while the profile fetch was in flight -- the tokens
        // above are already correctly persisted (or cleared by whatever
        // superseded us), but this call must still not hand back a session
        // to a caller nothing is waiting on anymore.
        throw { code: 'UNKNOWN' } satisfies StaffAuthError;
      }
      return session;
    })();

    return refreshInFlight.finally(() => {
      refreshInFlight = null;
    });
  }

  let signOutInFlight: Promise<void> | null = null;

  async function authenticatedRequest<T>(
    makeRequest: (token: string) => Promise<T | undefined>
  ): Promise<T | undefined> {
    if (!accessToken) {
      try {
        await refresh();
      } catch (error) {
        throw toStaffAuthError(error);
      }
    }

    try {
      return await makeRequest(accessToken as string);
    } catch (error) {
      const apiError = error as ApiError;
      if (apiError && typeof apiError === 'object' && apiError.status === 403) {
        // A refreshed token doesn't fix a permission/inactive-account
        // problem -- surface it immediately, no refresh attempted.
        throw { code: 'FORBIDDEN' } satisfies StaffAuthError;
      }
      if (apiError && typeof apiError === 'object' && apiError.status === 401) {
        try {
          await refresh();
        } catch (refreshError) {
          throw toStaffAuthError(refreshError);
        }
        try {
          return await makeRequest(accessToken as string);
        } catch (retryError) {
          // Exactly one retry -- never triggers another refresh (no
          // refresh loops). A fresh token was just issued by the refresh
          // above and still got 401'd, which functionally means the
          // session doesn't work here regardless of what the endpoint's
          // own error body says -- treat it as SESSION_EXPIRED so the
          // caller gets one clean, actionable signal instead of guessing
          // from an arbitrary response shape.
          const retryApiError = retryError as ApiError;
          if (retryApiError && typeof retryApiError === 'object' && retryApiError.status === 401) {
            throw { code: 'SESSION_EXPIRED' } satisfies StaffAuthError;
          }
          throw toStaffAuthError(retryError);
        }
      }
      throw toStaffAuthError(error);
    }
  }

  async function authenticatedDataRequest<T>(
    makeRequest: (token: string) => Promise<T | undefined>
  ): Promise<T | undefined> {
    if (!accessToken) {
      try {
        await refresh();
      } catch (error) {
        throw toStaffAuthError(error);
      }
    }

    try {
      return await makeRequest(accessToken as string);
    } catch (error) {
      const apiError = error as ApiError;
      if (!(apiError && typeof apiError === 'object' && apiError.status === 401)) {
        // Every non-401 outcome (403/409/422/429/5xx/network/offline) is
        // the caller's to interpret -- rethrown exactly as makeRequest
        // produced it, never remapped.
        throw error;
      }

      try {
        await refresh();
      } catch (refreshError) {
        throw toStaffAuthError(refreshError);
      }
      try {
        return await makeRequest(accessToken as string);
      } catch (retryError) {
        const retryApiError = retryError as ApiError;
        if (retryApiError && typeof retryApiError === 'object' && retryApiError.status === 401) {
          // A fresh token was just issued and still got 401'd -- the
          // session doesn't work here regardless of the endpoint's own
          // error body, so this is the one case still worth collapsing to
          // a single, actionable signal.
          throw { code: 'SESSION_EXPIRED' } satisfies StaffAuthError;
        }
        throw retryError;
      }
    }
  }

  return {
    async signIn({ email, password }: StaffSignInCredentials) {
      epoch += 1; // a fresh sign-in supersedes anything previously in flight
      const requestEpoch = epoch;

      let data: SessionPayload | undefined;
      try {
        data = await apiClient.post<SessionPayload>('/auth/login', { auth: { email, password } }, WITH_COOKIE);
      } catch (error) {
        throw toStaffAuthError(error);
      }
      if (!data) throw { code: 'UNKNOWN' } satisfies StaffAuthError;

      if (requestEpoch !== epoch) {
        // A newer sign-in (or a sign-out) started after this one -- never
        // persist credentials for an attempt nothing is waiting on anymore.
        throw { code: 'UNKNOWN' } satisfies StaffAuthError;
      }

      accessToken = data.access_token;
      writeSignedInFlag(true);

      const expiresAt = new Date(Date.now() + data.expires_in * 1000).toISOString();
      const session = await fetchProfile(data.access_token, expiresAt);

      if (requestEpoch !== epoch) {
        throw { code: 'UNKNOWN' } satisfies StaffAuthError;
      }
      return session;
    },

    async restoreSession() {
      if (!readSignedInFlag()) return null;
      try {
        return await refresh();
      } catch (error) {
        const authError = toStaffAuthError(error);
        if (authError.code === 'SESSION_EXPIRED') return null;
        throw authError; // network/offline/stale -- caller decides, session preserved
      }
    },

    async signOut() {
      if (signOutInFlight) return signOutInFlight;

      epoch += 1; // invalidate any in-flight refresh/sign-in from reviving the session being ended
      const tokenToRevoke = accessToken;
      signOutInFlight = (async () => {
        // Only attempt the network revoke if there's a token to revoke --
        // no point forcing a refresh just to immediately log back out, and
        // an expired/missing token still ends in the same local result.
        if (tokenToRevoke) {
          try {
            await apiClient.del('/auth/logout', { headers: { Authorization: `Bearer ${tokenToRevoke}` }, ...WITH_COOKIE });
          } catch {
            // Best effort -- the goal (ending up signed out locally) is
            // achieved regardless of whether the server round-trip
            // succeeded, same as candidate auth's logout handling.
          }
        }
        accessToken = null;
        // Every other tab hears this through the `storage` event (onSignedOutElsewhere).
        writeSignedInFlag(false);
      })();

      return signOutInFlight.finally(() => {
        signOutInFlight = null;
      });
    },

    onSignedOutElsewhere(listener: () => void) {
      if (typeof window === 'undefined') return () => undefined;
      const onStorage = (event: StorageEvent) => {
        if (event.key !== STAFF_SIGNED_IN_FLAG_KEY || event.newValue === '1') return;
        epoch += 1; // nothing in flight here may revive the session another tab ended
        accessToken = null;
        listener();
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    },

    authenticatedRequest,
    authenticatedDataRequest,
  };
}
