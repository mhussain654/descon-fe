// The tabs of Document reviews while two-step approval is on. The open one is
// in `?tab=`, so each has its own link.
export type ReviewTab = 'check' | 'ready' | 'all';

const TABS: readonly ReviewTab[] = ['all', 'check', 'ready'];

/** The tabs this staff member sees: only an approver gets Ready for approval. */
export function reviewTabs(isApprover: boolean): ReviewTab[] {
  return TABS.filter((tab) => tab !== 'ready' || isApprover);
}

/**
 * The open tab: the one in `?tab=` when this staff member has it, otherwise
 * All submitted, which carries the summary and takes filter links (the
 * dashboard's rejected documents).
 */
export function activeReviewTab(searchParams: URLSearchParams, isApprover: boolean): ReviewTab {
  return reviewTabs(isApprover).find((tab) => tab === searchParams.get('tab')) ?? 'all';
}
