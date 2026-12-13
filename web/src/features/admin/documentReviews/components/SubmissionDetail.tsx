import { SIDE_CODE_LABEL_KEYS } from '../../../../../../shared/candidateDocuments/fileSet';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, UserRound } from 'lucide-react';
import { Link } from 'react-router';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  ForbiddenState,
  Input,
  LoadingState,
  OfflineState,
  Textarea,
  ValidationMessage,
} from '../../../../design-system';
import { formatDate } from '../../../../../../shared/i18n/locale';
import { ADMIN_DOCUMENT_REVIEW_ERROR_KEYS } from '../../../../../../shared/adminDocumentReviews/errorMessages';
import { formatFileSize, referenceDisplayName } from '../../../../../../shared/adminDocumentReviews/formatting';
import { supportsOcrExtraction } from '../../../../../../shared/adminDocumentReviews/ocrSupportedRequirementCodes';
import { DOCUMENT_STATUS_KEYS, DOCUMENT_STATUS_TONES } from '../../../../../../shared/adminDocumentReviews/statusLabels';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';
import type { DocumentExtraction, SubmissionDocument } from '../../../../../../shared/adminDocumentReviews/types';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useDocumentApprovalAccess } from '../hooks/useDocumentApprovalAccess';
import { useDocumentAccess } from '../hooks/useDocumentAccess';
import { useDocumentExtraction } from '../hooks/useDocumentExtraction';
import { useDocumentSubmission } from '../hooks/useDocumentSubmission';
import { useReviewDecision } from '../hooks/useReviewDecision';
import { DocumentPreview } from './DocumentPreview';
import { BankDetailReviewCard } from './BankDetailReviewCard';
import { awaitingAcceptance, useApproveAll } from '../hooks/useApproveAll';
import { useAdminBankDetail } from '../hooks/useBankDetailReview';
import { interpolate } from '../../../../../../shared/i18n/interpolate';

export interface SubmissionDetailProps {
  submissionId: string;
  /**
   * Shown inside the candidate's own Documents tab: no page frame, back link,
   * heading or link to the candidate (staff are already there).
   */
  embedded?: boolean;
}

