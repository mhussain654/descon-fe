import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { documentQueries } from '../../../../../../shared/queryKeys/documentQueries';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockStaffAuthClient, MOCK_STAFF_ACCOUNTS, MOCK_STAFF_PASSWORD } from '../../../../../../shared/auth/staffAuthClient';
import { LanguageProvider } from '../../../../contexts/LanguageContext';
import { StaffAuthProvider } from '../../../../contexts/StaffAuthContext';
import { adminBankDetailsClient } from '../../../../lib/admin-bank-details-client';
import { BankDetailReviewCard } from './BankDetailReviewCard';

vi.mock('../../../../lib/admin-bank-details-client', () => ({
  adminBankDetailsClient: { get: vi.fn(), requestProofAccess: vi.fn(), check: vi.fn(), verify: vi.fn(), reject: vi.fn() },
}));

const FINANCE = MOCK_STAFF_ACCOUNTS.find((account) => account.email === 'finance@descon.com')!;
const HR = MOCK_STAFF_ACCOUNTS.find((account) => account.email === 'hr@descon.com' && !account.locked && !account.suspended)!;

function bankDetail(overrides: Record<string, unknown> = {}) {
  return {
    id: 'bank-1',
    status: 'submitted' as const,
    accountTitle: 'Ahmed Ali',
    accountNumber: 'PK36SCBL0000001123456702',
    bankName: 'Meezan Bank',
    proof: { fileName: 'cheque.pdf', contentType: 'application/pdf', fileSize: 2048 },
    submittedAt: '2026-11-05T07:00:00Z',
    ...overrides,
  };
}

let lastQueryClient: QueryClient;

