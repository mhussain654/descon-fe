import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../../../../contexts/LanguageContext';
import { adminDocumentApprovalsClient } from '../../../../lib/admin-document-approvals-client';
import { adminDocumentReviewsClient } from '../../../../lib/admin-document-reviews-client';
import { DocumentReviewsWorkspace } from './DocumentReviewsWorkspace';

vi.mock('../../../../lib/admin-document-reviews-client', () => ({ adminDocumentReviewsClient: { getQueue: vi.fn() } }));
vi.mock('../../../../lib/admin-document-approvals-client', () => ({
  adminDocumentApprovalsClient: { listReady: vi.fn(), preview: vi.fn(), approve: vi.fn(), getBatch: vi.fn() },
}));
vi.mock('../../candidates/hooks/useReferenceData', () => ({
  useCountries: () => ({ data: [{ code: 'qatar', name: 'Qatar' }] }),
  useProjects: () => ({ data: [] }),
  useCrafts: () => ({ data: [{ code: 'mason', name: 'Mason' }] }),
}));
const staff = vi.hoisted(() => ({ twoStep: true, permissions: [] as string[], signOut: vi.fn() }));
vi.mock('../../../../contexts/StaffAuthContext', () => ({
  useStaffAuth: () => ({
    session: { staffId: 's', documentApprovalEnabled: staff.twoStep },
    signOut: staff.signOut,
    hasPermission: (permission: string) => staff.permissions.includes(permission),
  }),
}));

const EXECUTIVE = ['manage_candidate_documents'];
const APPROVER = [...EXECUTIVE, 'approve_candidate_documents', 'manage_workflow', 'bulk_approve_candidate_documents'];
const client = vi.mocked(adminDocumentApprovalsClient);

const READY = {
  id: 'c-1',
  fullName: 'Ahmed Ali',
  registrationNumber: '500123',
  campaignName: 'Qatar December',
  country: { code: 'qatar', name: 'Qatar' },
  craft: { code: 'mason', name: 'Mason' },
  currentStage: { code: 'documents_under_review', name: 'Under review' },
  checkedCount: 6,
  waitingCount: 5,
  checkedBy: [{ id: 's-1', role: 'executive', name: 'Bilal' }],
  readyAt: '2026-12-10T09:00:00Z',
  bankDetailStatus: 'submitted' as const,
};
const PREVIEW = {
  readyCount: 5,
  candidateCount: 5,
  approvableCount: 4,
  candidateIds: ['c-1', 'c-2', 'c-3', 'c-4', 'c-5'],
  moves: [
    { country: { code: 'qatar', name: 'Qatar' }, toStage: { code: 'medical_appointment', name: 'Medical Appointment' }, moves: true, candidateCount: 3 },
    { country: { code: 'saudi_arabia', name: 'Saudi Arabia' }, toStage: { code: 'fee_pending', name: 'Fee Pending' }, moves: false, candidateCount: 1 },
  ],
  skipped: [{ reason: 'bank_details_missing', count: 1 }],
  fields: [
    { name: 'medical_center_name', type: 'string' as const, required: true, values: [], defaultValue: 'City Clinic' },
    { name: 'medical_appointment_date', type: 'iso_date' as const, required: true, values: [] },
    { name: 'medical_appointment_time', type: 'time' as const, required: false, values: [] },
  ],
};
const BATCH = { id: 'b-1', status: 'queued' as const, candidateCount: 5, approvedCount: 0, skippedCount: 0, processedCount: 0, items: [] };

function Location() {
  return <output data-testid="location">{useLocation().search}</output>;
}

function renderPage(path = '/admin/document-reviews') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <DocumentReviewsWorkspace />
          <Location />
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

const requestedStatuses = () => vi.mocked(adminDocumentReviewsClient.getQueue).mock.calls.at(-1)?.[0].status;

