// Framework-agnostic: runs under both web's Vitest and mobile's Jest.
import type { ApiClient } from '../api-client';
import { createCandidateNotificationsClient } from './realCandidateNotificationsClient';

const RAW = {
  id: 'n-1',
  message_code: 'fee_pending',
  target: 'payment',
  title: { en: 'Fee payment due', ur: 'فیس' },
  body: { en: 'Please pay your fee.', ur: 'فیس ادا کریں' },
  read: false,
  created_at: '2026-12-03T09:00:00Z',
};
const AUTH = { headers: { Authorization: 'Bearer token' } };

function setup(data: unknown, meta: Record<string, unknown> | undefined) {
  const calls: unknown[][] = [];
  const apiClient = {
    getWithMeta: async (...args: unknown[]) => {
      calls.push(args);
      return { data, meta };
    },
    post: async (...args: unknown[]) => {
      calls.push(args);
    },
    put: async (...args: unknown[]) => {
      calls.push(args);
    },
  } as unknown as ApiClient;
  return { client: createCandidateNotificationsClient({ apiClient }), calls };
}

describe('candidate notifications client', () => {
  it('maps the list and the unread count', async () => {
    const { client, calls } = setup([RAW], { enabled: true, unread_count: 3 });

    expect(await client.list('token')).toEqual({
      enabled: true,
      showBell: true,
      showTab: false,
      items: [
        {
          id: 'n-1', messageCode: 'fee_pending', target: 'payment', title: RAW.title, body: RAW.body,
          read: false, createdAt: RAW.created_at,
        },
      ],
      unreadCount: 3,
    });
    expect(calls).toEqual([['/candidate/notifications?page[size]=50', AUTH]]);
  });

  it('reads where to show them: the bell, the tab, both or neither', async () => {
    for (const [bell, tab] of [[true, false], [false, true], [true, true], [false, false]]) {
      const { client } = setup([], { enabled: true, show_bell: bell, show_tab: tab });

      expect(await client.list('token')).toMatchObject({ showBell: bell, showTab: tab });
    }
  });

  it('reads the server’s “allow notifications” pop-up, keeping blanks where it gave nothing', async () => {
    const { client } = setup([], { enabled: true, push_prompt: { show: false, title: { en: 'Updates', ur: 'خبر' }, body: { en: 'Allow them.' } } });

    expect((await client.list('token')).pushPrompt).toEqual({
      show: false,
      title: { en: 'Updates', ur: 'خبر' },
      body: { en: 'Allow them.', ur: '' },
    });
  });

  it('opens the journey for an unknown screen and copes with an empty answer', async () => {
    const unknown = setup([{ ...RAW, target: 'somewhere_new' }], undefined);
    const empty = setup(undefined, undefined);

    const list = await unknown.client.list('token');
    expect(list.items[0].target).toBe('status');
    expect(list.unreadCount).toBe(0);
    expect(await empty.client.list('token')).toEqual({ enabled: false, showBell: false, showTab: false, items: [], unreadCount: 0 });
  });

  it('keeps a message with no screen to open', async () => {
    const { client } = setup([{ ...RAW, target: 'none' }], { enabled: true });

    expect((await client.list('token')).items[0].target).toBe('none');
  });

  it('gives an untitled message an empty title', async () => {
    const { client } = setup([{ ...RAW, title: { en: null, ur: null } }], { enabled: true });

    expect((await client.list('token')).items[0].title).toEqual({ en: '', ur: '' });
  });

  it('marks one or all as read', async () => {
    const { client, calls } = setup([], {});

    await client.markRead('token', 'n/1');
    await client.markAllRead('token');

    expect(calls).toEqual([
      ['/candidate/notifications/n%2F1/read', undefined, AUTH],
      ['/candidate/notification_reads', undefined, AUTH],
    ]);
  });

  it('registers this phone for push notifications', async () => {
    const { client, calls } = setup([], {});

    await client.registerPushDevice('token', 'device-token', 'ios', 'ur');

    expect(calls).toEqual([['/candidate/push_device', { push_device: { token: 'device-token', platform: 'ios', locale: 'ur' } }, AUTH]]);
  });
});
