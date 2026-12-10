// The developer's access control page, wired to the backend documented in
// descon-be's openapi.yaml:
//   GET   /api/v1/admin/access_control
//   POST  /api/v1/admin/staff_tiers
//   PATCH /api/v1/admin/staff_tiers/:code
//   PATCH /api/v1/admin/staff_tiers/:code/default_levels
//   PATCH /api/v1/admin/access_modules/:code
//   PATCH /api/v1/admin/access_control_setting
//
// Every write answers with the whole page's data. Errors use the Team access
// error model (shared/adminTeamAccess). Developer accounts only. Web-only.
import type { AccessLevel, ScopeKind, TeamAccessError } from '../adminTeamAccess/types';

export interface AccessTier {
  code: string;
  /** Localized: the developer's own name for it, else the built-in one. */
  name: string;
  nameEn: string | null;
  nameUr: string | null;
  rank: number;
  scopeKind: ScopeKind;
  active: boolean;
  systemDefined: boolean;
  /** The developer tier: never changed here. */
  locked: boolean;
  /** Active and invited staff on this tier. */
  activeStaffCount: number;
}

export interface AccessModuleSetting {
  code: string;
  name: string;
  position: number;
  allowedLevels: AccessLevel[];
  active: boolean;
  /** Developer tools: stays on, at manage. */
  locked: boolean;
}

export interface AccessRules {
  cascadeRemoval: boolean;
  minActiveSuperUsers: number;
  activeSuperUsers: number;
}

export interface AccessControlSnapshot {
  /** Highest first; switched-off tiers last. */
  tiers: AccessTier[];
  modules: AccessModuleSetting[];
  /** tier code → module code → level; a module missing means no access. */
  defaults: Record<string, Record<string, AccessLevel>>;
  rules: AccessRules;
}

export interface TierInput {
  nameEn?: string | null;
  nameUr?: string | null;
  rank?: number;
  scopeKind?: ScopeKind;
  active?: boolean;
}

export interface NewTierInput extends TierInput {
  code: string;
  nameEn: string;
  rank: number;
}

export type AccessControlError = TeamAccessError;

export interface AdminAccessControlClient {
  getSnapshot(): Promise<AccessControlSnapshot>;
  createTier(input: NewTierInput): Promise<AccessControlSnapshot>;
  updateTier(code: string, input: TierInput): Promise<AccessControlSnapshot>;
  /** A level per module code; null or none leaves the tier with no access there. */
  updateTierDefaults(code: string, levels: Record<string, AccessLevel | null>): Promise<AccessControlSnapshot>;
  updateModule(code: string, input: { allowedLevels?: AccessLevel[]; active?: boolean }): Promise<AccessControlSnapshot>;
  updateRules(input: { cascadeRemoval?: boolean; minActiveSuperUsers?: number }): Promise<AccessControlSnapshot>;
}
