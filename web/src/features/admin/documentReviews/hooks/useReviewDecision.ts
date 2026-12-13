import { useCallback, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { toast } from '../../../../design-system';
import { adminDocumentReviewsClient } from '../../../../lib/admin-document-reviews-client';
import type { AdminDocumentReviewError, DocumentSubmissionDetail, ReviewDecisionResult } from '../../../../lib/admin-document-reviews-client';
import {
  clearDecisionIdempotencyKey,
  EMPTY_DECISION_IDEMPOTENCY_KEY_STATE,
  randomDecisionIdempotencyKey,
  resolveDecisionIdempotencyKey,
  type DecisionIdempotencyKeyState,
  type ReviewDecisionAction,
} from '../../../../../../shared/adminDocumentReviews/decisionIdempotency';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { documentQueries } from '../../../../../../shared/queryKeys/documentQueries';

/**
 * Error codes meaning the document's review state has already moved on
 * elsewhere -- a stale confirm dialog would mislead, so these close it and
 * refresh detail/queue instead of offering a retry (ticket: "document_not_
 * pending_review: refresh detail and queue" / "document_already_reviewed:
 * refresh detail and queue").
 */
const TERMINAL_ERROR_CODES = new Set<AdminDocumentReviewError['code']>([
  'DOCUMENT_NOT_PENDING_REVIEW',
  'DOCUMENT_ALREADY_REVIEWED',
  'DOCUMENT_ALREADY_CHECKED',
  'CANDIDATE_DOCUMENT_NOT_FOUND',
  'DOCUMENT_SUBMISSION_NOT_FOUND',
]);

const SUCCESS_TOAST_KEYS: Record<ReviewDecisionAction, TranslationKey> = {
  verified: 'adminDocumentReviewVerifySuccessToast',
  checked: 'adminDocumentReviewMarkReadySuccessToast',
  rejected: 'adminDocumentReviewRejectSuccessToast',
};

interface ConfirmTarget {
  documentId: string;
  action: ReviewDecisionAction;
}

interface DecisionVariables {
  documentId: string;
  action: ReviewDecisionAction;
  reason: string;
  idempotencyKey: string;
  /** Only meaningful for a 'verified' or 'checked' action on an OCR-supported document type (MPS-404). */
  issuedOn: string;
  expiresOn: string;
}

/**
 * One hook instance serves every document in a submission -- `confirmTarget`
 * (rather than a documentId fixed at hook-call time) tracks *which* document
 * the open dialog applies to, since a submission detail page renders a
 * verify/reject action per document row.
 *
 * `candidateId` (the submission's own candidate, already known to the
 * caller from the loaded detail) is used only to invalidate
 * `staffCandidateSummary` after a decision -- optional because a caller
 * that hasn't loaded the detail yet simply skips that invalidation.
 *
 * `acceptAction`: what the positive button does -- approve, or (two-step
 * approval, for staff who do not approve) mark ready.
 */
export function useReviewDecision(
  submissionId: string,
  candidateId?: string,
  acceptAction: Exclude<ReviewDecisionAction, 'rejected'> = 'verified'
) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget | null>(null);
  const [reason, setReason] = useState('');
  const [issuedOn, setIssuedOn] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [idempotencyState, setIdempotencyState] = useState<DecisionIdempotencyKeyState>(
    EMPTY_DECISION_IDEMPOTENCY_KEY_STATE
  );

  const invalidateReviewData = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: documentQueries.staffSubmission(submissionId, language) });
    queryClient.invalidateQueries({ queryKey: documentQueries.staffQueueAll() });
    if (candidateId) {
      queryClient.invalidateQueries({ queryKey: documentQueries.staffCandidateSummary(candidateId, language) });
    }
  }, [queryClient, submissionId, language, candidateId]);

  /**
   * Seeds the submission-detail cache with the mutation's own response --
   * the immediate source of truth (ticket: "Use the mutation response as
   * the immediate source of truth" / "Update the affected document in the
   * open submission detail"). The decision endpoint returns only the one
   * updated document plus the submission's review summary, not the full
   * documents array, so this merges that one document into the existing
   * cached list by id rather than replacing it wholesale.
   */
  const seedSubmissionCache = useCallback(
    (result: ReviewDecisionResult) => {
      queryClient.setQueryData<DocumentSubmissionDetail>(documentQueries.staffSubmission(submissionId, language), (old) =>
        old
          ? {
              ...old,
              review: result.submission.review,
              documents: old.documents.map((document) => (document.id === result.document.id ? result.document : document)),
            }
          : old
      );
    },
    [queryClient, submissionId, language]
  );

  const mutation = useMutation<ReviewDecisionResult, AdminDocumentReviewError, DecisionVariables>({
    mutationFn: ({ documentId, action, reason: rejectionReason, idempotencyKey, issuedOn: confirmedIssuedOn, expiresOn: confirmedExpiresOn }) =>
      action === 'rejected'
        ? adminDocumentReviewsClient.rejectDocument(documentId, rejectionReason, idempotencyKey)
        : adminDocumentReviewsClient[action === 'verified' ? 'verifyDocument' : 'checkDocument'](documentId, idempotencyKey, {
            issuedOn: confirmedIssuedOn || undefined,
            expiresOn: confirmedExpiresOn || undefined,
          }),
    onSuccess: (result, variables) => {
      seedSubmissionCache(result);
      // Background reconciliation on top of the immediate cache seed above
      // (ticket: "If the decision endpoint returns only the updated
      // document rather than the full submission, update that document
      // immediately and refetch the full submission.") -- non-blocking, so
      // it never re-introduces the flicker the seed just avoided.
      invalidateReviewData();
      toast.success(
        t(SUCCESS_TOAST_KEYS[variables.action])
      );
      setConfirmTarget(null);
      setReason('');
      setIssuedOn('');
      setExpiresOn('');
      setIdempotencyState(clearDecisionIdempotencyKey());
    },
    onError: (error) => {
      if (error.code === 'IDEMPOTENCY_CONFLICT') {
        setIdempotencyState(clearDecisionIdempotencyKey());
        return;
      }
      if (TERMINAL_ERROR_CODES.has(error.code)) {
        setIdempotencyState(clearDecisionIdempotencyKey());
        setConfirmTarget(null);
        invalidateReviewData();
        return;
      }
      // REJECTION_REASON_REQUIRED/REJECTION_REASON_INVALID: keep the dialog
      // open and the typed reason so the reviewer can fix and resubmit
      // (ticket: "Preserve the typed reason after retryable network/server
      // failures"; a validation error is exactly the case where wiping it
      // would be most disruptive).
      // RATE_LIMITED/NETWORK_ERROR/OFFLINE/SERVER_ERROR/IDEMPOTENCY_IN_PROGRESS:
      // keep the dialog open and the same key for manual retry.
    },
  });

  const openVerifyConfirm = useCallback(
    (documentId: string) => {
      if (mutation.isPending) return;
      mutation.reset();
      setIssuedOn('');
      setExpiresOn('');
      setIdempotencyState(EMPTY_DECISION_IDEMPOTENCY_KEY_STATE);
      setConfirmTarget({ documentId, action: acceptAction });
    },
    [mutation, acceptAction]
  );

  const openRejectConfirm = useCallback(
    (documentId: string) => {
      if (mutation.isPending) return;
      mutation.reset();
      setReason('');
      setIdempotencyState(EMPTY_DECISION_IDEMPOTENCY_KEY_STATE);
      setConfirmTarget({ documentId, action: 'rejected' });
    },
    [mutation]
  );

  const closeConfirm = useCallback(() => {
    if (mutation.isPending) return;
    setConfirmTarget(null);
    setReason('');
    setIssuedOn('');
    setExpiresOn('');
    setIdempotencyState(clearDecisionIdempotencyKey());
  }, [mutation]);

  const confirm = useCallback(() => {
    // Guards double-click/concurrent submission (ticket: "Prevent double-
    // click and concurrent mutation.") -- disabling the confirm button
    // while pending covers the UI, this covers a caller bypassing it.
    if (!confirmTarget || mutation.isPending) return;

    const { documentId, action } = confirmTarget;
    const trimmedReason = action === 'rejected' ? reason.trim() : '';
    const confirmedIssuedOn = action !== 'rejected' ? issuedOn : '';
    const confirmedExpiresOn = action !== 'rejected' ? expiresOn : '';
    const selection = {
      documentId,
      action,
      rejectionReason: trimmedReason,
      issuedOn: confirmedIssuedOn,
      expiresOn: confirmedExpiresOn,
    };
    const resolved = resolveDecisionIdempotencyKey(idempotencyState, selection, randomDecisionIdempotencyKey);
    setIdempotencyState(resolved);
    mutation.mutate({
      documentId,
      action,
      reason: trimmedReason,
      idempotencyKey: resolved.key as string,
      issuedOn: confirmedIssuedOn,
      expiresOn: confirmedExpiresOn,
    });
  }, [confirmTarget, reason, issuedOn, expiresOn, mutation, idempotencyState]);

  return {
    confirmTarget,
    reason,
    setReason,
    issuedOn,
    setIssuedOn,
    expiresOn,
    setExpiresOn,
    openVerifyConfirm,
    openRejectConfirm,
    closeConfirm,
    confirm,
    retry: confirm,
    mutation,
  };
}
