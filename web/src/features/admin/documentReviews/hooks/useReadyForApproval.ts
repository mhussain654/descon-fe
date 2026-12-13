import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { adminDocumentApprovalsClient } from '../../../../lib/admin-document-approvals-client';
import type {
  AdminDocumentApprovalsError,
  ApprovalBatch,
  ApprovalPreview,
  ApproveReadyInput,
  ReadyCandidatePage,
  ReadyFilters,
} from '../../../../lib/admin-document-approvals-client';
import { documentQueries } from '../../../../../../shared/queryKeys/documentQueries';

export const READY_PAGE_SIZE = 20;
/** How often an approval in progress refreshes. */
export const PROGRESS_REFRESH_MS = 2_000;
/** How often the tab's number refreshes by itself; any decision refreshes it at once. */
const COUNT_REFRESH_MS = 120_000;

const inProgress = (batch?: ApprovalBatch) => !!batch && batch.status !== 'completed';

export function useReadyCandidates(filters: ReadyFilters, page: number) {
  const { language } = useLanguage();
  return useQuery<ReadyCandidatePage, AdminDocumentApprovalsError>({
    queryKey: documentQueries.staffReadyForApproval(filters, page, READY_PAGE_SIZE, language),
    queryFn: () => adminDocumentApprovalsClient.listReady(filters, page, READY_PAGE_SIZE),
    placeholderData: keepPreviousData,
  });
}

/** How many candidates wait for approval; undefined until known, or for staff who do not approve. */
export function useReadyForApprovalCount(enabled: boolean): number | undefined {
  const { language } = useLanguage();
  return useQuery<ReadyCandidatePage, AdminDocumentApprovalsError>({
    queryKey: documentQueries.staffReadyForApproval({}, 1, 1, language),
    queryFn: () => adminDocumentApprovalsClient.listReady({}, 1, 1),
    enabled,
    staleTime: 60_000,
    refetchInterval: COUNT_REFRESH_MS,
  }).data?.totalCount;
}

export function useApprovalPreview() {
  return useMutation<ApprovalPreview, AdminDocumentApprovalsError, ReadyFilters>({
    mutationFn: (filters) => adminDocumentApprovalsClient.preview(filters),
  });
}

/** A fresh Idempotency-Key per pop-up: pressing confirm again after a failure never approves anyone twice. */
export function newApprovalIdempotencyKey(): string {
  return `admin-document-approval-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useApproveReady() {
  return useMutation<ApprovalBatch, AdminDocumentApprovalsError, { input: ApproveReadyInput; idempotencyKey: string }>({
    mutationFn: ({ input, idempotencyKey }) => adminDocumentApprovalsClient.approve(input, idempotencyKey),
  });
}

/** One "Approve all candidates" with each result; refreshes itself, and the list with it, until it is done. */
export function useApprovalBatch(id: string | undefined) {
  const { language } = useLanguage();
  const queryClient = useQueryClient();
  return useQuery<ApprovalBatch, AdminDocumentApprovalsError>({
    queryKey: documentQueries.staffApprovalBatch(id ?? '', language),
    queryFn: async () => {
      const batch = await adminDocumentApprovalsClient.getBatch(id as string);
      void queryClient.invalidateQueries({ queryKey: documentQueries.staffQueueAll() });
      return batch;
    },
    enabled: !!id,
    refetchInterval: (query) => (inProgress(query.state.data) ? PROGRESS_REFRESH_MS : false),
  });
}