async function renderCard(account: { email: string }, twoStep?: { permissions: string[] }) {
  const mockClient = createMockStaffAuthClient({ delayMs: 0 });
  const client = twoStep
    ? {
        ...mockClient,
        restoreSession: async () => {
          const session = await mockClient.restoreSession();
          return session ? { ...session, documentApprovalEnabled: true, permissions: twoStep.permissions } : session;
        },
      }
    : mockClient;
  await client.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  lastQueryClient = queryClient;
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <StaffAuthProvider client={client}>
          <BankDetailReviewCard candidateId="candidate-1" />
        </StaffAuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

describe('BankDetailReviewCard', () => {
  afterEach(() => {
    Object.values(adminBankDetailsClient).forEach((fn) => vi.mocked(fn).mockReset());
    sessionStorage.clear();
  });

  it('shows the bank details awaiting review with Preview, Verify and Reject to staff who manage payments', async () => {
    vi.mocked(adminBankDetailsClient.get).mockResolvedValue(bankDetail());
    await renderCard(FINANCE);

    expect(await screen.findByText('PK36SCBL0000001123456702')).toBeInTheDocument();
    expect(screen.getByText('Ahmed Ali')).toBeInTheDocument();
    expect(screen.getByText('Pending review')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verify' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
  });

  it('verifies after confirming', async () => {
    vi.mocked(adminBankDetailsClient.get).mockResolvedValue(bankDetail());
    vi.mocked(adminBankDetailsClient.verify).mockResolvedValue(bankDetail({ status: 'verified', reviewedAt: '2026-11-05T08:00:00Z' }));
    await renderCard(FINANCE);
    const invalidate = vi.spyOn(lastQueryClient, 'invalidateQueries');

    fireEvent.click(await screen.findByRole('button', { name: 'Verify' }));
    await screen.findByText('Verify these bank details?');
    const confirmButtons = screen.getAllByRole('button', { name: 'Verify' });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => expect(adminBankDetailsClient.verify).toHaveBeenCalledWith('candidate-1', expect.stringMatching(/^admin-bank-detail-verified-/)));
    expect(await screen.findByText('Verified')).toBeInTheDocument();
    // The review queue counts the bank details, so its counts refresh.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: documentQueries.staffQueueAll() });
  });

  it('rejects with the reason typed', async () => {
    vi.mocked(adminBankDetailsClient.get).mockResolvedValue(bankDetail());
    vi.mocked(adminBankDetailsClient.reject).mockResolvedValue(
      bankDetail({ status: 'rejected', rejectionReason: 'The IBAN does not match the cheque.' })
    );
    await renderCard(FINANCE);

    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    fireEvent.change(await screen.findByLabelText('Reason'), { target: { value: ' The IBAN does not match the cheque. ' } });
    const rejectButtons = screen.getAllByRole('button', { name: 'Reject' });
    fireEvent.click(rejectButtons[rejectButtons.length - 1]);

    await waitFor(() =>
      expect(adminBankDetailsClient.reject).toHaveBeenCalledWith('candidate-1', 'The IBAN does not match the cheque.', expect.any(String))
    );
    expect(await screen.findByText(/The IBAN does not match the cheque\./)).toBeInTheDocument();
  });

  describe('with two-step approval', () => {
    const REVIEWER = { permissions: ['manage_candidate_documents'] };
    const APPROVER = { permissions: ['manage_candidate_documents', 'approve_candidate_documents'] };
    const marked = { checkedAt: '2026-12-12T09:00:00Z', checkedBy: { id: 's', role: 'executive', name: 'Imran' } };

    it('lets a reviewer who does not approve mark the bank details ready, never verify them', async () => {
      vi.mocked(adminBankDetailsClient.get).mockResolvedValue(bankDetail());
      vi.mocked(adminBankDetailsClient.check).mockResolvedValue(bankDetail(marked));
      await renderCard(HR, REVIEWER);

      fireEvent.click(await screen.findByRole('button', { name: 'Mark ready' }));
      await screen.findByText('Mark these bank details ready for approval?');
      const buttons = screen.getAllByRole('button', { name: 'Mark ready' });
      fireEvent.click(buttons[buttons.length - 1]);

      expect(await screen.findByText('Marked ready by Imran (Executive)')).toBeInTheDocument();
      expect(adminBankDetailsClient.check).toHaveBeenCalledWith('candidate-1', expect.stringMatching(/^admin-bank-detail-checked-/));
      expect(screen.getByText('Ready for approval')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Mark ready' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Verify' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
    });

    it('keeps the confirmation open with the reason when marking ready fails', async () => {
      vi.mocked(adminBankDetailsClient.get).mockResolvedValue(bankDetail());
      vi.mocked(adminBankDetailsClient.check).mockRejectedValue({ code: 'ALREADY_REVIEWED', message: 'Already marked ready.' });
      await renderCard(HR, REVIEWER);

      fireEvent.click(await screen.findByRole('button', { name: 'Mark ready' }));
      await screen.findByText('Mark these bank details ready for approval?');
      const buttons = screen.getAllByRole('button', { name: 'Mark ready' });
      fireEvent.click(buttons[buttons.length - 1]);

      expect(await screen.findByText('Already marked ready.')).toBeInTheDocument();
    });

    it('shows an approver who marked them ready, and lets them verify', async () => {
      vi.mocked(adminBankDetailsClient.get).mockResolvedValue(bankDetail(marked));
      await renderCard(HR, APPROVER);

      expect(await screen.findByText('Marked ready by Imran (Executive)')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Verify' })).toBeInTheDocument();
    });
  });

  it('says when the candidate has not added bank details', async () => {
    vi.mocked(adminBankDetailsClient.get).mockResolvedValue(null);
    await renderCard(FINANCE);

    expect(await screen.findByText('The candidate has not added bank details yet.')).toBeInTheDocument();
  });

  it('tells reviewers without payments access that Finance reviews the bank details, without loading them', async () => {
    await renderCard(HR);

    expect(await screen.findByText(/reviewed by staff with payments access/)).toBeInTheDocument();
    expect(adminBankDetailsClient.get).not.toHaveBeenCalled();
  });
});
