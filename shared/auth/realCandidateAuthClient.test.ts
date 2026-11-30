// Framework-agnostic: runs under both web's Vitest and mobile's Jest.
import { createApiClient } from '../api-client';
import { createCandidateAuthClient } from './realCandidateAuthClient';

const originalFetch = globalThis.fetch;

function stubFetch(impl: typeof fetch) {
  globalThis.fetch = impl as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

function errorEnvelope(errors: Array<{ code: string; message: string; field?: string }>) {
  return { errors, request_id: 'req-1' };
}

/** Every 2xx descon-be response is wrapped as `{ data, meta, errors: [] }` (openapi.yaml's SuccessEnvelope) -- mocks must match that shape, or they'd pass without ever exercising shared/api-client.ts's real unwrap logic. */
function successEnvelope(data: unknown) {
  return { data, meta: { request_id: 'req-1', timestamp: '2026-08-23T09:00:08Z' }, errors: [] };
}

const CNIC = '4210112345671';

function buildClient(getLocale: () => 'en' | 'ur' = () => 'en') {
  const apiClient = createApiClient({ baseUrl: 'http://example.test/api/v1' });
  return createCandidateAuthClient({ apiClient, getLocale });
}

describe('createCandidateAuthClient (real)', () => {
  it('requestOtp posts the CNIC and returns the server-declared timings', async () => {
    const fetchCalls: Array<[string, RequestInit]> = [];
    stubFetch(async (url, init) => {
      fetchCalls.push([String(url), init as RequestInit]);
      return jsonResponse(successEnvelope({ expires_in_seconds: 300, resend_after_seconds: 60 }));
    });

    const client = buildClient();
    const challenge = await client.requestOtp(CNIC);

    expect(challenge).toEqual({ expiresInSeconds: 300, resendAfterSeconds: 60, senderName: undefined });
    const [url, init] = fetchCalls[0];
    expect(url).toBe('http://example.test/api/v1/candidate/auth/otp/request');
    expect(JSON.parse(init.body as string)).toEqual({ candidate: { cnic: CNIC } });
  });

  it('turns the backend mobile_last_four into a masked "•••• 4821" hint', async () => {
    stubFetch(async () =>
      jsonResponse(successEnvelope({ expires_in_seconds: 300, resend_after_seconds: 60, mobile_last_four: '4821' }))
    );

    const challenge = await buildClient().requestOtp(CNIC);

    // Unicode isolates keep the digits' order intact inside an Urdu sentence.
    expect(challenge.maskedDestination).toBe('\u2066•••• 4821\u2069');
  });

  it('passes on the sender the backend names for the code', async () => {
    stubFetch(async () =>
      jsonResponse(successEnvelope({ expires_in_seconds: 300, resend_after_seconds: 60, sender_name: '8062050' }))
    );

    const challenge = await buildClient().requestOtp(CNIC);

    expect(challenge.senderName).toBe('8062050');
  });

  it('omits the hint when mobile_last_four is missing or not exactly four digits', async () => {
    stubFetch(async () =>
      jsonResponse(successEnvelope({ expires_in_seconds: 300, resend_after_seconds: 60, mobile_last_four: '9230012345' }))
    );

    const challenge = await buildClient().requestOtp(CNIC);

    expect(challenge.maskedDestination).toBeUndefined();
  });

  it('sends the current locale via X-Locale on every request', async () => {
    const fetchCalls: Array<RequestInit> = [];
    stubFetch(async (_url, init) => {
      fetchCalls.push(init as RequestInit);
      return jsonResponse(successEnvelope({ expires_in_seconds: 300, resend_after_seconds: 60 }));
    });

    const client = buildClient(() => 'ur');
    await client.requestOtp(CNIC);

    const headers = fetchCalls[0].headers as Record<string, string>;
    expect(headers['X-Locale']).toBe('ur');
  });

  it('resendOtp calls the same request endpoint again -- there is no separate resend endpoint', async () => {
    const fetchCalls: string[] = [];
    stubFetch(async (url) => {
      fetchCalls.push(String(url));
      return jsonResponse(successEnvelope({ expires_in_seconds: 300, resend_after_seconds: 60 }));
    });

    const client = buildClient();
    await client.resendOtp(CNIC);

    expect(fetchCalls).toEqual(['http://example.test/api/v1/candidate/auth/otp/request']);
  });

  it('verifyOtp posts the CNIC and code, returning a full session', async () => {
    stubFetch(async () =>
      jsonResponse(
        successEnvelope({
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          token_type: 'Bearer',
          expires_in: 900,
          session: { id: 'session-1' },
          candidate: {
            id: 'candidate-1',
            full_name: 'Ahmed Ali',
            preferred_locale: 'en',
            consent: { current_policy_version: '2026-09-06', accepted: true, accepted_at: '2026-09-06T12:00:00Z' },
          },
        }),
        { status: 201 }
      )
    );

    const client = buildClient();
    const before = Date.now();
    const session = await client.verifyOtp(CNIC, '123456');

    expect(session.accessToken).toBe('access-1');
    expect(session.refreshToken).toBe('refresh-1');
    expect(session.candidateId).toBe('candidate-1');
    expect(session.candidateName).toBe('Ahmed Ali');
    expect(session.preferredLocale).toBe('en');
    expect(new Date(session.expiresAt).getTime()).toBeGreaterThanOrEqual(before + 900 * 1000);
    expect(session.consent).toEqual({
      currentPolicyVersion: '2026-09-06',
      accepted: true,
      acceptedAt: '2026-09-06T12:00:00Z',
    });
  });

  it('maps otp_invalid to OTP_INVALID', async () => {
    stubFetch(async () =>
      jsonResponse(errorEnvelope([{ code: 'otp_invalid', message: 'The verification code is incorrect.' }]), {
        status: 401,
      })
    );
    const client = buildClient();
    await expect(client.verifyOtp(CNIC, '000000')).rejects.toEqual({ code: 'OTP_INVALID' });
  });

  it('maps otp_expired to OTP_EXPIRED', async () => {
    stubFetch(async () =>
      jsonResponse(errorEnvelope([{ code: 'otp_expired', message: 'This code has expired.' }]), { status: 401 })
    );
    const client = buildClient();
    await expect(client.verifyOtp(CNIC, '000000')).rejects.toEqual({ code: 'OTP_EXPIRED' });
  });

  it('maps otp_max_attempts to OTP_MAX_ATTEMPTS', async () => {
    stubFetch(async () =>
      jsonResponse(errorEnvelope([{ code: 'otp_max_attempts', message: 'Too many attempts.' }]), { status: 401 })
    );
    const client = buildClient();
    await expect(client.verifyOtp(CNIC, '000000')).rejects.toEqual({ code: 'OTP_MAX_ATTEMPTS' });
  });

  it('maps a 429 with Retry-After to RATE_LIMITED with the seconds to wait', async () => {
    stubFetch(async () =>
      jsonResponse(errorEnvelope([{ code: 'rate_limited', message: 'Too many requests' }]), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '45' },
      })
    );
    const client = buildClient();
    await expect(client.requestOtp(CNIC)).rejects.toEqual({ code: 'RATE_LIMITED', retryAfterSeconds: 45 });
  });

  it('maps a validation (422) failure to the generic, non-enumerating OTP_REQUEST_FAILED', async () => {
    stubFetch(async () =>
      jsonResponse(errorEnvelope([{ code: 'validation_failed', message: 'Enter a valid CNIC.', field: 'cnic' }]), {
        status: 422,
      })
    );
    const client = buildClient();
    await expect(client.requestOtp(CNIC)).rejects.toEqual({ code: 'OTP_REQUEST_FAILED' });
  });

  it('maps a network failure to NETWORK_ERROR', async () => {
    stubFetch(async () => {
      throw new TypeError('Failed to fetch');
    });
    const client = buildClient();
    await expect(client.requestOtp(CNIC)).rejects.toEqual({ code: 'NETWORK_ERROR' });
  });

  it('maps an offline failure to OFFLINE', async () => {
    stubFetch(async () => {
      throw new TypeError('Failed to fetch');
    });
    const apiClient = createApiClient({ baseUrl: 'http://example.test/api/v1', isOnline: () => false });
    const client = createCandidateAuthClient({ apiClient, getLocale: () => 'en' });
    await expect(client.requestOtp(CNIC)).rejects.toEqual({ code: 'OFFLINE' });
  });

  it('maps an unparseable/unexpected success body to UNKNOWN rather than throwing', async () => {
    stubFetch(async () => new Response(null, { status: 204 }));
    const client = buildClient();
    await expect(client.requestOtp(CNIC)).rejects.toEqual({ code: 'UNKNOWN' });
  });

  describe('refreshSession', () => {
    const refreshBody = {
      access_token: 'access-2',
      refresh_token: 'refresh-2',
      token_type: 'Bearer',
      expires_in: 900,
      session: { id: 'session-1' },
      candidate: {
        id: 'candidate-1',
        full_name: 'Ahmed Ali',
        preferred_locale: 'ur',
        consent: { current_policy_version: '2026-09-06', accepted: true, accepted_at: '2026-09-06T12:00:00Z' },
      },
    };

    it('posts the refresh token and returns the rotated session', async () => {
      const fetchCalls: Array<[string, RequestInit]> = [];
      stubFetch(async (url, init) => {
        fetchCalls.push([String(url), init as RequestInit]);
        return jsonResponse(successEnvelope(refreshBody));
      });

      const before = Date.now();
      const session = await buildClient().refreshSession('refresh-1');

      const [url, init] = fetchCalls[0];
      expect(url).toBe('http://example.test/api/v1/candidate/auth/refresh');
      expect(JSON.parse(init.body as string)).toEqual({ candidate: { refresh_token: 'refresh-1' } });
      expect(session.accessToken).toBe('access-2');
      expect(session.refreshToken).toBe('refresh-2');
      expect(session.preferredLocale).toBe('ur');
      expect(new Date(session.expiresAt).getTime()).toBeGreaterThanOrEqual(before + 900 * 1000);
    });

    it.each([401, 403])('maps a %i response to SESSION_EXPIRED', async (status) => {
      stubFetch(async () =>
        jsonResponse(errorEnvelope([{ code: 'invalid_refresh_token', message: 'Invalid or expired refresh token.' }]), {
          status,
        })
      );
      await expect(buildClient().refreshSession('stale')).rejects.toEqual({ code: 'SESSION_EXPIRED' });
    });

    it('treats a network failure as transient, never as an expired session', async () => {
      stubFetch(async () => {
        throw new TypeError('Failed to fetch');
      });
      await expect(buildClient().refreshSession('refresh-1')).rejects.not.toEqual({ code: 'SESSION_EXPIRED' });
    });

    it('maps a 500 to a transient UNKNOWN error', async () => {
      stubFetch(async () => jsonResponse(errorEnvelope([{ code: 'internal_error', message: 'Oops' }]), { status: 500 }));
      await expect(buildClient().refreshSession('refresh-1')).rejects.toEqual({ code: 'UNKNOWN' });
    });
  });

  it('ends the session on the server with a DELETE carrying the refresh token', async () => {
    const calls: Array<[string, RequestInit]> = [];
    stubFetch(async (url, init) => {
      calls.push([String(url), init as RequestInit]);
      return jsonResponse(successEnvelope({ revoked: true }));
    });

    await buildClient().endSession!('refresh-1');

    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('http://example.test/api/v1/candidate/auth/logout');
    expect(calls[0][1].method).toBe('DELETE');
    expect(JSON.parse(calls[0][1].body as string)).toEqual({ candidate: { refresh_token: 'refresh-1' } });
  });

  it('never rejects when ending the session fails, since the app signs out locally anyway', async () => {
    stubFetch(async () => { throw new TypeError('Network request failed'); });

    await expect(buildClient().endSession!('refresh-1')).resolves.toBeUndefined();
  });
});
