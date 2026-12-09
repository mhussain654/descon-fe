import { staffActorLabel, staffActorName, staffRoleLabel, toStaffActorRef } from './staffActor';
import type { TranslationKey } from '../i18n/translations';

const labels: Partial<Record<TranslationKey, string>> = {
  staffAdminRoleSuperUser: 'Admin',
  staffAdminRoleDeveloper: 'Developer',
  adminReviewerRoleUnknown: 'Staff reviewer',
};
const t = (key: TranslationKey) => labels[key] ?? key;

describe('staffActor', () => {
  it('labels an actor "Name (Role)", or just the role when there is no name yet', () => {
    expect(staffActorLabel({ role: 'developer', name: 'Adil' }, t)).toBe('Adil (Developer)');
    expect(staffActorLabel({ role: 'super_user', name: null }, t)).toBe('Admin');
    expect(staffActorLabel({ role: 'super_user' }, t)).toBe('Admin');
  });

  it('never shows a raw role code it does not know', () => {
    expect(staffRoleLabel('mystery_role', t)).toBe('Staff reviewer');
  });

  it('reads the name from an API actor, treating blank or missing as none', () => {
    expect(staffActorName({ name: ' Asad ' })).toBe('Asad');
    expect(staffActorName({ name: '  ' })).toBeNull();
    expect(staffActorName({})).toBeNull();
    expect(staffActorName(null)).toBeNull();
  });

  it('maps an API actor, and nothing for a system action', () => {
    expect(toStaffActorRef({ id: 's-1', role: 'executive', name: 'Sana', email: 'never@example.test' })).toEqual({
      id: 's-1',
      role: 'executive',
      name: 'Sana',
    });
    expect(toStaffActorRef(null)).toBeUndefined();
    expect(toStaffActorRef({ role: 'executive' })).toBeUndefined();
  });
});
