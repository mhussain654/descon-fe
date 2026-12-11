// Framework-agnostic: runs under both web's Vitest and mobile's Jest.
import type { ApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { createAdminDocumentDownloadsClient, filterQuery, toDocumentDownload, toDocumentDownloadsError } from './realAdminDocumentDownloadsClient';

const DOWNLOAD = {
  id: 'd-1',
  status: 'building',
  document_set: 'verified',
  filter_codes: ['craft_code'],
  requested_by: { id: 'u-1', role: 'developer', name: 'Adil' },
  candidate_count: 20,
  processed_count: 5,
  file_count: 30,
  byte_size: null,
  estimated_byte_size: 1000,
  created_at: '2026-12-08T09:00:00Z',
  completed_at: null,
  expires_at: null,
};

function setup(answer: unknown, meta?: Record<string, unknown>) {
  const calls: { method: string; path: string; body?: unknown; options?: { headers: Record<string, string>; timeoutMs?: number } }[] = [];
  const record = (method: string) => async (path: string, ...rest: unknown[]) => {
    const withBody = method === 'post';
    const options = (withBody ? rest[1] : rest[0]) as { headers: Record<string, string>; timeoutMs?: number };
    calls.push({ method, path, body: withBody ? rest[0] : undefined, options });
    return method === 'getWithMeta' ? { data: answer, meta } : answer;
  };
  const apiClient = {
    get: record('get'),
    post: record('post'),
    del: record('del'),
    getWithMeta: record('getWithMeta'),
    getBinaryFile: record('getBinaryFile'),
  } as unknown as ApiClient;
  const staffAuthClient = {
    authenticatedDataRequest: (request: (token: string) => Promise<unknown>) => request('token'),
  } as unknown as StaffAuthClient;
  return { client: createAdminDocumentDownloadsClient({ apiClient, staffAuthClient, getLocale: () => 'ur' }), calls };
}

describe('admin document downloads client', () => {
  it('lists candidates with their document sizes and the totals', async () => {
    const { client, calls } = setup(
      [
        {
          id: 'c-1',
          full_name: 'Ahmed Khan',
          cnic: '35202-1234567-1',
          registration_number: 500123,
          status_code: 'verified',
          country: { code: 'qatar', name: 'Qatar' },
          craft: null,
          documents: { all: { file_count: 6, byte_size: 900 }, verified: { file_count: 4, byte_size: 600 } },
        },
      ],
      {
        pagination: { page: 2, total_pages: 3 },
        totals: {
          candidate_count: 120,
          all: { candidate_count: 80, file_count: 700, byte_size: 9000 },
          verified: { candidate_count: 60, file_count: 500, byte_size: 7000 },
        },
        limits: { max_candidates: 200, max_parts: 10, seconds_per_file: 0.5, bytes_per_second: 2097152, kept_for_hours: 48 },
        document_types: [{ code: 'passport', name: 'Passport' }, { code: 'pcc', name: 'PCC' }],
      }
    );

    const page = await client.listCandidates(
      { search: ' Ahmed ', craftCode: 'mason', documentStatus: 'pending', documentTypeCodes: ['passport', 'pcc'] },
      2
    );

    expect(calls[0].path).toBe(
      '/admin/document_downloads/candidates?search=Ahmed&filter[craft_code]=mason&filter[document_status]=pending' +
        '&document_type_codes[]=passport&document_type_codes[]=pcc&page[number]=2&page[size]=50'
    );
    expect(calls[0].options?.headers).toEqual({ Authorization: 'Bearer token', 'X-Locale': 'ur' });
    expect(page).toEqual({
      candidates: [
        {
          id: 'c-1',
          fullName: 'Ahmed Khan',
          cnic: '35202-1234567-1',
          registrationNumber: '500123',
          stageCode: 'verified',
          country: { code: 'qatar', name: 'Qatar' },
          craft: undefined,
          documents: { all: { fileCount: 6, byteSize: 900 }, verified: { fileCount: 4, byteSize: 600 } },
        },
      ],
      page: 2,
      totalPages: 3,
      totals: {
        candidateCount: 120,
        all: { candidateCount: 80, fileCount: 700, byteSize: 9000 },
        verified: { candidateCount: 60, fileCount: 500, byteSize: 7000 },
      },
      limits: { maxCandidates: 200, maxParts: 10, secondsPerFile: 0.5, bytesPerSecond: 2097152, keptForHours: 48 },
      documentTypes: [
        { code: 'passport', name: 'Passport' },
        { code: 'pcc', name: 'PCC' },
      ],
    });
  });

  it('builds the filter query from the chosen filters only', () => {
    expect(filterQuery({})).toEqual([]);
    expect(filterQuery({ search: 'a&b', stageCode: 'verified', countryCode: 'qatar' })).toEqual([
      'search=a%26b',
      'filter[status]=verified',
      'filter[country_code]=qatar',
    ]);
  });

  it('reads the history page', async () => {
    const { client, calls } = setup([DOWNLOAD], { pagination: { page: 1, total_pages: 4 } });

    expect(await client.list(1)).toEqual({ downloads: [toDocumentDownload(DOWNLOAD)], page: 1, totalPages: 4 });
    expect(calls[0].path).toBe('/admin/document_downloads?page[number]=1&page[size]=20');
    expect(toDocumentDownload(DOWNLOAD)).toMatchObject({
      status: 'building',
      documentSet: 'verified',
      candidateSet: 'with_documents',
      partNumber: 1,
      partCount: 1,
      requestedBy: { id: 'u-1', role: 'developer', name: 'Adil' },
      byteSize: undefined,
      expiresAt: undefined,
      documentTypes: [],
    });
    expect(toDocumentDownload({ ...DOWNLOAD, document_types: [{ code: 'gamca_medical', name: 'Gamca medical' }] }).documentTypes).toEqual([
      { code: 'gamca_medical', name: 'Gamca medical' },
    ]);
    expect(toDocumentDownload({ ...DOWNLOAD, status: 'unheard_of', document_set: 'odd' })).toMatchObject({ status: 'failed', documentSet: 'all' });
    expect(toDocumentDownload(DOWNLOAD).groupId).toBe('d-1');
    expect(toDocumentDownload({ ...DOWNLOAD, candidate_set: 'everyone', group_id: 'g-1', part_number: 2, part_count: 3 })).toMatchObject({
      candidateSet: 'everyone',
      groupId: 'g-1',
      partNumber: 2,
      partCount: 3,
    });
  });

  it('asks for a ZIP of ticked candidates with its Idempotency-Key, getting each part back', async () => {
    const { client, calls } = setup([
      { ...DOWNLOAD, status: 'queued', part_number: 1, part_count: 2 },
      { ...DOWNLOAD, id: 'd-2', status: 'queued', part_number: 2, part_count: 2 },
    ]);

    const created = await client.create({
      documentSet: 'all',
      candidateSet: 'everyone',
      candidateIds: ['c-1', 'c-2'],
      filters: { craftCode: 'mason' },
      idempotencyKey: 'key-1',
    });

    expect(created.map((part) => [part.id, part.partNumber, part.partCount])).toEqual([
      ['d-1', 1, 2],
      ['d-2', 2, 2],
    ]);
    expect(calls[0]).toMatchObject({
      method: 'post',
      path: '/admin/document_downloads',
      body: { document_download: { document_set: 'all', candidate_set: 'everyone', candidate_ids: ['c-1', 'c-2'], filter: { craft_code: 'mason' } } },
      options: { headers: { Authorization: 'Bearer token', 'X-Locale': 'ur', 'Idempotency-Key': 'key-1' } },
    });
  });

  it('asks for a ZIP of everyone the filters match', async () => {
    const { client, calls } = setup([DOWNLOAD]);

    await client.create({
      documentSet: 'verified',
      candidateSet: 'with_documents',
      filters: {
        search: ' 35202 ',
        stageCode: 'verified',
        countryCode: 'qatar',
        craftCode: 'mason',
        documentStatus: 'verified',
        documentTypeCodes: ['passport', 'signature'],
      },
      idempotencyKey: 'key-2',
    });
    await client.create({ documentSet: 'all', candidateSet: 'with_documents', filters: { search: '  ', documentTypeCodes: [] }, idempotencyKey: 'key-3' });

    expect(calls.map((call) => call.body)).toEqual([
      {
        document_download: {
          document_set: 'verified',
          candidate_set: 'with_documents',
          document_type_codes: ['passport', 'signature'],
          search: '35202',
          filter: { status: 'verified', country_code: 'qatar', craft_code: 'mason', document_status: 'verified' },
        },
      },
      { document_download: { document_set: 'all', candidate_set: 'with_documents' } },
    ]);
  });

  it('asks again for a failed or expired ZIP, with its own Idempotency-Key', async () => {
    const { client, calls } = setup(DOWNLOAD);

    const again = await client.retry('d 1', 'key-9');

    expect(again.id).toBe(DOWNLOAD.id);
    expect(calls[0]).toMatchObject({
      method: 'post',
      path: '/admin/document_downloads/d%201/retry',
      body: undefined,
      options: { headers: { Authorization: 'Bearer token', 'Idempotency-Key': 'key-9' } },
    });
  });

  it('deletes a ready ZIP now', async () => {
    const { client, calls } = setup({ ...DOWNLOAD, status: 'deleted' });

    const deleted = await client.remove('d 1');

    expect(deleted.status).toBe('deleted');
    expect(calls[0]).toMatchObject({ method: 'del', path: '/admin/document_downloads/d%201', options: { headers: { Authorization: 'Bearer token' } } });
  });

  it('gets a short-lived link and one candidate archive', async () => {
    const { client, calls } = setup({ url: '/rails/active_storage/blobs/proxy/x/a.zip', expires_at: '2026-12-08T09:05:00Z' });
    expect(await client.access('d 1')).toEqual({ url: '/rails/active_storage/blobs/proxy/x/a.zip', expiresAt: '2026-12-08T09:05:00Z' });
    expect(calls[0]).toMatchObject({ method: 'post', path: '/admin/document_downloads/d%201/access', body: undefined });

    const blob = { size: 3 };
    const archive = setup({ blob, filename: null });
    expect(await archive.client.candidateArchive('c-1')).toEqual({ blob, filename: 'documents.zip' });
    expect(archive.calls[0]).toMatchObject({ path: '/admin/candidates/c-1/document_archive', options: { timeoutMs: 120_000 } });
  });

  it('turns failures into page errors', async () => {
    expect(toDocumentDownloadsError({ code: 'HTTP_ERROR', status: 422, message: 'Too many.' })).toEqual({ code: 'VALIDATION_FAILED', message: 'Too many.' });
    expect(toDocumentDownloadsError({ code: 'HTTP_ERROR', status: 403, message: 'No.' })).toEqual({ code: 'FORBIDDEN', message: 'No.' });
    expect(toDocumentDownloadsError({ code: 'HTTP_ERROR', status: 403, serverCode: 'inactive_account' }).code).toBe('INACTIVE_ACCOUNT');
    expect(toDocumentDownloadsError({ code: 'HTTP_ERROR', status: 409, message: 'Reused.' }).code).toBe('IDEMPOTENCY_CONFLICT');
    expect(toDocumentDownloadsError({ code: 'HTTP_ERROR', status: 503 })).toEqual({ code: 'SERVER_ERROR' });
    expect(toDocumentDownloadsError({ code: 'TIMEOUT', status: 0 })).toEqual({ code: 'NETWORK_ERROR' });
    expect(toDocumentDownloadsError({ code: 'SESSION_EXPIRED' })).toEqual({ code: 'SESSION_EXPIRED' });
    expect(toDocumentDownloadsError('boom')).toEqual({ code: 'UNKNOWN' });

    const { client } = setup(null);
    await expect(client.get('d-1')).rejects.toEqual({ code: 'UNKNOWN' });
  });
});
