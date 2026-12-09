import { createApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { buildSignInListQuery, createAdminAuthenticationLogsClient } from './realAdminAuthenticationLogsClient';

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
  return createAdminAuthenticationLogsClient({ apiClient, staffAuthClient: fakeStaffAuthClient(), getLocale: () => 'ur' });
}

const candidateRow = {
  id: 'cand-1',
  full_name: 'Ali Raza',
  registration_number: 900002,
  cnic: '35202-1234567-1',
  active: true,
  store_review_account: false,
  otp_count: 4,
  last_otp_at: '2026-11-27T08:01:00Z',
  login_count: 3,
  last_login_at: '2026-11-27T08:02:00Z',
  last_seen_at: null,
};

const staffRow = {
  id: 'user-1',
  email: 'hr.officer@example.com',
  role: 'executive',
  staff_state: 'active',
  locked: false,
  failed_attempts: 1,
  login_count: 42,
  last_login_at: '2026-11-28T05:15:00Z',
  last_seen_at: '2026-11-28T08:50:00Z',
};

describe('buildSignInListQuery', () => {
  it('leaves out unset values and page 1', () => {
    expect(buildSignInListQuery({ search: '  ', page: 1 })).toBe('');
  });

  it('encodes the last-used day range', () => {
    expect(buildSignInListQuery({ activity: 'signed_out', lastSeenFrom: '2026-12-01', lastSeenTo: '2026-12-04' })).toBe(
      '?filter%5Bactivity%5D=signed_out&filter%5Blast_seen_from%5D=2026-12-01&filter%5Blast_seen_to%5D=2026-12-04'
    );
  });

  it('encodes search, activity, sort and page', () => {
    expect(buildSignInListQuery({ search: 'ali', activity: 'never_signed_in', sort: '-otp_count', page: 3 })).toBe(
      '?search=ali&filter%5Bactivity%5D=never_signed_in&sort=-otp_count&page%5Bnumber%5D=3'
    );
  });
});

describe('createAdminAuthenticationLogsClient (real)', () => {
  it('lists candidates with auth and locale headers and maps rows and pagination', async () => {
    let seen: { url: string; headers: Record<string, string> } | undefined;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      seen = { url: String(url), headers: init.headers as Record<string, string> };
      return jsonResponse({ data: [candidateRow], meta: { pagination: { page: 1, per_page: 25, total_count: 1, total_pages: 1 } }, errors: [] });
    }) as typeof fetch;

    const result = await buildClient().listCandidates({ search: 'ali' });

    expect(seen?.url).toBe('http://example.test/api/v1/admin/authentication_logs/candidates?search=ali');
    expect(seen?.headers.Authorization).toBe('Bearer staff-access-token');
    expect(seen?.headers['X-Locale']).toBe('ur');
    expect(result.items[0]).toEqual({
      id: 'cand-1',
      fullName: 'Ali Raza',
      registrationNumber: 900002,
      cnic: '35202-1234567-1',
      active: true,
      storeReviewAccount: false,
      otpCount: 4,
      lastOtpAt: '2026-11-27T08:01:00Z',
      loginCount: 3,
      lastLoginAt: '2026-11-27T08:02:00Z',
      lastSeenAt: undefined,
    });
    expect(result.pagination).toEqual({ page: 1, perPage: 25, totalCount: 1, totalPages: 1 });
  });

  it("fetches one candidate's sign-ins and OTPs", async () => {
    globalThis.fetch = (async () =>
      jsonResponse({
        data: {
          ...candidateRow,
          sign_ins: [{ signed_in_at: '2026-11-27T08:02:00Z', last_seen_at: '2026-11-27T09:00:00Z', signed_out_at: null, ip_address: '198.51.100.4', user_agent: 'okhttp/4' }],
          otps: [{ sent_at: '2026-11-27T08:01:00Z', status: 'used', used_at: '2026-11-27T08:02:00Z', wrong_attempts: 0, ip_address: null }],
        },
        meta: {},
        errors: [],
      })) as unknown as typeof fetch;

    const detail = await buildClient().getCandidate('cand-1');

    expect(detail.signIns).toEqual([
      { signedInAt: '2026-11-27T08:02:00Z', lastSeenAt: '2026-11-27T09:00:00Z', signedOutAt: undefined, ipAddress: '198.51.100.4', userAgent: 'okhttp/4' },
    ]);
    expect(detail.otps).toEqual([{ sentAt: '2026-11-27T08:01:00Z', status: 'used', usedAt: '2026-11-27T08:02:00Z', wrongAttempts: 0, ipAddress: undefined }]);
  });

  it('lists staff and fetches one account’s events', async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (url: string) => {
      urls.push(String(url));
      if (String(url).endsWith('/staff/user-1')) {
        return jsonResponse({
          data: { ...staffRow, events: [{ event_code: 'login_succeeded', occurred_at: '2026-11-28T05:15:00Z', ip_address: null, user_agent: null }] },
          meta: {},
          errors: [],
        });
      }
      return jsonResponse({ data: [staffRow], meta: { pagination: { page: 1, per_page: 25, total_count: 1, total_pages: 1 } }, errors: [] });
    }) as typeof fetch;

    const list = await buildClient().listStaff({ sort: 'email' });
    const detail = await buildClient().getStaff('user-1');

    expect(urls[0]).toBe('http://example.test/api/v1/admin/authentication_logs/staff?sort=email');
    expect(list.items[0]).toMatchObject({ email: 'hr.officer@example.com', role: 'executive', staffState: 'active', failedAttempts: 1, loginCount: 42 });
    expect(detail.events).toEqual([{ eventCode: 'login_succeeded', occurredAt: '2026-11-28T05:15:00Z', ipAddress: undefined, userAgent: undefined }]);
  });

  it.each([
    [400, 'unsupported_sort', 'BAD_REQUEST'],
    [403, 'forbidden', 'FORBIDDEN'],
    [403, 'inactive_account', 'INACTIVE_ACCOUNT'],
    [404, 'not_found', 'NOT_FOUND'],
    [500, 'server_error', 'SERVER_ERROR'],
  ])('maps a %s %s reply to %s', async (status, serverCode, code) => {
    globalThis.fetch = (async () => jsonResponse({ errors: [{ code: serverCode, message: 'server message' }] }, { status })) as unknown as typeof fetch;

    await expect(buildClient().getCandidate('cand-1')).rejects.toMatchObject({ code });
  });
});
