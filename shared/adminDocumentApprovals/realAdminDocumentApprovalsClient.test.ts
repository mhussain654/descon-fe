// Framework-agnostic: runs under both web's Vitest and mobile's Jest.
import type { ApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { approvalSkipReasonKey } from './labels';
import { createAdminDocumentApprovalsClient, readyCandidatesQuery } from './realAdminDocumentApprovalsClient';

function setup(answer: unknown, meta?: Record<string, unknown>) {
  const calls: { method: string; path: string; body?: unknown; headers: Record<string, string> }[] = [];
  const record = (method: string) => async (path: string, ...rest: unknown[]) => {
    const withBody = method === 'post';
    const options = (withBody ? rest[1] : rest[0]) as { headers: Record<string, string> };
    calls.push({ method, path, body: withBody ? rest[0] : undefined, headers: options.headers });
    if (answer instanceof Error) throw answer;
    return method === 'getWithMeta' ? { data: answer, meta } : answer;
  };
  const apiClient = { get: record('get'), post: record('post'), getWithMeta: record('getWithMeta') } as unknown as ApiClient;
  const staffAuthClient = {
    authenticatedDataRequest: (request: (token: string) => Promise<unknown>) => request('token'),
  } as unknown as StaffAuthClient;
  return { client: createAdminDocumentApprovalsClient({ apiClient, staffAuthClient, getLocale: () => 'ur' }), calls };
}

const BATCH = {
  id: 'b-1',
  status: 'running',
  candidate_count: 2,
  approved_count: 1,
  skipped_count: 1,
  processed_count: 2,
  items: [
    { candidate: { id: 'c-1', full_name: 'Ahmed' }, status: 'approved', skip_reason: null, stage: { code: 'medical_appointment', name: 'Medical appointment' } },
    { candidate: { id: 'c-2', full_name: 'Bilal' }, status: 'skipped', skip_reason: 'expired_pcc', stage: null },
  ],
};

describe('admin document approvals client', () => {
  it('builds the list query from the filters in use', () => {
    expect(readyCandidatesQuery({ search: ' ali ', countryCode: 'qatar' }, 2, 20)).toBe(
      'search=ali&filter[country_code]=qatar&page[number]=2&page[size]=20'
    );
  });

  it('reads a page of ready candidates and the total', async () => {
    const { client } = setup(
      [
        {
          id: 'c-1',
          full_name: 'Ahmed',
          registration_number: 500123,
          campaign: null,
          country: { code: 'qatar', name: 'Qatar' },
          craft: { code: 'mason', name: 'Mason' },
          current_stage: { code: 'documents_under_review', name: 'Under review' },
          checked_count: 6,
          waiting_count: 5,
          checked_by: [{ id: 's-1', role: 'executive', name: 'Bilal' }],
          ready_at: '2026-12-10T09:00:00Z',
          bank_detail_status: 'something_new',
        },
      ],
      { pagination: { page: 1, total_pages: 3, total_count: 45 } }
    );

    const page = await client.listReady({}, 1, 20);

    expect(page).toMatchObject({ page: 1, totalPages: 3, totalCount: 45 });
    expect(page.candidates[0]).toMatchObject({ fullName: 'Ahmed', campaignName: undefined, checkedCount: 6, bankDetailStatus: 'missing' });
    expect(page.candidates[0].checkedBy[0].name).toBe('Bilal');
  });

  it('asks for the preview with the same filters, and approves exactly the candidates it named', async () => {
    const preview = setup({
      ready_count: 2,
      candidate_count: 2,
      approvable_count: 1,
      candidate_ids: ['c-1', 'c-2'],
      moves: [{ country: { code: 'qatar', name: 'Qatar' }, to_stage: { code: 'medical_appointment', name: 'Medical appointment' }, moves: true, candidate_count: 1 }],
      skipped: [{ reason: 'bank_details_missing', count: 1 }],
      form: { fields: [{ name: 'medical_center', type: 'string', required: false, default: 'City Clinic' }] },
    });
    const answer = await preview.client.preview({ craftCode: 'mason' });
    expect(preview.calls[0]).toMatchObject({ path: '/admin/document_approvals/preview', body: { document_approval: { filter: { craft_code: 'mason' } } } });
    expect(answer.moves[0]).toMatchObject({ moves: true, candidateCount: 1, toStage: { name: 'Medical appointment' } });
    expect(answer.fields[0].name).toBe('medical_center');

    const approve = setup(BATCH);
    const batch = await approve.client.approve({ candidateIds: answer.candidateIds, evidence: { medical_center: 'City Clinic' } }, 'key-1');
    expect(approve.calls[0]).toMatchObject({
      path: '/admin/document_approvals',
      body: { document_approval: { candidate_ids: ['c-1', 'c-2'], evidence: { medical_center: 'City Clinic' } } },
      headers: { 'Idempotency-Key': 'key-1', 'X-Locale': 'ur' },
    });
    expect(batch.items[1]).toEqual({ candidate: { id: 'c-2', fullName: 'Bilal' }, status: 'skipped', skipReason: 'expired_pcc', stage: undefined });
  });

  it('has a label for a skip reason it does not know', () => {
    expect(approvalSkipReasonKey('expired_pcc')).toBe('adminDocumentApprovalSkipExpiredPcc');
    expect(approvalSkipReasonKey('brand_new')).toBe('adminDocumentApprovalSkipOther');
  });
});
