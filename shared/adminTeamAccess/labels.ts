// Translation keys for access levels and scope kinds, shared by the Team
// access and access control pages.
import type { TranslationKey } from '../i18n/translations';
import type { AccessLevel, ScopeKind } from './types';

export const ACCESS_LEVEL_LABEL_KEYS: Record<AccessLevel, TranslationKey> = {
  none: 'adminTeamAccessLevelNone',
  read: 'adminTeamAccessLevelRead',
  write: 'adminTeamAccessLevelWrite',
  delete: 'adminTeamAccessLevelDelete',
  manage: 'adminTeamAccessLevelManage',
};

export const SCOPE_KIND_LABEL_KEYS: Record<ScopeKind, TranslationKey> = {
  all: 'adminAccessScopeKindAll',
  countries: 'adminAccessScopeKindCountries',
  campaigns: 'adminAccessScopeKindCampaigns',
};

/** Every grantable level, lowest first. */
export const GRANTABLE_LEVELS: Exclude<AccessLevel, 'none'>[] = ['read', 'write', 'delete', 'manage'];

export const SCOPE_KINDS: ScopeKind[] = ['all', 'countries', 'campaigns'];