/** The full admin submission-detail screen: safe document metadata, secure preview, and verify/reject actions. */
export function SubmissionDetail({ submissionId, embedded = false }: SubmissionDetailProps) {
  const { t, language } = useLanguage();
  const { signOut } = useStaffAuth();
  const { isTwoStep, canApprove, canReviewBankDetails } = useDocumentApprovalAccess();
  const acceptAction = canApprove ? 'verified' : 'checked';
  const query = useDocumentSubmission(submissionId);
  const decision = useReviewDecision(submissionId, query.data?.candidate.id, acceptAction);
  const documentAccess = useDocumentAccess();
  const [preview, setPreview] = useState<{ documentId: string; fileId: string | null } | null>(null);
  const approveAll = useApproveAll(submissionId, query.data?.candidate.id, acceptAction);
  const bankDetailQuery = useAdminBankDetail(query.data?.candidate.id, Boolean(query.data) && canReviewBankDetails);
  const [approveAllOpen, setApproveAllOpen] = useState(false);

  // A confirmed-dead session or a deactivated account can surface from any
  // of the three independent operations on this page -- loading the
  // submission, requesting a preview credential, or a verify/reject
  // decision -- not only the submission query (review finding: "Session
  // errors from preview and review mutations do not end the session").
  // Preview access and the decision's own error/idempotency state are
  // cleared immediately alongside signing out, so a late response racing
  // the logout can never restore sensitive state afterward (the generation
  // check in useDocumentAccess and the mutation being reset here both
  // guard this).
  useEffect(() => {
    const code = query.error?.code ?? documentAccess.error?.code ?? decision.mutation.error?.code;
    if (code === 'SESSION_EXPIRED' || code === 'INACTIVE_ACCOUNT') {
      documentAccess.clearAccess();
      decision.closeConfirm();
      decision.mutation.reset();
      signOut(code === 'SESSION_EXPIRED' ? 'expired' : 'manual');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.error, documentAccess.error, decision.mutation.error, signOut]);

  // A still-open preview credential must not survive navigating to a
  // different submission (ticket: "Clear it when the submission changes.").
  useEffect(() => {
    setPreview(null);
    documentAccess.clearAccess();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submissionId]);

  /** Opens one file of a document (its first file when none is named) -- staff can switch between its files in the dialog. */
  const openPreview = (documentId: string, fileId: string | null) => {
    setPreview({ documentId, fileId });
    documentAccess.requestAccess(documentId, fileId ?? undefined);
  };

  const closePreview = () => {
    setPreview(null);
    documentAccess.clearAccess();
  };

  if (query.isLoading) {
    return <LoadingState message={t('loading')} />;
  }

  if (query.isError) {
    const error = query.error;
    if (error?.code === 'OFFLINE') {
      return (
        <OfflineState
          title={t('dsOfflineTitle')}
          description={t('dsOfflineDescription')}
          retryLabel={t('retry')}
          onRetry={() => query.refetch()}
        />
      );
    }
    if (error?.code === 'REVIEW_NOT_ALLOWED' || error?.code === 'FORBIDDEN') {
      return <ForbiddenState title={t('dsForbiddenTitle')} description={t('staffAuthForbiddenError')} />;
    }
    if (error?.code === 'SESSION_EXPIRED' || error?.code === 'INACTIVE_ACCOUNT') {
      return null;
    }
    const messageKey = (error ? ADMIN_DOCUMENT_REVIEW_ERROR_KEYS[error.code] : 'somethingWentWrong') as TranslationKey;
    return <ErrorState message={error?.message || t(messageKey)} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
  }

  const detail = query.data;
  if (!detail) return null;

  const previewDocument = detail.documents.find((doc) => doc.id === preview?.documentId) ?? null;
  // Everything still waiting for this reviewer: the documents, plus the bank details.
  const bankDetailPending =
    canReviewBankDetails && bankDetailQuery.data?.status === 'submitted' && (canApprove || !bankDetailQuery.data.checkedAt);
  const pendingCount = awaitingAcceptance(detail.documents, acceptAction).length + (bankDetailPending ? 1 : 0);
  const approveAllButton =
    pendingCount > 0 ? (
      <div className="flex justify-end">
        <Button type="button" onClick={() => setApproveAllOpen(true)} loading={approveAll.isApproving}>
          {t(canApprove ? 'adminDocumentReviewApproveAllAction' : 'adminDocumentReviewMarkAllReadyAction')}
        </Button>
      </div>
    ) : null;
  const isAcceptOpen = decision.confirmTarget?.action === acceptAction;
  const verifyTargetDocument =
    isAcceptOpen
      ? (detail.documents.find((doc) => doc.id === decision.confirmTarget?.documentId) ?? null)
      : null;
  const decisionError = decision.mutation.error;
  const rejectionFieldError =
    decisionError?.code === 'REJECTION_REASON_REQUIRED' || decisionError?.code === 'REJECTION_REASON_INVALID'
      ? decisionError.message || t(ADMIN_DOCUMENT_REVIEW_ERROR_KEYS[decisionError.code] as TranslationKey)
      : undefined;
  // A conflict means the previous attempt's key can't be safely reused --
  // the reviewer must see *why* confirming again didn't obviously work
  // (review finding: "Idempotency conflict is hidden from the reviewer").
  // useReviewDecision already cleared the key on this error, so the next
  // confirm mints a fresh one; the dialog stays open (not a terminal error)
  // so the reviewer can just press confirm again.
  const conflictMessage =
    decisionError?.code === 'IDEMPOTENCY_CONFLICT'
      ? decisionError.message || t(ADMIN_DOCUMENT_REVIEW_ERROR_KEYS.IDEMPOTENCY_CONFLICT as TranslationKey)
      : undefined;
  const nonFieldDecisionError =
    decisionError && !rejectionFieldError && !conflictMessage
      ? decisionError.message || t(ADMIN_DOCUMENT_REVIEW_ERROR_KEYS[decisionError.code] as TranslationKey)
      : undefined;

  return (
    <div className={embedded ? undefined : 'mx-auto max-w-4xl px-4 py-6 sm:px-6'}>
      {embedded ? null : (
        <Link to="/admin/document-reviews" className="inline-flex items-center text-sm font-medium text-brand hover:underline">
          <ArrowLeft className="me-2 h-4 w-4" aria-hidden="true" />
          {t('adminDocumentReviewBackToQueue')}
        </Link>
      )}

      {embedded ? null : (
        <div className="mb-6 mt-2">
          <h1 className="text-2xl font-semibold text-text-primary">{t('adminDocumentReviewDetailTitle')}</h1>
          {/* The candidate's own page, for the next action once the documents are reviewed. */}
          <Link
            to={`/admin/candidates/${encodeURIComponent(detail.candidate.id)}`}
            className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
            aria-label={`${t('adminDocumentReviewOpenCandidateAction')}: ${detail.candidate.fullName}`}
          >
            <UserRound className="h-4 w-4" aria-hidden="true" />
            {detail.candidate.fullName}
          </Link>
          <p className="text-xs text-text-tertiary">{detail.candidate.id}</p>
        </div>
      )}

      {approveAllButton && !embedded ? <div className="mb-4">{approveAllButton}</div> : null}

      {/* The candidate's page already shows the assignment above the tab. */}
      {embedded ? null : (
        <Card className="mb-4">
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-text-tertiary">{t('adminDocumentReviewColumnAssignment')}</dt>
              <dd className="font-medium text-text-primary">{detail.assignment.registrationNumber}</dd>
            </div>
            <div>
              <dt className="text-text-tertiary">{t('adminDocumentReviewColumnProject')}</dt>
              <dd className="font-medium text-text-primary">{referenceDisplayName(detail.assignment.project, t('adminDocumentReviewNameUnavailable'))}</dd>
            </div>
            <div>
              <dt className="text-text-tertiary">{t('adminDocumentReviewColumnCountry')}</dt>
              <dd className="font-medium text-text-primary">{referenceDisplayName(detail.assignment.country, t('adminDocumentReviewNameUnavailable'))}</dd>
            </div>
            <div>
              <dt className="text-text-tertiary">{t('adminDocumentReviewColumnCraft')}</dt>
              <dd className="font-medium text-text-primary">{referenceDisplayName(detail.assignment.craft, t('adminDocumentReviewNameUnavailable'))}</dd>
            </div>
            <div>
              <dt className="text-text-tertiary">{t('adminDocumentReviewColumnSubmitted')}</dt>
              <dd className="font-medium text-text-primary">
                {formatDate(detail.submittedAt, language, { dateStyle: 'medium', timeStyle: 'short' })}
              </dd>
            </div>
          </dl>
        </Card>
      )}

      {detail.documents.length === 0 ? (
        <EmptyState title={t('adminDocumentReviewNoDocumentsMessage')} />
      ) : (
        <div className="space-y-4">
          {detail.documents.map((document) => (
            <DocumentRow
              key={document.id}
              document={document}
              isTwoStep={isTwoStep}
              canApprove={canApprove}
              onPreview={(fileId) => openPreview(document.id, fileId)}
              onVerify={() => decision.openVerifyConfirm(document.id)}
              onReject={() => decision.openRejectConfirm(document.id)}
            />
          ))}
        </div>
      )}

      {/* The bank account is one of the items the candidate provides, reviewed here with the documents. */}
      <div className="mt-4">
        <BankDetailReviewCard candidateId={detail.candidate.id} />
      </div>

      {approveAllButton ? <div className="mt-4">{approveAllButton}</div> : null}

      {embedded ? null : (
        <div className="mt-6 border-t border-border-subtle pt-4">
          <Link
            to={`/admin/candidates/${encodeURIComponent(detail.candidate.id)}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
          >
            {t('adminDocumentReviewOpenCandidateAction')}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </div>
      )}

      <ConfirmDialog
        open={approveAllOpen}
        onOpenChange={setApproveAllOpen}
        title={t(canApprove ? 'adminDocumentReviewApproveAllConfirmTitle' : 'adminDocumentReviewMarkAllReadyConfirmTitle')}
        description={interpolate(
          t(canApprove ? 'adminDocumentReviewApproveAllConfirmDescription' : 'adminDocumentReviewMarkAllReadyConfirmDescription'),
          { count: pendingCount }
        )}
        confirmLabel={t(canApprove ? 'adminDocumentReviewApproveAllAction' : 'adminDocumentReviewMarkAllReadyAction')}
        cancelLabel={t('adminDocumentReviewCancelAction')}
        closeLabel={t('dsClose')}
        onConfirm={() => {
          setApproveAllOpen(false);
          void approveAll.approveAll({ documents: detail.documents, bankDetailPending });
        }}
        isConfirming={approveAll.isApproving}
      />

      <ConfirmDialog
        open={isAcceptOpen}
        onOpenChange={(open) => (!open ? decision.closeConfirm() : undefined)}
        title={t(canApprove ? 'adminDocumentReviewVerifyConfirmTitle' : 'adminDocumentReviewMarkReadyConfirmTitle')}
        description={t(canApprove ? 'adminDocumentReviewVerifyConfirmDescription' : 'adminDocumentReviewMarkReadyConfirmDescription')}
        confirmLabel={t(canApprove ? 'adminDocumentReviewVerifyConfirmAction' : 'adminDocumentReviewMarkReadyAction')}
        cancelLabel={t('adminDocumentReviewCancelAction')}
        closeLabel={t('dsClose')}
        onConfirm={decision.confirm}
        isConfirming={decision.mutation.isPending}
      >
        {verifyTargetDocument && supportsOcrExtraction(verifyTargetDocument.requirementCode) ? (
          <OcrDateFields
            document={verifyTargetDocument}
            issuedOn={decision.issuedOn}
            expiresOn={decision.expiresOn}
            onIssuedOnChange={decision.setIssuedOn}
            onExpiresOnChange={decision.setExpiresOn}
            disabled={decision.mutation.isPending}
          />
        ) : null}
        {conflictMessage ? <ValidationMessage tone="error">{conflictMessage}</ValidationMessage> : null}
        {nonFieldDecisionError ? <ValidationMessage tone="error">{nonFieldDecisionError}</ValidationMessage> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={decision.confirmTarget?.action === 'rejected'}
        onOpenChange={(open) => (!open ? decision.closeConfirm() : undefined)}
        title={t('adminDocumentReviewRejectConfirmTitle')}
        description={t('adminDocumentReviewRejectConfirmDescription')}
        confirmLabel={t('adminDocumentReviewRejectConfirmAction')}
        cancelLabel={t('adminDocumentReviewCancelAction')}
        closeLabel={t('dsClose')}
        onConfirm={decision.confirm}
        confirmVariant="destructive"
        isConfirming={decision.mutation.isPending}
      >
        <Textarea
          label={t('adminDocumentReviewRejectReasonLabel')}
          helperText={rejectionFieldError ? undefined : t('adminDocumentReviewRejectReasonHelper')}
          errorMessage={rejectionFieldError}
          value={decision.reason}
          onChange={(event) => decision.setReason(event.target.value)}
          disabled={decision.mutation.isPending}
        />
        {conflictMessage ? <ValidationMessage tone="error">{conflictMessage}</ValidationMessage> : null}
        {nonFieldDecisionError ? <ValidationMessage tone="error">{nonFieldDecisionError}</ValidationMessage> : null}
      </ConfirmDialog>

      {previewDocument ? (
        <DocumentPreview
          document={previewDocument}
          activeFileId={preview?.fileId ?? null}
          onSelectFile={(fileId) => openPreview(previewDocument.id, fileId)}
          access={documentAccess.access}
          isRequesting={documentAccess.isRequesting}
          error={documentAccess.error}
          isExpired={documentAccess.isExpired}
          onClose={closePreview}
          onRequestNewAccess={() => documentAccess.requestAccess(previewDocument.id, preview?.fileId ?? undefined)}
        />
      ) : null}
    </div>
  );
}

interface OcrDateFieldsProps {
  document: SubmissionDocument;
  issuedOn: string;
  expiresOn: string;
  onIssuedOnChange: (value: string) => void;
  onExpiresOnChange: (value: string) => void;
  disabled: boolean;
}

const EXTRACTION_STATUS_KEYS: Record<DocumentExtraction['status'], TranslationKey> = {
  not_started: 'adminDocumentReviewExtractionNotStarted',
  pending: 'adminDocumentReviewExtractionPending',
  succeeded: 'adminDocumentReviewExtractionSucceeded',
  failed: 'adminDocumentReviewExtractionFailed',
};

const EXTRACTION_STATUS_TONES: Record<DocumentExtraction['status'], 'neutral' | 'warning' | 'success' | 'danger'> = {
  not_started: 'neutral',
  pending: 'warning',
  succeeded: 'success',
  failed: 'danger',
};

/**
 * Always-editable issue/expiry inputs for an OCR-supported document type
 * (MPS-404), pre-filled once from the latest extraction attempt when it
 * first loads (never overwriting a value HR has already started typing).
 * Extraction failing or still being pending never blocks verification --
 * the inputs work regardless of extraction status.
 */
function OcrDateFields({ document, issuedOn, expiresOn, onIssuedOnChange, onExpiresOnChange, disabled }: OcrDateFieldsProps) {
  const { t } = useLanguage();
  const extractionQuery = useDocumentExtraction(document.id, true);
  const [prefilled, setPrefilled] = useState(false);

  useEffect(() => {
    const extraction = extractionQuery.data;
    if (prefilled || !extraction) return;
    // Dates confirmed when it was marked ready win over what the scanner read.
    const read = document.checkedAt ? document : extraction;
    if (read.issuedOn) onIssuedOnChange(read.issuedOn);
    if (read.expiresOn) onExpiresOnChange(read.expiresOn);
    setPrefilled(true);
  }, [extractionQuery.data, document, prefilled, onIssuedOnChange, onExpiresOnChange]);

  const extraction = extractionQuery.data;

  return (
    <div className="mb-4 space-y-3">
      {extraction ? (
        <div className="flex items-center gap-2">
          <Badge tone={EXTRACTION_STATUS_TONES[extraction.status]}>{t(EXTRACTION_STATUS_KEYS[extraction.status])}</Badge>
          {extraction.status === 'succeeded' && extraction.confidenceIssuedOn !== undefined ? (
            <span className="text-xs text-text-tertiary">
              {t('adminDocumentReviewExtractionConfidenceLabel')}: {Math.round(extraction.confidenceIssuedOn)}%
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Input
          type="date"
          label={t('adminDocumentReviewIssuedOnLabel')}
          value={issuedOn}
          onChange={(event) => onIssuedOnChange(event.target.value)}
          disabled={disabled}
        />
        <Input
          type="date"
          label={t('adminDocumentReviewExpiresOnLabel')}
          value={expiresOn}
          onChange={(event) => onExpiresOnChange(event.target.value)}
          disabled={disabled}
        />
      </div>
    </div>
  );
}

interface DocumentRowProps {
  document: SubmissionDocument;
  /** Two-step approval is on. */
  isTwoStep: boolean;
  /** False: the positive button marks the document ready instead of approving it. */
  canApprove: boolean;
  /** Previews one file of the document (its first file when null). */
  onPreview: (fileId: string | null) => void;
  onVerify: () => void;
  onReject: () => void;
}

function DocumentRow({ document, isTwoStep, canApprove, onPreview, onVerify, onReject }: DocumentRowProps) {
  const { t, language } = useLanguage();
  const canDecide = document.status === 'pending_review';
  const isReady = isTwoStep && canDecide && Boolean(document.checkedAt);
  // The system rejected it as not an ID; staff who disagree may still approve it.
  const canOverride = document.status === 'rejected' && document.rejectedAutomatically;
  // A multi-file document (e.g. CNIC front and back) is reviewed as one set:
  // each file is listed with its own preview, and the decision below applies
  // to the whole set.
  const isMultiFile = document.files.length > 1;

  return (
    <Card>
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-medium text-text-primary">{document.name}</h2>
            <Badge tone="neutral">{document.required ? t('dsRequiredField') : t('dsOptionalField')}</Badge>
            <Badge tone={isReady ? 'success' : DOCUMENT_STATUS_TONES[document.status]}>
              {t(isReady ? 'adminDocumentReviewTabReady' : (DOCUMENT_STATUS_KEYS[document.status] as TranslationKey))}
            </Badge>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
            {isMultiFile ? null : (
              <>
                <div>
                  <dt className="text-text-tertiary">{t('adminDocumentReviewFileNameLabel')}</dt>
                  <dd className="text-text-primary">{document.fileName}</dd>
                </div>
                <div>
                  <dt className="text-text-tertiary">{t('adminDocumentReviewContentTypeLabel')}</dt>
                  <dd className="text-text-primary">{document.contentType}</dd>
                </div>
                <div>
                  <dt className="text-text-tertiary">{t('adminDocumentReviewFileSizeLabel')}</dt>
                  <dd className="text-text-primary">{formatFileSize(document.fileSize, language)}</dd>
                </div>
              </>
            )}
            <div>
              <dt className="text-text-tertiary">{t('adminDocumentReviewUploadedAtLabel')}</dt>
              <dd className="text-text-primary">{formatDate(document.uploadedAt, language, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
            </div>
            {document.checkedBy && !isReady ? (
              <div>
                <dt className="text-text-tertiary">{t('adminDocumentReviewCheckedByLabel')}</dt>
                <dd className="text-text-primary">{staffActorLabel(document.checkedBy, t)}</dd>
              </div>
            ) : null}
            {document.reviewer ? (
              <div>
                {/* "Approved by" for a verified document, "Reviewed by" for a rejected one: the reviewer's name and translated role, never the raw reviewer id. */}
                <dt className="text-text-tertiary">
                  {t(document.status === 'verified' ? 'adminDocumentReviewApprovedByLabel' : 'adminDocumentReviewReviewerLabel')}
                </dt>
                <dd className="text-text-primary">{staffActorLabel(document.reviewer, t)}</dd>
              </div>
            ) : null}
            {document.verifiedAt ? (
              <div>
                <dt className="text-text-tertiary">{t('adminDocumentReviewDecidedAtLabel')}</dt>
                <dd className="text-text-primary">{formatDate(document.verifiedAt, language, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
              </div>
            ) : null}
          </dl>
          {isMultiFile ? (
            <ul className="mt-3 space-y-2" aria-label={t('adminDocumentReviewFilesLabel')}>
              {document.files.map((file) => (
                <li key={file.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-2 text-sm">
                  {file.sideCode ? (
                    <Badge tone="neutral">{t(SIDE_CODE_LABEL_KEYS[file.sideCode] as TranslationKey)}</Badge>
                  ) : null}
                  <span className="min-w-0 flex-1 truncate text-text-primary">{file.fileName}</span>
                  <span className="text-text-tertiary">
                    {file.contentType} • {formatFileSize(file.fileSize, language)}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => onPreview(file.id)}>
                    {t('adminDocumentReviewPreviewAction')}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {canOverride ? (
            <p className="mt-2 text-sm text-text-secondary">{t('adminDocumentReviewRejectedAutomatically')}</p>
          ) : null}
          {document.rejectionReason ? (
            <p className="mt-2 text-sm text-danger">
              <span className="font-medium">{t('adminDocumentReviewRejectionReasonLabel')}: </span>
              {document.rejectionReason}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col gap-2 sm:items-end">
          <div className="flex flex-wrap items-center gap-2">
            {isMultiFile ? null : (
              <Button variant="outline" size="sm" onClick={() => onPreview(document.files[0]?.id ?? null)}>
                {t('adminDocumentReviewPreviewAction')}
              </Button>
            )}
            {canDecide ? (
              <>
                {canApprove || !isReady ? (
                  <Button variant="primary" size="sm" onClick={onVerify}>
                    {t(canApprove ? 'adminDocumentReviewVerifyAction' : 'adminDocumentReviewMarkReadyAction')}
                  </Button>
                ) : null}
                <Button variant="destructive" size="sm" onClick={onReject}>
                  {t('adminDocumentReviewRejectAction')}
                </Button>
              </>
            ) : null}
            {canOverride ? (
              <Button variant="primary" size="sm" onClick={onVerify}>
                {t(canApprove ? 'adminDocumentReviewApproveAnywayAction' : 'adminDocumentReviewMarkReadyAnywayAction')}
              </Button>
            ) : null}
          </div>
          {isReady && document.checkedBy ? (
            <p className="flex items-center gap-1.5 text-sm font-semibold text-success-emphasis">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {interpolate(t('adminDocumentReviewMarkedReadyBy'), { name: staffActorLabel(document.checkedBy, t) })}
            </p>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
