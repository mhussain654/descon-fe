// Real AdminTeamAccessClient (see ./types.ts for the endpoints). Same shape as
// realAdminJobLogsClient.ts: authenticatedDataRequest so a 403/422 reaches the
// caller with the server's message.
import type { ApiClient, ApiError } from '../api-client';
import type { StaffAuthClient, StaffAuthError } from '../auth/staffTypes';
import type {
  AccessLevel,
  AdminTeamAccessClient,
  ScopeKind,
  TeamAccessChange,
  TeamAccessError,
  TeamCampaign,
  TeamCountry,
  TeamMember,
  TeamMemberAccess,
  TeamMemberListResult,
  TeamModuleAccess,
} from './types';

const LEVELS: AccessLevel[] = ['none', 'read', 'write', 'delete', 'manage'];
const SCOPE_KINDS: ScopeKind[] = ['all', 'countries', 'campaigns'];

interface MemberResponse {
  id: string;
  name: string | null;
  email: string;
  role: string;
  staff_state: string;
  active: boolean;
  scope_kind: string;
  countries: TeamCountry[];
  campaigns: TeamCampaign[];
}

interface ModuleResponse {
  code: string;
  name: string;
  allowed_levels: string[];
  tier_level: string;
  level: string;
  source: string;
  set_by: { id: string; role: string; name: string | null } | null;
  set_at: string | null;
  editable: boolean;
}

interface AccessResponse {
  user: MemberResponse;
  editable: boolean;
  scope_kind?: { own: string | null; tier: string; editable: boolean };
  modules: ModuleResponse[];
  options: { countries: TeamCountry[]; campaigns: TeamCampaign[] };
}

export interface RealAdminTeamAccessClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  /** Read fresh on every call so a language switch is reflected immediately. */
  getLocale: () => 'en' | 'ur';
}

function toLevel(value: string): AccessLevel {
  return (LEVELS as string[]).includes(value) ? (value as AccessLevel) : 'none';
}

function toScopeKind(value: unknown): ScopeKind | null {
  return typeof value === 'string' && (SCOPE_KINDS as string[]).includes(value) ? (value as ScopeKind) : null;
}

function toMember(data: MemberResponse): TeamMember {
  return {
    id: data.id,
    name: data.name ?? undefined,
    email: data.email,
    role: data.role,
    staffState: data.staff_state,
    active: data.active,
    scopeKind: toScopeKind(data.scope_kind) ?? 'all',
    countries: Array.isArray(data.countries) ? data.countries : [],
    campaigns: Array.isArray(data.campaigns) ? data.campaigns : [],
  };
}

function toModule(data: ModuleResponse): TeamModuleAccess {
  return {
    code: data.code,
    name: data.name,
    allowedLevels: (data.allowed_levels ?? []).map(toLevel),
    tierLevel: toLevel(data.tier_level),
    level: toLevel(data.level),
    source: data.source === 'personal' ? 'personal' : 'tier',
    setBy: data.set_by ?? undefined,
    setAt: data.set_at ?? undefined,
    editable: data.editable === true,
  };
}

function toAccess(data: AccessResponse): TeamMemberAccess {
  return {
    member: toMember(data.user),
    editable: data.editable === true,
    scopeKind: {
      own: toScopeKind(data.scope_kind?.own),
      tier: toScopeKind(data.scope_kind?.tier) ?? 'all',
      editable: data.scope_kind?.editable === true,
    },
    modules: Array.isArray(data.modules) ? data.modules.map(toModule) : [],
    countryOptions: data.options?.countries ?? [],
    campaignOptions: data.options?.campaigns ?? [],
  };
}

function toPagination(raw: unknown): TeamMemberListResult['pagination'] {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const number = (key: string, fallback: number) => (typeof value[key] === 'number' ? (value[key] as number) : fallback);
  return { page: number('page', 1), perPage: number('per_page', 0), totalCount: number('total_count', 0), totalPages: number('total_pages', 0) };
}

