import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminUploadedDocumentsClient } from '../../../lib/admin-uploaded-documents-client';
import { ADMIN, renderWithStaff, signInAs } from '../bulkCalls/components/bulkCallTestSupport';
import { CandidateUploadedDocumentsCard } from './CandidateUploadedDocumentsCard';

vi.mock('../../../lib/admin-uploaded-documents-client', () => ({
  adminUploadedDocumentsClient: { listUploadedDocuments: vi.fn(), openFile: vi.fn() },
}));

const TITLE = 'Uploaded, not submitted yet';

async function renderCard() {
  renderWithStaff(await signInAs(ADMIN, ['view_uploaded_documents']), <CandidateUploadedDocumentsCard candidateId="cand-1" />);
}

const passport = {
  id: 'doc-1', documentType: { code: 'passport', name: 'Passport' }, status: 'uploaded', submitted: false, uploadedAt: null,
  files: [{ id: 'file-1', sideCode: 'page_1', originalFilename: 'passport-page-1.jpg', contentType: 'image/jpeg', byteSize: 2048 }],
};
const cnic = {
  ...passport, id: 'doc-2', documentType: { code: 'cnic', name: 'CNIC' }, status: 'under_verification', submitted: true,
  files: [{ id: 'file-2', sideCode: 'front', originalFilename: 'cnic-front.jpg', contentType: 'image/jpeg', byteSize: 1024 }],
};

describe('CandidateUploadedDocumentsCard', () => {
  afterEach(() => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockReset();
    vi.mocked(adminUploadedDocumentsClient.openFile).mockReset();
  });

  it('lists only documents uploaded but not submitted yet, with no approve or reject', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValue([passport, cnic]);

    await renderCard();

    expect(await screen.findByText(TITLE)).toBeInTheDocument();
    expect(screen.getByText('Passport')).toBeInTheDocument();
    expect(screen.getByText(/passport-page-1\.jpg/)).toBeInTheDocument();
    // Submitted documents are already in the review list above.
    expect(screen.queryByText('CNIC')).not.toBeInTheDocument();
    expect(screen.queryByText(/cnic-front\.jpg/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /approve|verify|reject/i })).toBeNull();
  });

  it('opens a file through a short-lived link', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValue([passport]);
    vi.mocked(adminUploadedDocumentsClient.openFile).mockResolvedValue({ url: '', expiresAt: '2026-11-26T09:05:00Z' });

    await renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'View passport-page-1.jpg' }));

    await waitFor(() => expect(adminUploadedDocumentsClient.openFile).toHaveBeenCalledWith('cand-1', 'doc-1', 'file-1'));
  });

  it('shows nothing when every upload is submitted, or nothing is uploaded', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValue([cnic]);

    await renderCard();

    await waitFor(() => expect(adminUploadedDocumentsClient.listUploadedDocuments).toHaveBeenCalledWith('cand-1'));
    await waitFor(() => expect(screen.queryByText(TITLE)).not.toBeInTheDocument());
    expect(screen.queryByText('CNIC')).not.toBeInTheDocument();
  });

  it('says when the uploads could not be loaded', async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockRejectedValue({ code: 'SERVER_ERROR', message: 'Uploads are unavailable.' });

    await renderCard();

    expect(await screen.findByText('Uploads are unavailable.')).toBeInTheDocument();
    expect(screen.getByText(TITLE)).toBeInTheDocument();
  });
});
