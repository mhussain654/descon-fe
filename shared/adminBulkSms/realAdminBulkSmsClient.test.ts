import { createApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { createAdminBulkSmsClient, toBulkSmsError } from './realAdminBulkSmsClient';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init });
}

function successEnvelope(data: unknown, meta: Record<string, unknown> = {}) {
  return { data, meta: { request_id: 'req-1', timestamp: '2026-12-01T09:00:00Z', ...meta }, errors: [] };
}

function batchPayload(overrides: Record<string, unknown> = {}) {
  return {
    id: 'batch-1',
    message_code: 'kit_reminder',
    message_name: 'Kit reminder',
    workflow_stage_code: null,
    filters: { sent: 'not_sent' },
    requested_limit: 50,
    selected_count: 2,
    counts: { pending: 2 },
    send_interval_seconds: 3,
    sends_until: '2026-12-01T09:00:03Z',
    created_by: { id: 'staff-1', role: 'developer', name: null },
    created_at: '2026-12-01T09:00:00Z',
    ...overrides,
  };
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

function capture(response: Response) {
  const seen: { url: string; init?: RequestInit } = { url: '' };
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seen.url = String(url);
    seen.init = init;
    return response;
  }) as typeof fetch;
  return seen;
}

const client = () =>
  createAdminBulkSmsClient({
    apiClient: createApiClient({ baseUrl: 'http://example.test/api/v1' }),
    staffAuthClient: fakeStaffAuthClient(),
    getLocale: () => 'ur',
  });

describe('createAdminBulkSmsClient (real)', () => {
  it('lists the messages a bulk SMS can send', async () => {
    const seen = capture(jsonResponse(successEnvelope([{ message_code: 'registered', name: null, locales: ['en'], variables: [] }])));

    const templates = await client().listTemplates();

    expect(seen.url).toBe('http://example.test/api/v1/admin/bulk_sms/templates');
    expect((seen.init?.headers as Record<string, string>)['X-Locale']).toBe('ur');
    expect(templates).toEqual([{ messageCode: 'registered', name: undefined, locales: ['en'], variables: [] }]);
  });

  it('lists candidates with every filter, and maps the summary and limits', async () => {
    const seen = capture(
      jsonResponse(
        successEnvelope(
          [
            {
              id: 'c1',
              full_name: 'Ahmed Khan',
              registration_number: 500001,
              mobile_number_masked: '+92300*****12',
              sms_state: 'sent',
              last_sms: { status: 'sent', created_at: '2026-11-30T09:00:00Z', sent_at: null },
            },
          ],
          { summary: { matching: 3, sent: 1, remaining: 2 }, batch_limit: 500, per_minute: 20, pagination: { page: 1, per_page: 25, total_count: 1, total_pages: 1 } }
        )
      )
    );

    const result = await client().listCandidates({
      messageCode: 'registered',
      stageCode: 'verified',
      countryCode: 'qatar',
      search: 'Ali',
      sent: 'sent',
      sentBefore: '2026-11-30',
      page: 2,
      pageSize: 25,
    });

    const params = new URL(seen.url).searchParams;
    expect(params.get('message_code')).toBe('registered');
    expect(params.get('filter[status]')).toBe('verified');
    expect(params.get('filter[country_code]')).toBe('qatar');
    expect(params.get('sent')).toBe('sent');
    expect(params.get('sent_before')).toBe('2026-11-30');
    expect(params.get('page[number]')).toBe('2');
    expect(result.summary).toEqual({ matching: 3, sent: 1, remaining: 2 });
    expect(result.batchLimit).toBe(500);
    expect(result.perMinute).toBe(20);
    expect(result.candidates[0]).toMatchObject({ registrationNumber: '500001', smsState: 'sent', lastSms: { status: 'sent', sentAt: undefined } });
  });

  it('starts a batch with the Idempotency-Key and only the filters in use', async () => {
    const seen = capture(jsonResponse(successEnvelope(batchPayload()), { status: 201 }));

    const batch = await client().startBatch({ messageCode: 'kit_reminder', limit: 50, sent: 'not_sent', idempotencyKey: 'key-1' });

    expect(seen.url).toBe('http://example.test/api/v1/admin/bulk_sms');
    expect((seen.init?.headers as Record<string, string>)['Idempotency-Key']).toBe('key-1');
    expect(JSON.parse(String(seen.init?.body))).toEqual({ bulk_sms: { message_code: 'kit_reminder', workflow_stage_code: null, limit: 50 } });
    expect(batch).toMatchObject({ messageName: 'Kit reminder', workflowStageCode: null, counts: { pending: 2, sent: 0, failed: 0, skipped: 0 }, sendIntervalSeconds: 3 });
  });

  it('reads one batch with its items', async () => {
    capture(
      jsonResponse(
        successEnvelope(
          batchPayload({
            items: [
              { id: 'd1', candidate: { id: 'c1', full_name: 'Ahmed Khan', mobile_number_masked: '+92300*****12' }, status: 'failed', error_code: 'invalid_recipient', locale: 'en', sent_at: null },
            ],
          })
        )
      )
    );

    const batch = await client().getBatch('batch-1');

    expect(batch.items).toEqual([
      { id: 'd1', candidate: { id: 'c1', fullName: 'Ahmed Khan', mobileNumberMasked: '+92300*****12' }, status: 'failed', errorCode: 'invalid_recipient', locale: 'en', sentAt: undefined },
    ]);
  });

  it('maps "nothing to send" and a forbidden reply', async () => {
    capture(jsonResponse({ errors: [{ code: 'bulk_sms_nothing_to_send', message: 'No one left.' }] }, { status: 422 }));
    await expect(client().startBatch({ messageCode: 'registered', limit: 5, idempotencyKey: 'k' })).rejects.toEqual(
      expect.objectContaining({ code: 'NOTHING_TO_SEND', message: 'No one left.' })
    );

    capture(jsonResponse({ errors: [{ code: 'forbidden', message: 'Not allowed.' }] }, { status: 403 }));
    await expect(client().listBatches()).rejects.toEqual(expect.objectContaining({ code: 'FORBIDDEN' }));
  });

  it('passes session, network and offline failures through', () => {
    expect(toBulkSmsError({ code: 'SESSION_EXPIRED' })).toEqual({ code: 'SESSION_EXPIRED' });
    expect(toBulkSmsError({ code: 'OFFLINE', status: 0 })).toEqual({ code: 'OFFLINE' });
    expect(toBulkSmsError(null)).toEqual({ code: 'UNKNOWN' });
  });
});
