// Framework-agnostic: runs under both web's Vitest and mobile's Jest.
import { createAdminBulkCallsClient } from '../adminBulkCalls/realAdminBulkCallsClient';
import { createAdminBulkSmsClient } from '../adminBulkSms/realAdminBulkSmsClient';
import { createAdminCandidateClient } from '../adminCandidates/realAdminCandidateClient';
import { createAdminDocumentReviewsClient } from '../adminDocumentReviews/realAdminDocumentReviewsClient';
import { createAdminPaymentsClient } from '../adminPayments/realAdminPaymentsClient';

const file = { blob: new Blob(['Name']), filename: undefined as string | undefined };

function options(answer: () => Promise<typeof file> = async () => file) {
  const calls: unknown[][] = [];
  const getBinaryFile = (...args: unknown[]) => {
    calls.push(args);
    return answer();
  };
  const apiClient = { getBinaryFile } as never;
  const staffAuthClient = { authenticatedDataRequest: (request: (token: string) => unknown) => request('token-1') } as never;
  return { options: { apiClient, staffAuthClient, getLocale: () => 'ur' as const }, calls };
}

describe('admin list CSV exports', () => {
  it.each([
    [
      'mobilizations',
      (o: never) => createAdminCandidateClient(o).exportMobilizations({ search: 'Ali', status: 'scheduled' }, 'full_name'),
      '/admin/mobilizations/export?search=Ali&filter%5Bstatus%5D=scheduled&sort=full_name',
    ],
    [
      'payments',
      (o: never) => createAdminPaymentsClient(o).exportPayments({ status: 'paid' }, undefined),
      '/admin/payments/export?filter%5Bstatus%5D=paid',
    ],
    [
      'document-reviews',
      (o: never) => createAdminDocumentReviewsClient(o).exportQueue({ countryCode: 'qatar' }),
      '/admin/document_submissions/export?filter%5Bcountry_code%5D=qatar',
    ],
    [
      'bulk-calls',
      (o: never) => createAdminBulkCallsClient(o).exportCandidates({ voiceId: 'voice-1', called: 'not_called' }),
      '/admin/bulk_calls/export?robocall_voice_id=voice-1&called=not_called',
    ],
    [
      'bulk-sms',
      (o: never) => createAdminBulkSmsClient(o).exportCandidates({ messageCode: 'registered', sent: 'all', sentBefore: '2026-12-01' }),
      '/admin/bulk_sms/export?message_code=registered&sent=all&sent_before=2026-12-01',
    ],
  ])('downloads %s with the filters and no page, naming the file itself', async (name, download, path) => {
    const { options: clientOptions, calls } = options();

    const result = await download(clientOptions as never);

    expect(calls).toEqual([
      [path, { headers: { Authorization: 'Bearer token-1', 'X-Locale': 'ur' }, timeoutMs: 120_000 }],
    ]);
    expect(result.filename).toMatch(new RegExp(`^${name}-\\d{4}-\\d{2}-\\d{2}\\.csv$`));
  });

  it('keeps the API file name when it can be read, and maps a refusal', async () => {
    const named = options(async () => ({ ...file, filename: 'payments-2026-12-04.csv' }));
    await expect(createAdminPaymentsClient(named.options as never).exportPayments({}, undefined))
      .resolves.toMatchObject({ filename: 'payments-2026-12-04.csv' });

    const refused = options(() => Promise.reject({ code: 'HTTP_ERROR', status: 403, message: 'Not allowed' }));
    await expect(createAdminPaymentsClient(refused.options as never).exportPayments({}, undefined))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
