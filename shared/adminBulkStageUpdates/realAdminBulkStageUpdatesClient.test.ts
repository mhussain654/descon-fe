// Framework-agnostic: runs under both web's Vitest and mobile's Jest.
import type { ApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { bulkReasonLabelKey, bulkValueLabel } from './labels';
import { candidatesQuery, createAdminBulkStageUpdatesClient, toBulkStageUpdate } from './realAdminBulkStageUpdatesClient';

function setup(answer: unknown, meta?: Record<string, unknown>) {
  const calls: { method: string; path: string; body?: unknown; headers: Record<string, string> }[] = [];
  const record = (method: string) => async (path: string, ...rest: unknown[]) => {
    const withBody = method === 'post';
    const options = (withBody ? rest[1] : rest[0]) as { headers: Record<string, string> };
    calls.push({ method, path, body: withBody ? rest[0] : undefined, headers: options.headers });
    return method === 'getWithMeta' ? { data: answer, meta } : answer;
  };
  const apiClient = { get: record('get'), post: record('post'), getWithMeta: record('getWithMeta') } as unknown as ApiClient;
  const staffAuthClient = {
    authenticatedDataRequest: (request: (token: string) => Promise<unknown>) => request('token'),
  } as unknown as StaffAuthClient;
  return { client: createAdminBulkStageUpdatesClient({ apiClient, staffAuthClient, getLocale: () => 'ur' }), calls };
}

const BATCH = {
  id: 'b-1',
  status: 'running',
  created_by: { id: 'u-1', role: 'developer', name: 'Adil' },
  from_stage: { code: 'medical_appointment', name: 'Medical appointment' },
  to_stage: { code: 'medical_fit', name: 'Medically fit' },
  evidence: { medical_outcome_code: 'fit' },
  note: null,
  candidate_count: 2,
  moved_count: 1,
  skipped_count: 0,
  processed_count: 1,
  created_at: '2026-12-11T09:00:00Z',
  completed_at: null,
  items: [
    { candidate: { id: 'c-1', full_name: 'Ahmed', cnic: '35202-1234567-1', registration_number: 500123 }, status: 'moved', skip_reason: null, processed_at: '2026-12-11T09:00:05Z' },
  ],
};

describe('admin bulk stage updates client', () => {
  it('asks only for the stages until a stage is picked, and a page of 100 once the next stage is', () => {
    expect(candidatesQuery({ toStageCode: 'medical_fit', craftCode: 'mason' }, 2)).toBe('filter[craft_code]=mason');
    expect(candidatesQuery({ stageCode: 'medical_appointment', search: ' ali ' }, 1)).toBe('stage_code=medical_appointment&search=ali');
    expect(candidatesQuery({ stageCode: 'medical_appointment', toStageCode: 'medical_fit' }, 2)).toBe(
      'stage_code=medical_appointment&to_stage_code=medical_fit&page[number]=2&page[size]=100'
    );
  });

  it('reads a page of candidates with the totals, next stages and form', async () => {
    const { client, calls } = setup(
      [
        {
          id: 'c-1',
          full_name: 'Ahmed Khan',
          cnic: '35202-1234567-1',
          mobile_number: '03001234567',
          passport_number: null,
          registration_number: 500123,
          current_stage: { code: 'medical_appointment', name: 'Medical appointment' },
          craft: null,
          onboarding_fee: { amount: '20000.00', voucher_amount: '20060.00', own_fee: true },
          movable: false,
          hold_reason: 'medical_fit_required',
        },
      ],
      {
        pagination: { page: 1, total_pages: 3 },
        from_stage: { code: 'medical_appointment', name: 'Medical appointment' },
        next_stages: [{ code: 'medical_fit', name: 'Medically fit', action_type: 'medical_outcome', count: 250 }],
        to_stage: { code: 'medical_fit', name: 'Medically fit' },
        totals: { candidate_count: 250, movable_count: 249, held_count: 1 },
        form: { fields: [{ name: 'medical_outcome_code', type: 'enum', required: true, values: ['fit', 'unfit'], default: 'fit' }, { name: 'x', type: 'weird' }] },
        limits: { max_candidates: 100 },
      }
    );

    const page = await client.listCandidates({ stageCode: 'medical_appointment', toStageCode: 'medical_fit' }, 1);

    expect(calls[0].path).toBe('/admin/bulk_stage_updates/candidates?stage_code=medical_appointment&to_stage_code=medical_fit&page[number]=1&page[size]=100');
    expect(calls[0].headers).toEqual({ Authorization: 'Bearer token', 'X-Locale': 'ur' });
    expect(page.candidates[0]).toEqual({
      id: 'c-1',
      fullName: 'Ahmed Khan',
      cnic: '35202-1234567-1',
      mobileNumber: '03001234567',
      passportNumber: undefined,
      registrationNumber: '500123',
      currentStage: { code: 'medical_appointment', name: 'Medical appointment' },
      craft: undefined,
      onboardingFee: { amount: '20000.00', voucherAmount: '20060.00', ownFee: true },
      movable: false,
      holdReason: 'medical_fit_required',
    });
    expect(page).toMatchObject({
      totalPages: 3,
      nextStages: [{ code: 'medical_fit', name: 'Medically fit', actionType: 'medical_outcome', count: 250 }],
      totals: { candidateCount: 250, movableCount: 249, heldCount: 1 },
      fields: [
        { name: 'medical_outcome_code', type: 'enum', required: true, values: ['fit', 'unfit'], defaultValue: 'fit' },
        { name: 'x', type: 'unknown', required: false, values: [] },
      ],
      maxCandidates: 100,
    });
  });

  it('previews and moves the choice, the move with its Idempotency-Key', async () => {
    const choice = { fromStageCode: 'medical_appointment', toStageCode: 'medical_fit', candidateIds: ['c-1'], evidence: { medical_outcome_code: 'fit' }, note: '  ' };
    const body = { bulk_stage_update: { from_stage_code: 'medical_appointment', to_stage_code: 'medical_fit', candidate_ids: ['c-1'], evidence: { medical_outcome_code: 'fit' } } };
    const preview = setup({
      from_stage: BATCH.from_stage,
      to_stage: { ...BATCH.to_stage, action_type: 'medical_outcome' },
      evidence: { medical_outcome_code: 'fit' },
      candidate_count: 1,
      movable_count: 1,
      skipped: [],
      stays_at_stage: false,
      then_moves_to: [{ code: 'fee_pending', name: 'Fee pending' }],
      fee_voucher: { candidate_count: 1, not_ready_count: 2, fee_amount: '26800.00', kuickpay_fee: '60.00', voucher_amount: '26860.00', own_fee_candidates: [{ id: 'c-1', full_name: 'Ahmed', voucher_amount: '20060.00' }] },
    });

    const result = await preview.client.preview(choice);

    expect(preview.calls[0]).toMatchObject({ method: 'post', path: '/admin/bulk_stage_updates/preview', body });
    expect(result.thenMovesTo).toEqual([{ code: 'fee_pending', name: 'Fee pending' }]);
    expect(result.feeVoucher).toMatchObject({ candidateCount: 1, notReadyCount: 2 });
    expect(result.feeVoucher?.ownFeeCandidates).toEqual([{ id: 'c-1', fullName: 'Ahmed', voucherAmount: '20060.00' }]);

    const create = setup(BATCH);
    await create.client.create({ ...choice, note: 'Batch 7' }, 'key-1');
    expect(create.calls[0]).toMatchObject({ path: '/admin/bulk_stage_updates', body: { bulk_stage_update: { ...body.bulk_stage_update, note: 'Batch 7' } } });
    expect(create.calls[0].headers['Idempotency-Key']).toBe('key-1');
  });

  it('reads the history and one move', async () => {
    const history = setup([BATCH], { pagination: { page: 2, total_pages: 4 } });
    expect(await history.client.list(2)).toMatchObject({ page: 2, totalPages: 4, updates: [{ id: 'b-1', status: 'running' }] });
    expect(history.calls[0].path).toBe('/admin/bulk_stage_updates?page[number]=2&page[size]=20');

    const one = setup(BATCH);
    expect((await one.client.get('b 1')).items).toEqual([
      { candidate: { id: 'c-1', fullName: 'Ahmed', cnic: '35202-1234567-1', registrationNumber: '500123' }, status: 'moved', skipReason: undefined, processedAt: '2026-12-11T09:00:05Z' },
    ]);
    expect(one.calls[0].path).toBe('/admin/bulk_stage_updates/b%201');
  });

  it('maps an unknown status safely and the move without items', () => {
    expect(toBulkStageUpdate({ ...BATCH, status: 'odd', items: undefined, created_by: null })).toMatchObject({ status: 'queued', items: undefined, createdBy: undefined });
  });

  it('turns API failures into the shared error codes', async () => {
    const apiClient = { getWithMeta: async () => Promise.reject({ code: 'HTTP_ERROR', status: 403, message: 'No' }) } as unknown as ApiClient;
    const staffAuthClient = { authenticatedDataRequest: (request: (token: string) => Promise<unknown>) => request('t') } as unknown as StaffAuthClient;
    const client = createAdminBulkStageUpdatesClient({ apiClient, staffAuthClient, getLocale: () => 'en' });

    await expect(client.list(1)).rejects.toEqual({ code: 'FORBIDDEN', message: 'No' });
  });

  it('labels reasons and values, with a fallback for codes it does not know', () => {
    expect(bulkReasonLabelKey('flight_not_departed')).toBe('adminBulkStageReasonFlightNotDeparted');
    expect(bulkReasonLabelKey('something_new')).toBe('adminBulkStageReasonOther');
    expect(bulkValueLabel('fit', (key) => key)).toBe('adminWorkflowMedicalFitOption');
    expect(bulkValueLabel('2026-12-11', (key) => key)).toBe('2026-12-11');
  });
});
