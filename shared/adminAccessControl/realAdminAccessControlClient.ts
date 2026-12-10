// Real AdminAccessControlClient (see ./types.ts for the endpoints). Same shape
// as realAdminTeamAccessClient.ts, whose error mapping it shares.
import type { ApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { toTeamAccessError } from '../adminTeamAccess/realAdminTeamAccessClient';
import type { AccessLevel, ScopeKind, TeamAccessError } from '../adminTeamAccess/types';
import type {
  AccessControlSnapshot,
  AccessModuleSetting,
  AccessTier,
  AdminAccessControlClient,
  NewTierInput,
  TierInput,
} from './types';

const LEVELS: AccessLevel[] = ['none', 'read', 'write', 'delete', 'manage'];
const SCOPE_KINDS: ScopeKind[] = ['all', 'countries', 'campaigns'];

interface TierResponse {
  code: string;
  name: string;
  name_en: string | null;
  name_ur: string | null;
  rank: number;
  scope_kind: string;
  active: boolean;
  system_defined: boolean;
  locked: boolean;
  active_staff_count: number;
}

interface ModuleResponse {
  code: string;
  name: string;
  position: number;
  allowed_levels: string[];
  active: boolean;
  locked: boolean;
}

interface SnapshotResponse {
  tiers: TierResponse[];
  modules: ModuleResponse[];
  defaults: Record<string, Record<string, string>>;
  rules: { cascade_removal: boolean; min_active_super_users: number; active_super_users: number };
}

export interface RealAdminAccessControlClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  /** Read fresh on every call so a language switch is reflected immediately. */
  getLocale: () => 'en' | 'ur';
}

function isLevel(value: unknown): value is AccessLevel {
  return typeof value === 'string' && (LEVELS as string[]).includes(value);
}

function toTier(data: TierResponse): AccessTier {
  return {
    code: data.code,
    name: data.name,
    nameEn: data.name_en ?? null,
    nameUr: data.name_ur ?? null,
    rank: typeof data.rank === 'number' ? data.rank : 0,
    scopeKind: (SCOPE_KINDS as string[]).includes(data.scope_kind) ? (data.scope_kind as ScopeKind) : 'all',
    active: data.active === true,
    systemDefined: data.system_defined === true,
    locked: data.locked === true,
    activeStaffCount: typeof data.active_staff_count === 'number' ? data.active_staff_count : 0,
  };
}

function toModule(data: ModuleResponse): AccessModuleSetting {
  return {
    code: data.code,
    name: data.name,
    position: data.position,
    allowedLevels: (data.allowed_levels ?? []).filter(isLevel),
    active: data.active === true,
    locked: data.locked === true,
  };
}

function toDefaults(raw: SnapshotResponse['defaults']): AccessControlSnapshot['defaults'] {
  return Object.fromEntries(
    Object.entries(raw ?? {}).map(([tier, levels]) => [
      tier,
      Object.fromEntries(Object.entries(levels ?? {}).filter((entry): entry is [string, AccessLevel] => isLevel(entry[1]))),
    ])
  );
}

export function toSnapshot(data: SnapshotResponse): AccessControlSnapshot {
  return {
    tiers: Array.isArray(data.tiers) ? data.tiers.map(toTier) : [],
    modules: Array.isArray(data.modules) ? data.modules.map(toModule) : [],
    defaults: toDefaults(data.defaults),
    rules: {
      cascadeRemoval: data.rules?.cascade_removal === true,
      minActiveSuperUsers: data.rules?.min_active_super_users ?? 1,
      activeSuperUsers: data.rules?.active_super_users ?? 0,
    },
  };
}

/** The tier body in backend field names, only the keys given. */
export function toTierBody(input: TierInput & { code?: string }): { tier: Record<string, unknown> } {
  const tier: Record<string, unknown> = {};
  if (input.code !== undefined) tier.code = input.code;
  if (input.nameEn !== undefined) tier.name_en = input.nameEn;
  if (input.nameUr !== undefined) tier.name_ur = input.nameUr;
  if (input.rank !== undefined) tier.rank = input.rank;
  if (input.scopeKind !== undefined) tier.scope_kind = input.scopeKind;
  if (input.active !== undefined) tier.active = input.active;
  return { tier };
}

export function createAdminAccessControlClient(options: RealAdminAccessControlClientOptions): AdminAccessControlClient {
  const { apiClient, staffAuthClient, getLocale } = options;
  const headers = (token: string) => ({ Authorization: `Bearer ${token}`, 'X-Locale': getLocale() });

  async function send(request: (token: string) => Promise<SnapshotResponse | undefined>): Promise<AccessControlSnapshot> {
    try {
      const data = await staffAuthClient.authenticatedDataRequest(request);
      if (!data) throw { code: 'UNKNOWN' } satisfies TeamAccessError;
      return toSnapshot(data);
    } catch (error) {
      throw toTeamAccessError(error);
    }
  }

  const patch = (path: string, body: unknown) =>
    send((token) => apiClient.patch<SnapshotResponse>(path, body, { headers: headers(token) }));

  return {
    getSnapshot: () => send((token) => apiClient.get<SnapshotResponse>('/admin/access_control', { headers: headers(token) })),

    createTier: (input: NewTierInput) =>
      send((token) => apiClient.post<SnapshotResponse>('/admin/staff_tiers', toTierBody(input), { headers: headers(token) })),

    updateTier: (code: string, input: TierInput) => patch(`/admin/staff_tiers/${encodeURIComponent(code)}`, toTierBody(input)),

    updateTierDefaults: (code: string, levels: Record<string, AccessLevel | null>) =>
      patch(`/admin/staff_tiers/${encodeURIComponent(code)}/default_levels`, { default_levels: { levels } }),

    updateModule: (code: string, input: { allowedLevels?: AccessLevel[]; active?: boolean }) => {
      const body: Record<string, unknown> = {};
      if (input.allowedLevels !== undefined) body.allowed_levels = input.allowedLevels;
      if (input.active !== undefined) body.active = input.active;
      return patch(`/admin/access_modules/${encodeURIComponent(code)}`, { access_module: body });
    },

    updateRules: (input: { cascadeRemoval?: boolean; minActiveSuperUsers?: number }) => {
      const body: Record<string, unknown> = {};
      if (input.cascadeRemoval !== undefined) body.cascade_removal = input.cascadeRemoval;
      if (input.minActiveSuperUsers !== undefined) body.min_active_super_users = input.minActiveSuperUsers;
      return patch('/admin/access_control_setting', { access_control_setting: body });
    },
  };
}
