// Framework-agnostic: runs under both web's Vitest and mobile's Jest.
import type { ApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { createAdminContactSmsClient } from './realAdminContactSmsClient';

const RAW = {
  id: 'c-1',
  mobile_number: '+923001234567',
  full_name: 'Ali Khan',
  cnic: '35202-1234567-1',
  passport_number: null,
  campaign_name: null,
  groups: [{ id: 'g-1', name: 'Welders' }],
  sms_state: null,
};

const INPUT = { mobileNumber: '0300 1234567', fullName: 'Ali Khan', cnic: '', passportNumber: '', campaignName: '', groupIds: ['g-1'] };

function setup() {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const record = (method: string) => async (path: string, ...rest: unknown[]) => {
    calls.push({ method, path, body: method === 'del' ? undefined : rest[0] });
    return method === 'del' ? null : RAW;
  };
  const apiClient = { post: record('post'), patch: record('patch'), del: record('del') } as unknown as ApiClient;
  const staffAuthClient = {
    authenticatedDataRequest: (request: (token: string) => Promise<unknown>) => request('token'),
  } as unknown as StaffAuthClient;
  return { client: createAdminContactSmsClient({ apiClient, staffAuthClient, getLocale: () => 'en' }), calls };
}

describe('admin contact SMS client: one contact', () => {
  it('adds, changes and deletes, sending every value so an emptied one is cleared', async () => {
    const { client, calls } = setup();
    const body = {
      sms_contact: { mobile_number: '0300 1234567', full_name: 'Ali Khan', cnic: '', passport_number: '', campaign_name: '', group_ids: ['g-1'] },
    };

    const added = await client.createContact(INPUT);
    await client.updateContact('c/1', INPUT);
    await client.deleteContact('c/1');

    expect(calls).toEqual([
      { method: 'post', path: '/admin/sms_contacts', body },
      { method: 'patch', path: '/admin/sms_contacts/c%2F1', body },
      { method: 'del', path: '/admin/sms_contacts/c%2F1', body: undefined },
    ]);
    expect([added.mobileNumber, added.cnic, added.passportNumber]).toEqual(['+923001234567', '35202-1234567-1', undefined]);
  });
});
