import { useMutation, useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../contexts/StaffAuthContext';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, ValidationMessage } from '../../../design-system';
import { adminBankDetailsClient } from '../../../lib/admin-bank-details-client';
import { adminUploadedDocumentsClient } from '../../../lib/admin-uploaded-documents-client';
import type { UploadedDocument, UploadedDocumentsError } from '../../../lib/admin-uploaded-documents-client';
import { resolveDocumentAccessUrl } from '../../../lib/resolveDocumentAccessUrl';
import { formatFileSize } from '../../../../../shared/candidateDocuments/formatting';
import type { AdminBankDetailError, AdminBankDetailStatus } from '../../../../../shared/adminBankDetails/types';
import type { TranslationKey } from '../../../../../shared/i18n/translations';
import { useAdminBankDetail } from '../documentReviews/hooks/useBankDetailReview';

const STATUS_KEYS: Record<string, TranslationKey> = {
  uploaded: 'adminUploadedDocumentsStatusUploaded',
  under_verification: 'adminUploadedDocumentsStatusUnderVerification',
  verified: 'adminUploadedDocumentsStatusVerified',
  rejected: 'adminUploadedDocumentsStatusRejected',
};

/** How the bank proof's review status reads among the documents. */
const BANK_STATUS_KEYS: Record<AdminBankDetailStatus, TranslationKey> = {
  submitted: 'adminUploadedDocumentsStatusUnderVerification',
  verified: 'adminUploadedDocumentsStatusVerified',
  rejected: 'adminUploadedDocumentsStatusRejected',
};

/**
 * Developer-only, view-only list of everything the candidate has uploaded,
 * submitted or not, so support can check what they sent. There is no approve
 * or reject here: that happens in Document reviews once the candidate submits.
 * The bank account proof is listed too: it is not a checklist document but part
 * of the bank details, saved (and so submitted) in one step, and read through
 * the same audited, short-lived proof link as the review. Only staff who can
 * see bank details (manage_payments) get it; the account number is not shown.
 */
export function CandidateUploadedDocumentsCard({ candidateId }: { candidateId: string }) {
  const { t, language } = useLanguage();
  const query = useQuery<UploadedDocument[], UploadedDocumentsError>({
    queryKey: ['adminUploadedDocuments', candidateId, language],
    queryFn: () => adminUploadedDocumentsClient.listUploadedDocuments(candidateId),
  });
  const canSeeBankDetails = useStaffAuth().hasPermission('manage_payments');
  const bank = useAdminBankDetail(candidateId, canSeeBankDetails);
  const openBankProof = useMutation<string | null, AdminBankDetailError>({
    mutationFn: async () => {
      const access = await adminBankDetailsClient.requestProofAccess(candidateId);
      return resolveDocumentAccessUrl(access.url, import.meta.env.VITE_API_BASE_URL ?? '');
    },
    onSuccess: (url) => {
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    },
  });
  const open = useMutation<string | null, UploadedDocumentsError, { documentId: string; fileId: string }>({
    mutationFn: async ({ documentId, fileId }) => {
      const access = await adminUploadedDocumentsClient.openFile(candidateId, documentId, fileId);
      return resolveDocumentAccessUrl(access.url, import.meta.env.VITE_API_BASE_URL ?? '');
    },
    onSuccess: (url) => {
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    },
  });

  return (
    <Card>
      <h2 className="text-lg font-semibold text-text-primary">{t('adminUploadedDocumentsTitle')}</h2>
      <p className="mb-4 text-sm text-text-secondary">{t('adminUploadedDocumentsDescription')}</p>
      {query.isPending ? <LoadingState message={t('loading')} /> : null}
      {query.isError ? <ErrorState message={query.error.message ?? t('adminUploadedDocumentsError')} retryLabel={t('retry')} onRetry={() => query.refetch()} /> : null}
      {query.data && query.data.length === 0 && !bank.data && !bank.isPending ? <EmptyState title={t('adminUploadedDocumentsEmpty')} /> : null}
      {query.data && (query.data.length > 0 || bank.data) ? (
        <ul className="divide-y divide-border border-t border-border">
          {query.data.map((document) => (
            <li key={document.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-text-primary">{document.documentType.name}</span>
                <Badge tone={document.submitted ? 'success' : 'warning'}>
                  {t(document.submitted ? 'adminUploadedDocumentsSubmitted' : 'adminUploadedDocumentsNotSubmitted')}
                </Badge>
                <Badge tone="neutral">{t(STATUS_KEYS[document.status] ?? 'adminUploadedDocumentsStatusUploaded')}</Badge>
              </div>
              <ul className="mt-2 space-y-1">
                {document.files.map((file) => (
                  <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate text-text-secondary" dir="ltr">
                      {file.originalFilename} · {formatFileSize(file.byteSize, language)}
                    </span>
                    <Button
                      type="button"
                      variant="text"
                      size="sm"
                      onClick={() => open.mutate({ documentId: document.id, fileId: file.id })}
                      loading={open.isPending && open.variables?.fileId === file.id}
                      aria-label={`${t('adminUploadedDocumentsView')} ${file.originalFilename}`}
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      {t('adminUploadedDocumentsView')}
                    </Button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
          {bank.data ? (
            <li className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-text-primary">{t('adminUploadedDocumentsBankProof')}</span>
                <Badge tone="success">{t('adminUploadedDocumentsSubmitted')}</Badge>
                <Badge tone="neutral">{t(BANK_STATUS_KEYS[bank.data.status])}</Badge>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate text-text-secondary" dir="ltr">
                  {bank.data.proof.fileName} · {formatFileSize(bank.data.proof.fileSize, language)}
                </span>
                <Button
                  type="button"
                  variant="text"
                  size="sm"
                  onClick={() => openBankProof.mutate()}
                  loading={openBankProof.isPending}
                  aria-label={`${t('adminUploadedDocumentsView')} ${bank.data.proof.fileName}`}
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  {t('adminUploadedDocumentsView')}
                </Button>
              </div>
            </li>
          ) : null}
        </ul>
      ) : null}
      {bank.isError ? (
        <div className="mt-3">
          <ValidationMessage tone="error">{bank.error.message ?? t('somethingWentWrong')}</ValidationMessage>
        </div>
      ) : null}
      {openBankProof.isError ? (
        <div className="mt-3">
          <ValidationMessage tone="error">{openBankProof.error.message ?? t('adminUploadedDocumentsOpenError')}</ValidationMessage>
        </div>
      ) : null}
      {open.isError ? (
        <div className="mt-3">
          <ValidationMessage tone="error">{open.error.message ?? t('adminUploadedDocumentsOpenError')}</ValidationMessage>
        </div>
      ) : null}
    </Card>
  );
}
