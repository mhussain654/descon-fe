// Framework-agnostic: runs under both web's Vitest and mobile's Jest.
import type { ApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { createAdminAppNotificationsClient, toAppNotificationsError } from './realAdminAppNotificationsClient';

const RAW = {
  id: 'a-1',
  title_en: 'Office closed',
  title_ur: null,
  body_en: 'Closed on Friday.',
  body_ur: null,
  audience: { country_code: 'qatar', workflow_stage_code: null, candidate: null },
  recipient_count: 4,
  created_by: { id: 'u-1', role: 'developer', name: 'Adil' },
  created_at: '2026-12-03T09:00:00Z',
};

function setup(answer: unknown, meta?: Record<string, unknown>) {
  const calls: { method: string; path: string; body?: unknown; headers?: Record<string, string> }[] = [];
  const record = (method: string) => async (path: string, ...rest: unknown[]) => {
    const withBody = method === 'post' || method === 'patch';
    const options = (withBody ? rest[1] : rest[0]) as { headers: Record<string, string> };
    calls.push({ method, path, body: withBody ? rest[0] : undefined, headers: options.headers });
    return method === 'getWithMeta' ? { data: answer, meta } : answer;
  };
  const apiClient = {
    get: record('get'),
    post: record('post'),
    patch: record('patch'),
    getWithMeta: record('getWithMeta'),
  } as unknown as ApiClient;
  const staffAuthClient = {
    authenticatedDataRequest: (request: (token: string) => Promise<unknown>) => request('token'),
  } as unknown as StaffAuthClient;
  return { client: createAdminAppNotificationsClient({ apiClient, staffAuthClient, getLocale: () => 'ur' }), calls };
}

describe('admin app notifications client', () => {
  it('reads and saves the switches', async () => {
    const { client, calls } = setup({ in_app_enabled: true, bell_enabled: false, tab_enabled: true });
    const setting = { inAppEnabled: true, bellEnabled: false, tabEnabled: true };

    expect(await client.getSetting()).toEqual(setting);
    expect(await client.updateSetting({ inAppEnabled: true })).toEqual(setting);
    expect(calls[1]).toEqual({
      method: 'patch',
      path: '/admin/app_notification_setting',
      body: { app_notification_setting: { in_app_enabled: true } },
      headers: { Authorization: 'Bearer token', 'X-Locale': 'ur' },
    });
  });

  it('sends only the switches given', async () => {
    const { client, calls } = setup({ in_app_enabled: true });

    // A server without the two places keeps showing the bell and no tab.
    expect(await client.updateSetting({ tabEnabled: false })).toEqual({ inAppEnabled: true, bellEnabled: true, tabEnabled: false });
    await client.updateSetting({ bellEnabled: false });

    expect(calls.map((call) => call.body)).toEqual([
      { app_notification_setting: { tab_enabled: false } },
      { app_notification_setting: { bell_enabled: false } },
    ]);
  });

  it('counts an audience, chosen candidates overriding country and stage', async () => {
    const { client, calls } = setup({ recipient_count: 7 });

    expect(await client.countRecipients({ countryCode: 'qatar', stageCode: 'verified' })).toBe(7);
    await client.countRecipients({ candidateIds: ['c-1', 'c-2'], countryCode: 'qatar' });

    expect(calls.map((call) => call.body)).toEqual([
      { audience: { country_code: 'qatar', workflow_stage_code: 'verified' } },
      { audience: { candidate_ids: ['c-1', 'c-2'] } },
    ]);
  });

  it('sends a message with its Idempotency-Key', async () => {
    const { client, calls } = setup(RAW);

    const sent = await client.send({ titleEn: 'Office closed', bodyEn: 'Closed on Friday.', idempotencyKey: 'key-1' });

    expect(calls[0].body).toEqual({ app_announcement: { title_en: 'Office closed', body_en: 'Closed on Friday.' } });
    expect(calls[0].headers?.['Idempotency-Key']).toBe('key-1');
    expect(sent).toEqual({
      id: 'a-1',
      titleEn: 'Office closed',
      titleUr: undefined,
      bodyEn: 'Closed on Friday.',
      bodyUr: undefined,
      audience: { countryCode: 'qatar', stageCode: undefined, candidate: undefined },
      recipientCount: 4,
      createdBy: { id: 'u-1', role: 'developer', name: 'Adil' },
      createdAt: '2026-12-03T09:00:00Z',
    });
  });

  it('sends and reads a message written only in Urdu', async () => {
    const { client, calls } = setup({ ...RAW, title_en: null, body_en: null, body_ur: 'دفتر بند ہے' });

    const sent = await client.send({ bodyUr: 'دفتر بند ہے', idempotencyKey: 'key-2' });

    expect(calls[0].body).toEqual({ app_announcement: { body_ur: 'دفتر بند ہے' } });
    expect([sent.bodyEn, sent.bodyUr]).toEqual([undefined, 'دفتر بند ہے']);
  });

  it('lists one candidate’s notifications, telling staff messages from automatic ones', async () => {
    const entry = { id: 'n-1', title: { en: null, ur: null }, body: { en: 'Hi', ur: 'سلام' }, read: true, created_at: RAW.created_at };
    const { client, calls } = setup(
      [{ ...entry, message_code: 'announcement' }, { ...entry, id: 'n-2', message_code: 'verified' }],
      { enabled: true, pagination: { page: 1, total_pages: 1 } }
    );

    const list = await client.listForCandidate('c/1', 1);

    expect(calls[0].path).toBe('/admin/candidates/c%2F1/notifications?page[number]=1&page[size]=20');
    expect(list.inAppEnabled).toBe(true);
    expect(list.notifications.map((item) => item.fromStaff)).toEqual([true, false]);
    expect(list.notifications[0].title).toEqual({ en: '', ur: '' });
  });

  it('lists a page of sent messages', async () => {
    const { client, calls } = setup([RAW], { pagination: { page: 2, total_pages: 3 } });

    const list = await client.list(2);

    expect(calls[0].path).toBe('/admin/app_announcements?page[number]=2&page[size]=20');
    expect(list.announcements.length).toBe(1);
    expect([list.page, list.totalPages]).toEqual([2, 3]);
  });

  it('gets one sent message for its detail page', async () => {
    const { client, calls } = setup(RAW);

    const message = await client.get('a/1');

    expect(calls[0].path).toBe('/admin/app_announcements/a%2F1');
    expect(message).toMatchObject({ id: 'a-1', recipientCount: 4, bodyEn: 'Closed on Friday.' });
  });

  it('lists who one message reached', async () => {
    const { client, calls } = setup(
      [{ id: 'n-1', candidate: { id: 'c-1', full_name: 'Ahmed Khan', mobile_number: '+923001234567', cnic: '35202-1234567-1' }, title: { en: '', ur: '' }, body: { en: 'Hi', ur: 'سلام' }, sent_at: RAW.created_at }],
      { pagination: { page: 2, total_pages: 3 } }
    );

    const list = await client.listRecipients('a/1', 2);

    expect(calls[0].path).toBe('/admin/app_announcements/a%2F1/recipients?page[number]=2&page[size]=20');
    expect(list.recipients).toEqual([
      { id: 'n-1', candidate: { id: 'c-1', fullName: 'Ahmed Khan', mobileNumber: '+923001234567', cnic: '35202-1234567-1' }, title: { en: '', ur: '' }, body: { en: 'Hi', ur: 'سلام' }, sentAt: RAW.created_at },
    ]);
    expect([list.page, list.totalPages]).toEqual([2, 3]);
  });

  it('turns API failures into the page’s error codes', () => {
    const codes = [
      { code: 'HTTP_4XX', status: 403 },
      { code: 'HTTP_4XX', status: 403, serverCode: 'inactive_account' },
      { code: 'HTTP_4XX', status: 409 },
      { code: 'HTTP_4XX', status: 422, message: 'Nobody' },
      { code: 'HTTP_5XX', status: 500 },
      { code: 'HTTP_4XX', status: 404 },
      { code: 'TIMEOUT', status: 0 },
      { code: 'OFFLINE', status: 0 },
      { code: 'SESSION_EXPIRED' },
      new Error('boom'),
    ].map((error) => toAppNotificationsError(error).code);

    expect(codes).toEqual([
      'FORBIDDEN', 'INACTIVE_ACCOUNT', 'IDEMPOTENCY_CONFLICT', 'VALIDATION_FAILED', 'SERVER_ERROR', 'UNKNOWN',
      'NETWORK_ERROR', 'OFFLINE', 'SESSION_EXPIRED', 'UNKNOWN',
    ]);
  });
});
