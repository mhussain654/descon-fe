import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { adminBulkStageUpdatesClient } from '../../../../lib/admin-bulk-stage-updates-client';
import type {
  AdminBulkStageUpdatesError,
  BulkStageCandidatePage,
  BulkStageChoice,
  BulkStageFilters,
  BulkStagePreview,
  BulkStageUpdate,
  BulkStageUpdatePage,
} from '../../../../lib/admin-bulk-stage-updates-client';
import { adminBulkStageUpdatesQueries } from '../../../../../../shared/queryKeys/adminBulkStageUpdatesQueries';

/** How often a move in progress refreshes. */
export const PROGRESS_REFRESH_MS = 2_000;

const inProgress = (update?: BulkStageUpdate) => !!update && update.status !== 'completed';

export function useBulkStageCandidates(filters: BulkStageFilters, page: number) {
  const { language } = useLanguage();
  return useQuery<BulkStageCandidatePage, AdminBulkStageUpdatesError>({
    queryKey: adminBulkStageUpdatesQueries.candidates(language, filters, page),
    queryFn: () => adminBulkStageUpdatesClient.listCandidates(filters, page),
    placeholderData: keepPreviousData,
  });
}

/** The history; refreshes itself while any move on the page is still running. */
export function useBulkStageUpdateHistory(page: number, enabled = true) {
  const { language } = useLanguage();
  return useQuery<BulkStageUpdatePage, AdminBulkStageUpdatesError>({
    queryKey: adminBulkStageUpdatesQueries.history(language, page),
    queryFn: () => adminBulkStageUpdatesClient.list(page),
    placeholderData: keepPreviousData,
    enabled,
    refetchInterval: (query) => (query.state.data?.updates.some(inProgress) ? PROGRESS_REFRESH_MS : false),
  });
}

/** One move with each candidate's result; refreshes itself until it is done. */
export function useBulkStageUpdate(id: string | undefined) {
  const { language } = useLanguage();
  const queryClient = useQueryClient();
  return useQuery<BulkStageUpdate, AdminBulkStageUpdatesError>({
    queryKey: adminBulkStageUpdatesQueries.detail(language, id ?? ''),
    queryFn: async () => {
      const update = await adminBulkStageUpdatesClient.get(id as string);
      // Moved candidates leave the list, so it is fetched again as the move goes on.
      void queryClient.invalidateQueries({ queryKey: adminBulkStageUpdatesQueries.candidatesAll });
      if (!inProgress(update)) void queryClient.invalidateQueries({ queryKey: adminBulkStageUpdatesQueries.historyAll });
      return update;
    },
    enabled: !!id,
    refetchInterval: (query) => (inProgress(query.state.data) ? PROGRESS_REFRESH_MS : false),
  });
}

export function useBulkStagePreview() {
  return useMutation<BulkStagePreview, AdminBulkStageUpdatesError, BulkStageChoice>({
    mutationFn: (choice) => adminBulkStageUpdatesClient.preview(choice),
  });
}

/** A fresh Idempotency-Key per confirm: a retry of that request never moves anyone twice. */
export function newBulkStageUpdateIdempotencyKey(): string {
  return `admin-bulk-stage-update-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useCreateBulkStageUpdate() {
  const queryClient = useQueryClient();
  return useMutation<BulkStageUpdate, AdminBulkStageUpdatesError, { choice: BulkStageChoice; idempotencyKey: string }>({
    mutationFn: ({ choice, idempotencyKey }) => adminBulkStageUpdatesClient.create(choice, idempotencyKey),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminBulkStageUpdatesQueries.all }),
  });
}
