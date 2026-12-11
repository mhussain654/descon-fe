import { createApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { createAdminAccessControlClient, toTierBody } from './realAdminAccessControlClient';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init });
}

function fakeStaffAuthClient(): StaffAuthClient {
  return {
    signIn: async () => {
      throw new Error('not used');
    },
    restoreSession: async () => null,
    signOut: async () => undefined,
    authenticatedRequest: async () => {
      throw new Error('not used');
    },
    authenticatedDataRequest: async (makeRequest) => makeRequest('staff-access-token'),
  };
}

function buildClient() {
  const apiClient = createApiClient({ baseUrl: 'http://example.test/api/v1' });
  return createAdminAccessControlClient({ apiClient, staffAuthClient: fakeStaffAuthClient(), getLocale: () => 'ur' });
}

const snapshot = {
  tiers: [
    { code: 'developer', name: 'Developer', name_en: null, name_ur: null, rank: 100, scope_kind: 'all', active: true, system_defined: true, locked: true, active_staff_count: 2 },
    { code: 'team_lead', name: 'Team lead', name_en: 'Team lead', name_ur: null, rank: 50, scope_kind: 'countries', active: true, system_defined: false, locked: false, active_staff_count: 0 },
  ],
  modules: [{ code: 'payments', name: 'Payments', position: 13, allowed_levels: ['read', 'write', 'bogus'], active: true, locked: false }],
  defaults: { developer: { payments: 'manage' }, team_lead: { payments: 'nope' } },
  rules: { cascade_removal: true, min_active_super_users: 2, active_super_users: 3 },
};

function capture() {
  const calls: { url: string; method: string; body: unknown; locale: string | null }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: String(init?.method ?? 'GET'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      locale: new Headers(init?.headers).get('X-Locale'),
    });
    return jsonResponse({ data: snapshot, meta: {}, errors: [] });
  }) as typeof fetch;
  return calls;
}

describe('createAdminAccessControlClient', () => {
  it('reads the page data, dropping levels it does not know', async () => {
    const calls = capture();

    const result = await buildClient().getSnapshot();

    expect(calls[0]).toMatchObject({ url: 'http://example.test/api/v1/admin/access_control', method: 'GET', locale: 'ur' });
    expect(result.tiers[1]).toEqual({
      code: 'team_lead', name: 'Team lead', nameEn: 'Team lead', nameUr: null, rank: 50, scopeKind: 'countries',
      active: true, systemDefined: false, locked: false, activeStaffCount: 0,
    });
    expect(result.modules[0].allowedLevels).toEqual(['read', 'write']);
    expect(result.defaults).toEqual({ developer: { payments: 'manage' }, team_lead: {} });
    expect(result.rules).toEqual({ cascadeRemoval: true, minActiveSuperUsers: 2, activeSuperUsers: 3 });
  });

  it('sends each change to its endpoint in backend field names', async () => {
    const calls = capture();
    const client = buildClient();

    await client.createTier({ code: 'team_lead', nameEn: 'Team lead', rank: 50, scopeKind: 'countries' });
    await client.updateTier('executive', { nameEn: null, active: false });
    await client.updateTierDefaults('executive', { payments: 'read', documents: null });
    await client.updateModule('payments', { allowedLevels: ['read', 'manage'], active: false });
    await client.updateRules({ cascadeRemoval: false, minActiveSuperUsers: 3 });

    expect(calls.map(({ url, method, body }) => [method, url.replace('http://example.test/api/v1', ''), body])).toEqual([
      ['POST', '/admin/staff_tiers', { tier: { code: 'team_lead', name_en: 'Team lead', rank: 50, scope_kind: 'countries' } }],
      ['PATCH', '/admin/staff_tiers/executive', { tier: { name_en: null, active: false } }],
      ['PATCH', '/admin/staff_tiers/executive/default_levels', { default_levels: { levels: { payments: 'read', documents: null } } }],
      ['PATCH', '/admin/access_modules/payments', { access_module: { allowed_levels: ['read', 'manage'], active: false } }],
      ['PATCH', '/admin/access_control_setting', { access_control_setting: { cascade_removal: false, min_active_super_users: 3 } }],
    ]);
    expect(toTierBody({})).toEqual({ tier: {} });
  });

  it('keeps the server’s reason for a refused change', async () => {
    globalThis.fetch = (async () =>
      jsonResponse(
        { errors: [{ code: 'validation_failed', field: 'tier.rank', message: 'Another active tier already has this rank.' }] },
        { status: 422 }
      )) as typeof fetch;

    await expect(buildClient().createTier({ code: 'x', nameEn: 'X', rank: 60 })).rejects.toEqual({
      code: 'VALIDATION',
      field: 'tier.rank',
      message: 'Another active tier already has this rank.',
    });
  });

  it('reports a non-developer as forbidden', async () => {
    globalThis.fetch = (async () => jsonResponse({ errors: [{ code: 'forbidden', message: 'Not allowed.' }] }, { status: 403 })) as typeof fetch;

    await expect(buildClient().getSnapshot()).rejects.toEqual({ code: 'FORBIDDEN', message: 'Not allowed.' });
  });
});
