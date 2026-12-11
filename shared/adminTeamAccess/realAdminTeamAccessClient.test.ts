import { createApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { createAdminTeamAccessClient, toChangeBody } from './realAdminTeamAccessClient';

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
  return createAdminTeamAccessClient({ apiClient, staffAuthClient: fakeStaffAuthClient(), getLocale: () => 'ur' });
}

const member = {
  id: 'member-1',
  name: null,
  email: 'hina@descon.local',
  role: 'executive',
  staff_state: 'active',
  active: true,
  scope_kind: 'campaigns',
  countries: [],
  campaigns: [{ id: 'campaign-1', code: 'QA-1', name: 'Qatar November' }],
};

const accessPayload = {
  user: member,
  editable: true,
  scope_kind: { own: 'countries', tier: 'campaigns', editable: true },
  modules: [
    {
      code: 'payments',
      name: 'Payments',
      allowed_levels: ['read', 'write', 'manage'],
      tier_level: 'none',
      level: 'read',
      source: 'personal',
      set_by: { id: 'super-1', role: 'super_user', name: 'Sara' },
      set_at: '2026-12-10T09:30:00Z',
      editable: true,
    },
  ],
  options: { countries: [], campaigns: [{ id: 'campaign-1', code: 'QA-1', name: 'Qatar November' }] },
};

describe('createAdminTeamAccessClient', () => {
  it('lists team members with their scope and the pagination', async () => {
    let url = '';
    let locale: string | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      url = String(input);
      locale = new Headers(init?.headers).get('X-Locale');
      return jsonResponse({ data: [member], meta: { pagination: { page: 2, per_page: 20, total_count: 21, total_pages: 2 } }, errors: [] });
    }) as typeof fetch;

    const result = await buildClient().listMembers(2);

    expect(url).toBe('http://example.test/api/v1/admin/team_members?page[number]=2&sort=name');
    expect(locale).toBe('ur');
    expect(result.items[0]).toEqual(
      expect.objectContaining({ id: 'member-1', name: undefined, scopeKind: 'campaigns', staffState: 'active' })
    );
    expect(result.pagination).toEqual({ page: 2, perPage: 20, totalCount: 21, totalPages: 2 });
  });

  it('reads one member’s access', async () => {
    globalThis.fetch = (async () => jsonResponse({ data: accessPayload, meta: {}, errors: [] })) as typeof fetch;

    const access = await buildClient().getAccess('member-1');

    expect(access.editable).toBe(true);
    expect(access.modules[0]).toEqual({
      code: 'payments',
      name: 'Payments',
      allowedLevels: ['read', 'write', 'manage'],
      tierLevel: 'none',
      level: 'read',
      source: 'personal',
      setBy: { id: 'super-1', role: 'super_user', name: 'Sara' },
      setAt: '2026-12-10T09:30:00Z',
      editable: true,
    });
    expect(access.campaignOptions).toHaveLength(1);
    expect(access.scopeKind).toEqual({ own: 'countries', tier: 'campaigns', editable: true });
  });

  it('sends only the parts of a change that are given, in backend field names', async () => {
    let method = '';
    let body: unknown;
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      method = String(init?.method);
      body = JSON.parse(String(init?.body));
      return jsonResponse({ data: accessPayload, meta: {}, errors: [] });
    }) as typeof fetch;

    await buildClient().updateAccess('member-1', { levels: { payments: 'write', documents: null }, campaignIds: [] });

    expect(method).toBe('PATCH');
    expect(body).toEqual({ access: { levels: { payments: 'write', documents: null }, campaign_ids: [] } });
    expect(toChangeBody({ countryCodes: ['qatar'] })).toEqual({ access: { country_codes: ['qatar'] } });
    expect(toChangeBody({ scopeKind: null })).toEqual({ access: { scope_kind: null } });
    expect(toChangeBody({ scopeKind: 'all' })).toEqual({ access: { scope_kind: 'all' } });
  });

  it('keeps the server’s message for a refused change', async () => {
    globalThis.fetch = (async () =>
      jsonResponse(
        { errors: [{ code: 'forbidden', message: 'You can only change a module you manage yourself.' }] },
        { status: 403 }
      )) as typeof fetch;

    await expect(buildClient().updateAccess('member-1', { levels: { audit_log: 'read' } })).rejects.toEqual({
      code: 'FORBIDDEN',
      message: 'You can only change a module you manage yourself.',
    });
  });

  it('maps a missing member and a validation failure', async () => {
    globalThis.fetch = (async () => jsonResponse({ errors: [{ code: 'not_found', message: 'Not found' }] }, { status: 404 })) as typeof fetch;
    await expect(buildClient().getAccess('member-2')).rejects.toEqual({ code: 'NOT_FOUND' });

    globalThis.fetch = (async () =>
      jsonResponse(
        { errors: [{ code: 'validation_failed', field: 'access.campaign_ids', message: 'Choose only yours.' }] },
        { status: 422 }
      )) as typeof fetch;
    await expect(buildClient().updateAccess('member-2', { campaignIds: ['x'] })).rejects.toEqual({
      code: 'VALIDATION',
      field: 'access.campaign_ids',
      message: 'Choose only yours.',
    });
  });
});