/** A StaffAuthError (from authenticatedDataRequest's own refresh path) has no `status`. */
function isStaffAuthError(error: unknown): error is StaffAuthError {
  return !!error && typeof error === 'object' && 'code' in error && !('status' in error);
}

export function toTeamAccessError(error: unknown): TeamAccessError {
  if (isStaffAuthError(error)) {
    if (error.code === 'SESSION_EXPIRED') return { code: 'SESSION_EXPIRED' };
    if (error.code === 'NETWORK_ERROR') return { code: 'NETWORK_ERROR' };
    if (error.code === 'OFFLINE') return { code: 'OFFLINE' };
    return { code: 'UNKNOWN' };
  }

  const apiError = error as ApiError;
  if (!apiError || typeof apiError !== 'object' || !('code' in apiError)) return { code: 'UNKNOWN' };
  if (apiError.code === 'OFFLINE') return { code: 'OFFLINE' };
  if (apiError.code === 'NETWORK_ERROR' || apiError.code === 'TIMEOUT') return { code: 'NETWORK_ERROR' };
  if (apiError.status === 403) {
    return { code: apiError.serverCode === 'inactive_account' ? 'INACTIVE_ACCOUNT' : 'FORBIDDEN', message: apiError.message };
  }
  if (apiError.status === 404) return { code: 'NOT_FOUND' };
  if (apiError.status === 422) return { code: 'VALIDATION', message: apiError.message, field: apiError.field };
  if (apiError.status === 400) return { code: 'BAD_REQUEST', message: apiError.message, field: apiError.field };
  if (apiError.status >= 500) return { code: 'SERVER_ERROR' };
  return { code: 'UNKNOWN', message: apiError.message };
}

/** The PATCH body: only the keys the change names. */
export function toChangeBody(change: TeamAccessChange): { access: Record<string, unknown> } {
  const access: Record<string, unknown> = {};
  if (change.levels) access.levels = change.levels;
  if (change.countryCodes) access.country_codes = change.countryCodes;
  if (change.campaignIds) access.campaign_ids = change.campaignIds;
  if (change.scopeKind !== undefined) access.scope_kind = change.scopeKind;
  return { access };
}

export function createAdminTeamAccessClient(options: RealAdminTeamAccessClientOptions): AdminTeamAccessClient {
  const { apiClient, staffAuthClient, getLocale } = options;
  const headers = (token: string) => ({ Authorization: `Bearer ${token}`, 'X-Locale': getLocale() });
  const accessPath = (memberId: string) => `/admin/team_members/${encodeURIComponent(memberId)}/access`;

  return {
    async listMembers(page: number): Promise<TeamMemberListResult> {
      try {
        const result = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.getWithMeta<MemberResponse[]>(`/admin/team_members?page[number]=${page}&sort=name`, { headers: headers(token) })
        );
        if (!result) throw { code: 'UNKNOWN' } satisfies TeamAccessError;

        const meta = result.meta as { pagination?: unknown } | undefined;
        return {
          items: Array.isArray(result.data) ? result.data.map(toMember) : [],
          pagination: toPagination(meta?.pagination),
        };
      } catch (error) {
        throw toTeamAccessError(error);
      }
    },

    async getAccess(memberId: string): Promise<TeamMemberAccess> {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.get<AccessResponse>(accessPath(memberId), { headers: headers(token) })
        );
        if (!data) throw { code: 'UNKNOWN' } satisfies TeamAccessError;
        return toAccess(data);
      } catch (error) {
        throw toTeamAccessError(error);
      }
    },

    async updateAccess(memberId: string, change: TeamAccessChange): Promise<TeamMemberAccess> {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.patch<AccessResponse>(accessPath(memberId), toChangeBody(change), { headers: headers(token) })
        );
        if (!data) throw { code: 'UNKNOWN' } satisfies TeamAccessError;
        return toAccess(data);
      } catch (error) {
        throw toTeamAccessError(error);
      }
    },
  };
}
