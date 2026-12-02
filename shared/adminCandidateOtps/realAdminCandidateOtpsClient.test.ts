import { createApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { createAdminCandidateOtpsClient } from './realAdminCandidateOtpsClient';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init });
}

const envelope = (data: unknown) => ({ data, meta: { request_id: 'req-1', timestamp: '2026-11-28T09:00:00Z' }, errors: [] });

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
  return createAdminCandidateOtpsClient({
    apiClient: createApiClient({ baseUrl: 'http://example.test/api/v1' }),
    staffAuthClient: fakeStaffAuthClient(),
    getLocale: () => 'en',
  });
}

const otp = {
  sent_at: '2026-11-28T09:00:00Z', expires_at: '2026-11-28T09:10:00Z', status: 'pending', used_at: null,
  wrong_attempts: 0, sent_by: { id: 's-1', role: 'developer', name: null },
};

describe('createAdminCandidateOtpsClient (real)', () => {
  it('loads the codes sent with the auth header', async () => {
    let seenUrl = '';
    let seenHeaders: Record<string, string> = {};
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      seenUrl = String(url);
      seenHeaders = init.headers as Record<string, string>;
      return jsonResponse(envelope({ default_locale: 'ur', sender_name: 'DESCON MPS', otps: [{ ...otp, sent_by: null }] }));
    }) as typeof fetch;

    const overview = await buildClient().getOverview('candidate-1');

    expect(seenUrl).toBe('http://example.test/api/v1/admin/candidates/candidate-1/otps');
    expect(seenHeaders.Authorization).toBe('Bearer staff-access-token');
    expect(overview).toEqual({
      defaultLocale: 'ur',
      senderName: 'DESCON MPS',
      otps: [{ sentAt: '2026-11-28T09:00:00Z', expiresAt: '2026-11-28T09:10:00Z', status: 'pending', usedAt: undefined, wrongAttempts: 0, sentBy: undefined }],
    });
  });

  it('sends a new code in the chosen language and returns it with the SMS result', async () => {
    let seenInit: RequestInit = {};
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      seenInit = init;
      return jsonResponse(envelope({ ...otp, code: '482731', sms_sent: false, sms_error_code: 'invalid_recipient' }), { status: 201 });
    }) as typeof fetch;

    const sent = await buildClient().send('candidate-1', 'ur');

    expect(seenInit.method).toBe('POST');
    expect(JSON.parse(String(seenInit.body))).toEqual({ otp: { locale: 'ur' } });
    expect(sent).toMatchObject({ code: '482731', smsSent: false, smsErrorCode: 'invalid_recipient', status: 'pending', sentBy: { role: 'developer' } });
  });

  it('maps a validation error with its message', async () => {
    globalThis.fetch = (async () =>
      jsonResponse({ errors: [{ code: 'validation_failed', message: 'This candidate is inactive, so they cannot sign in.' }], request_id: 'req-1' }, { status: 422 })) as typeof fetch;

    await expect(buildClient().send('candidate-1', 'en')).rejects.toEqual({
      code: 'VALIDATION_FAILED', message: 'This candidate is inactive, so they cannot sign in.',
    });
  });
});
