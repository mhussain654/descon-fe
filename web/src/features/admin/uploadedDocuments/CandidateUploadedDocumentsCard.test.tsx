import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminBankDetail } from '../../../../../shared/adminBankDetails/types';
import { adminBankDetailsClient } from '../../../lib/admin-bank-details-client';
import { adminUploadedDocumentsClient } from '../../../lib/admin-uploaded-documents-client';
import { ADMIN, renderWithStaff, signInAs } from '../bulkCalls/components/bulkCallTestSupport';
import { CandidateUploadedDocumentsCard } from './CandidateUploadedDocumentsCard';

vi.mock('../../../lib/admin-uploaded-documents-client', () => ({
  adminUploadedDocumentsClient: { listUploadedDocuments: vi.fn(), openFile: vi.fn() },
}));

vi.mock('../../../lib/admin-bank-details-client', () => ({
  adminBankDetailsClient: { get: vi.fn(), requestProofAccess: vi.fn() },
}));

async function renderCard(permissions: string[] = ['view_uploaded_documents', 'manage_payments']) {
  renderWithStaff(await signInAs(ADMIN, permissions), <CandidateUploadedDocumentsCard candidateId="cand-1" />);
}

const bankDetail: AdminBankDetail = {
  id: 'bank-1',
  status: 'submitted',
  accountTitle: 'Muhammad Mumtaz Khan',
  accountNumber: 'PK36SCBL0000001123456702',
  bankName: 'Standard Chartered',
  proof: { fileName: 'cheque.jpg', contentType: 'image/jpeg', fileSize: 4096 },
  submittedAt: '2026-12-03T09:00:00Z',
};

const passport = {
  id: 'doc-1', documentType: { code: 'passport', name: 'Passport' }, status: 'uploaded', submitted: false, uploadedAt: null,
  files: [{ id: 'file-1', sideCode: 'page_1', originalFilename: 'passport-page-1.jpg', contentType: 'image/jpeg', byteSize: 2048 }],
};
const cnic = { ...passport, id: 'doc-2', documentType: { code: 'cnic', name: 'CNIC' }, status: 'under_verification', submitted: true, files: [] };

describe('CandidateUploadedDocumentsCard', () => {
  afterEach(() => {
    vi.mocked(adminBankDetailsClient.get).mockReset();
    vi.mocked(adminBankDetailsClient.requestProofAccess).mockReset();
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockReset();
    vi.mocked(adminUploadedDocumentsClient.openFile).mockReset();
  });

  it('lists uploaded documents, saying which are not submitted yet, with no approve or reject', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValue([passport, cnic]);
    vi.mocked(adminBankDetailsClient.get).mockResolvedValue(null);

    await renderCard();

    expect(await screen.findByText('Passport')).toBeInTheDocument();
    expect(screen.getByText('Not submitted yet')).toBeInTheDocument();
    expect(screen.getByText('Submitted')).toBeInTheDocument();
    expect(screen.getByText('Under verification')).toBeInTheDocument();
    expect(screen.getByText(/passport-page-1\.jpg/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /approve|verify|reject/i })).toBeNull();
  });

  it('opens a file through a short-lived link', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValue([passport]);
    vi.mocked(adminBankDetailsClient.get).mockResolvedValue(null);
    vi.mocked(adminUploadedDocumentsClient.openFile).mockResolvedValue({ url: '', expiresAt: '2026-11-26T09:05:00Z' });

    await renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'View passport-page-1.jpg' }));

    await waitFor(() => expect(adminUploadedDocumentsClient.openFile).toHaveBeenCalledWith('cand-1', 'doc-1', 'file-1'));
  });

  it('says when nothing is uploaded yet', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValue([]);
    vi.mocked(adminBankDetailsClient.get).mockResolvedValue(null);

    await renderCard();

    expect(await screen.findByText('The candidate has not uploaded any documents yet.')).toBeInTheDocument();
  });

  it('lists the bank account proof with its review status, without the account number', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValue([passport]);
    vi.mocked(adminBankDetailsClient.get).mockResolvedValue(bankDetail);

    await renderCard();

    expect(await screen.findByText('Bank account proof')).toBeInTheDocument();
    expect(screen.getByText(/cheque\.jpg/)).toBeInTheDocument();
    expect(screen.getAllByText('Submitted')).toHaveLength(1);
    expect(screen.getAllByText('Under verification')).toHaveLength(1);
    expect(screen.queryByText(/PK36/)).not.toBeInTheDocument();
    expect(screen.queryByText('Muhammad Mumtaz Khan')).not.toBeInTheDocument();
  });

  it('lists the bank proof even when no checklist document is uploaded', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValue([]);
    vi.mocked(adminBankDetailsClient.get).mockResolvedValue({ ...bankDetail, status: 'verified' });

    await renderCard();

    expect(await screen.findByText('Bank account proof')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(screen.queryByText('The candidate has not uploaded any documents yet.')).not.toBeInTheDocument();
  });

  it('opens the bank proof through its short-lived link', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValue([]);
    vi.mocked(adminBankDetailsClient.get).mockResolvedValue(bankDetail);
    vi.mocked(adminBankDetailsClient.requestProofAccess).mockResolvedValue({ url: '', expiresAt: '2026-12-03T09:05:00Z' });

    await renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'View cheque.jpg' }));

    await waitFor(() => expect(adminBankDetailsClient.requestProofAccess).toHaveBeenCalledWith('cand-1'));
  });

  it('leaves the bank proof out for staff who cannot see bank details', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValue([passport]);

    await renderCard(['view_uploaded_documents']);

    expect(await screen.findByText('Passport')).toBeInTheDocument();
    expect(screen.queryByText('Bank account proof')).not.toBeInTheDocument();
    expect(adminBankDetailsClient.get).not.toHaveBeenCalled();
  });

  it('says when the bank details could not be loaded', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValue([passport]);
    vi.mocked(adminBankDetailsClient.get).mockRejectedValue({ code: 'SERVER_ERROR', message: 'Bank details are unavailable.' });

    await renderCard();

    expect(await screen.findByText('Bank details are unavailable.')).toBeInTheDocument();
    expect(screen.getByText('Passport')).toBeInTheDocument();
  });
});
