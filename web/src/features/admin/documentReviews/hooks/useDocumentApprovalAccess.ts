import { useStaffAuth } from '../../../../contexts/StaffAuthContext';

/**
 * What the signed-in staff member may do with documents. While two-step
 * approval (App Settings) is on, only an approver approves; everyone else who
 * reviews marks documents ready. Off: whoever reviews approves, as always.
 * Screen control only -- the backend enforces the same rules.
 */
export function useDocumentApprovalAccess() {
  const { session, hasPermission } = useStaffAuth();
  const isTwoStep = session?.documentApprovalEnabled === true;
  const isReviewer = isTwoStep && hasPermission('manage_candidate_documents');
  const isApprover = isReviewer && hasPermission('approve_candidate_documents');

  return {
    isTwoStep,
    isApprover,
    canApprove: !isTwoStep || isApprover,
    /** Sees the full bank details and the proof, and may reject them. */
    canReviewBankDetails: hasPermission('manage_payments') || isReviewer,
    /** Without it, a reviewer marks the bank details ready instead. */
    canVerifyBankDetails: hasPermission('manage_payments') || isApprover,
    /** "Approve N candidates": its own access (Super User at first), and it also moves them to their next stage. */
    canApproveAllCandidates: isApprover && hasPermission('manage_workflow') && hasPermission('bulk_approve_candidate_documents'),
  };
}
