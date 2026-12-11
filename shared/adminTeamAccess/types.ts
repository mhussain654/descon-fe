// The Team access page, wired to the backend documented in descon-be's
// openapi.yaml:
//   GET   /api/v1/admin/team_members
//   GET   /api/v1/admin/team_members/:id/access
//   PATCH /api/v1/admin/team_members/:id/access
//
// Each level hands access down to the staff below it: a level per module, and
// the countries or campaigns each person covers. Web-only.

export type AccessLevel = 'none' | 'read' | 'write' | 'delete' | 'manage';
export type ScopeKind = 'all' | 'countries' | 'campaigns';

export interface TeamCountry {
  code: string;
  name: string;
}

export interface TeamCampaign {
  id: string;
  code: string;
  name: string;
}

export interface TeamMember {
  id: string;
  name?: string;
  email: string;
  role: string;
  staffState: string;
  active: boolean;
  scopeKind: ScopeKind;
  countries: TeamCountry[];
  campaigns: TeamCampaign[];
}

export interface TeamModuleAccess {
  code: string;
  name: string;
  allowedLevels: AccessLevel[];
  /** The member's tier default for this module. */
  tierLevel: AccessLevel;
  /** The level they hold: their own where set, else the tier default. */
  level: AccessLevel;
  source: 'tier' | 'personal';
  setBy?: { id: string; role: string; name: string | null };
  setAt?: string;
  /** Whether the viewer may change this module (they manage it). */
  editable: boolean;
}

export interface TeamScopeKind {
  /** The member's own kind; null when they follow their tier's. */
  own: ScopeKind | null;
  tier: ScopeKind;
  /** Developers only. */
  editable: boolean;
}

export interface TeamMemberAccess {
  member: TeamMember;
  /** Whether the viewer may change anything for this member. */
  editable: boolean;
  scopeKind: TeamScopeKind;
  modules: TeamModuleAccess[];
  /** The countries or campaigns the viewer may give this member. */
  countryOptions: TeamCountry[];
  campaignOptions: TeamCampaign[];
}

export interface TeamAccessChange {
  /** A level per module code; null puts the module back to the tier default. */
  levels?: Record<string, AccessLevel | null>;
  /** The full set wanted from the viewer's options. */
  countryCodes?: string[];
  campaignIds?: string[];
  /** Developers only: a kind of scope, or null for the tier's. Leave out to keep it. */
  scopeKind?: ScopeKind | null;
}

export interface TeamMemberListPagination {
  page: number;
  perPage: number;
  totalCount: number;
  totalPages: number;
}

export interface TeamMemberListResult {
  items: TeamMember[];
  pagination: TeamMemberListPagination;
}

export type TeamAccessErrorCode =
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'BAD_REQUEST'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface TeamAccessError {
  code: TeamAccessErrorCode;
  message?: string;
  field?: string;
}

export interface AdminTeamAccessClient {
  listMembers(page: number): Promise<TeamMemberListResult>;
  getAccess(memberId: string): Promise<TeamMemberAccess>;
  updateAccess(memberId: string, change: TeamAccessChange): Promise<TeamMemberAccess>;
}