describe('DocumentReviewsWorkspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    staff.twoStep = true;
    staff.permissions = APPROVER;
    vi.mocked(adminDocumentReviewsClient.getQueue).mockResolvedValue({
      items: [],
      pagination: { page: 1, perPage: 20, totalCount: 0, totalPages: 1 },
    } as never);
    client.listReady.mockResolvedValue({ candidates: [READY], page: 1, totalPages: 1, totalCount: 5 });
    client.preview.mockResolvedValue(PREVIEW as never);
    client.approve.mockResolvedValue(BATCH);
    client.getBatch.mockResolvedValue({
      ...BATCH,
      status: 'completed',
      approvedCount: 4,
      skippedCount: 1,
      processedCount: 5,
      items: [{ candidate: { id: 'c-5', fullName: 'Zahid Iqbal' }, status: 'skipped', skipReason: 'bank_details_missing' }],
    });
  });

  it('is the single list it always was while two-step approval is off', async () => {
    staff.twoStep = false;
    renderPage();
    await waitFor(() => expect(requestedStatuses()).toEqual(['pending_review', 'partially_reviewed']));
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(client.listReady).not.toHaveBeenCalled();
  });

  it('starts on All submitted, then To check and Ready for approval', async () => {
    renderPage();
    await screen.findByRole('tab', { name: 'Ready for approval (5)' });
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['All submitted', 'To check', 'Ready for approval (5)']);
    expect(screen.getByRole('tab', { name: 'All submitted' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(requestedStatuses()).toEqual(['pending_review', 'partially_reviewed']));
  });

  it('lists what nobody marked ready under To check, and keeps Ready for approval from an Executive', async () => {
    staff.permissions = EXECUTIVE;
    renderPage('/admin/document-reviews?tab=ready');
    expect(screen.getByRole('tab', { name: 'All submitted' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'To check' }));
    expect(screen.queryByRole('tab', { name: /Ready for approval/ })).not.toBeInTheDocument();
    await waitFor(() => expect(requestedStatuses()).toEqual(['awaiting_check']));
    expect(client.listReady).not.toHaveBeenCalled();
  });

  it('opens All submitted for a link that filters the list', async () => {
    renderPage('/admin/document-reviews?status=rejected');
    expect(screen.getByRole('tab', { name: 'All submitted' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(requestedStatuses()).toEqual(['rejected']));
  });

  it('shows an approver the ready candidates and links each to their documents', async () => {
    renderPage('/admin/document-reviews?tab=ready');
    expect(await screen.findByRole('tab', { name: 'Ready for approval (5)' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('link', { name: 'Ahmed Ali' })).toHaveAttribute('href', '/admin/candidates/c-1?tab=documents');
    expect(screen.getByText('6 checked, 5 to approve')).toBeInTheDocument();
    expect(screen.getByText('Qatar December')).toBeInTheDocument();
  });

  it('approves everyone the filters show after saying where they go and who is skipped', async () => {
    renderPage('/admin/document-reviews?tab=ready&country=qatar');
    await screen.findByRole('link', { name: 'Ahmed Ali' });
    fireEvent.click(screen.getByRole('button', { name: 'Approve 5 candidates' }));

    const dialog = within(await screen.findByRole('dialog'));
    expect(client.preview).toHaveBeenCalledWith({ search: undefined, countryCode: 'qatar', craftCode: undefined });
    expect(dialog.getByText('Are you sure you want to approve 4 candidates?')).toBeInTheDocument();
    expect(dialog.getByText('3 candidates of Qatar will move to Medical Appointment')).toBeInTheDocument();
    expect(dialog.getByText('1 candidate of Saudi Arabia will stay at Fee Pending')).toBeInTheDocument();
    expect(dialog.getByText('1 will be skipped because their bank details are missing')).toBeInTheDocument();
    // Every appointment detail is required: nothing is sent until the date is filled in too.
    fireEvent.click(dialog.getByRole('button', { name: 'Approve 4' }));
    expect(await dialog.findByText('Choose the appointment date.')).toBeInTheDocument();
    expect(client.approve).not.toHaveBeenCalled();
    fireEvent.change(dialog.getByLabelText('Date'), { target: { value: '2026-12-20' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Approve 4' }));

    await waitFor(() =>
      expect(client.approve).toHaveBeenCalledWith(
        { candidateIds: PREVIEW.candidateIds, evidence: { medical_center_name: 'City Clinic', medical_appointment_date: '2026-12-20' } },
        expect.stringContaining('admin-document-approval-')
      )
    );
    expect(await screen.findByText('4 approved, 1 skipped, of 5')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zahid Iqbal' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('batch=b-1');
  });

  it('cancels without approving anyone', async () => {
    renderPage('/admin/document-reviews?tab=ready');
    await screen.findByRole('link', { name: 'Ahmed Ali' });
    fireEvent.click(screen.getByRole('button', { name: 'Approve 5 candidates' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(client.approve).not.toHaveBeenCalled();
  });

  it('keeps the pop-up open with the reason when approving fails, and retries with the same key', async () => {
    client.preview.mockResolvedValue({ ...PREVIEW, fields: [] } as never);
    client.approve.mockRejectedValueOnce({ code: 'SERVER_ERROR', message: 'Try again shortly.' });
    renderPage('/admin/document-reviews?tab=ready');
    await screen.findByRole('link', { name: 'Ahmed Ali' });
    fireEvent.click(screen.getByRole('button', { name: 'Approve 5 candidates' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve 4' }));
    expect(await screen.findByText('Try again shortly.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve 4' }));
    await waitFor(() => expect(client.approve).toHaveBeenCalledTimes(2));
    expect(client.approve.mock.calls[1][1]).toBe(client.approve.mock.calls[0][1]);
  });

  it('hides Approve all candidates from an approver who may not move stages', async () => {
    staff.permissions = APPROVER.filter((permission) => permission !== 'manage_workflow');
    renderPage('/admin/document-reviews?tab=ready');
    await screen.findByRole('link', { name: 'Ahmed Ali' });
    expect(screen.queryByRole('button', { name: 'Approve 5 candidates' })).not.toBeInTheDocument();
  });

  it('hides Approve N candidates from an approver without Bulk document approval', async () => {
    staff.permissions = APPROVER.filter((permission) => permission !== 'bulk_approve_candidate_documents');
    renderPage('/admin/document-reviews?tab=ready');
    await screen.findByRole('link', { name: 'Ahmed Ali' });
    expect(screen.queryByRole('button', { name: 'Approve 5 candidates' })).not.toBeInTheDocument();
  });

  it('says so when nobody is waiting', async () => {
    client.listReady.mockResolvedValue({ candidates: [], page: 1, totalPages: 1, totalCount: 0 });
    renderPage('/admin/document-reviews?tab=ready');
    expect(await screen.findByText('Nobody is waiting for approval')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve 0 candidates' })).toBeDisabled();
  });

  it('offers a retry when the list does not load', async () => {
    client.listReady.mockRejectedValue({ code: 'SERVER_ERROR', message: 'Down.' });
    renderPage('/admin/document-reviews?tab=ready');
    expect(await screen.findByText('Down.')).toBeInTheDocument();
  });

  it('shows the tabs in Urdu', async () => {
    localStorage.setItem('descon.language', 'ur');
    renderPage();
    expect(await screen.findByRole('tab', { name: /منظوری کے لیے تیار/ })).toBeInTheDocument();
  });
});
