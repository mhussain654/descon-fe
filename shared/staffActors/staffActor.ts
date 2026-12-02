import { STAFF_ROLE_LABEL_KEYS, type StaffRole } from '../auth/staffTypes';
import type { TranslationKey } from '../i18n/translations';

/**
 * A staff member who did something, as every admin API returns it
 * (Users::ActorReference): public id, role code and name. `name` is null for
 * an account nobody has named yet.
 */
export interface StaffActorRef {
  id: string;
  role: string;
  name: string | null;
}

/** The `name` of a raw actor object from the API, or null when it is missing or blank. */
export function staffActorName(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = (raw as { name?: unknown }).name;
  return typeof name === 'string' && name.trim() !== '' ? name.trim() : null;
}

/** A raw actor object from the API as a StaffActorRef, or undefined when there is none (a system action). */
export function toStaffActorRef(raw: unknown): StaffActorRef | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const value = raw as { id?: unknown; role?: unknown };
  if (typeof value.id !== 'string') return undefined;
  return { id: value.id, role: typeof value.role === 'string' ? value.role : '', name: staffActorName(raw) };
}

function isStaffRole(role: string): role is StaffRole {
  return Object.prototype.hasOwnProperty.call(STAFF_ROLE_LABEL_KEYS, role);
}

/** The translated label for a staff role code; a role this build does not know reads "Staff". */
export function staffRoleLabel(role: string, t: (key: TranslationKey) => string): string {
  return isStaffRole(role) ? t(STAFF_ROLE_LABEL_KEYS[role]) : t('adminReviewerRoleUnknown');
}

/** "Adil (Developer)", or just "Developer" for an account with no name yet. */
export function staffActorLabel(actor: { role: string; name?: string | null }, t: (key: TranslationKey) => string): string {
  const role = staffRoleLabel(actor.role, t);
  return actor.name ? `${actor.name} (${role})` : role;
}
