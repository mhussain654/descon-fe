import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { adminDocumentDownloadsClient } from '../../../../lib/admin-document-downloads-client';
import type {
  AdminDocumentDownloadsError,
  ArchiveFile,
  CreateDocumentDownloadInput,
  DocumentDownload,
  DocumentDownloadCandidatePage,
  DocumentDownloadFilters,
  DocumentDownloadPage,
} from '../../../../lib/admin-document-downloads-client';
import { adminDocumentDownloadsQueries } from '../../../../../../shared/queryKeys/adminDocumentDownloadsQueries';

/** How often the history refreshes while a ZIP is being prepared. */
export const PROGRESS_REFRESH_MS = 3_000;

export function useDocumentDownloadCandidates(filters: DocumentDownloadFilters, page: number) {
  const { language } = useLanguage();
  return useQuery<DocumentDownloadCandidatePage, AdminDocumentDownloadsError>({
    queryKey: adminDocumentDownloadsQueries.candidates(language, filters, page),
    queryFn: () => adminDocumentDownloadsClient.listCandidates(filters, page),
    placeholderData: keepPreviousData,
  });
}

/** Refreshes itself while any ZIP on the page is still being prepared, to show its progress. */
export function useDocumentDownloadHistory(page: number) {
  const { language } = useLanguage();
  return useQuery<DocumentDownloadPage, AdminDocumentDownloadsError>({
    queryKey: adminDocumentDownloadsQueries.history(language, page),
    queryFn: () => adminDocumentDownloadsClient.list(page),
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data?.downloads.some((download) => download.status === 'queued' || download.status === 'building') ? PROGRESS_REFRESH_MS : false,
  });
}

/** A fresh Idempotency-Key per click: a retry of that request never asks twice. */
export function newDocumentDownloadIdempotencyKey(): string {
  return `admin-document-download-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useCreateDocumentDownload() {
  const queryClient = useQueryClient();
  return useMutation<DocumentDownload[], AdminDocumentDownloadsError, CreateDocumentDownloadInput>({
    mutationFn: (input) => adminDocumentDownloadsClient.create(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminDocumentDownloadsQueries.historyAll }),
  });
}

/** Deletes a ready ZIP's file now, to free the disk. */
export function useDeleteDocumentDownload() {
  const queryClient = useQueryClient();
  return useMutation<DocumentDownload, AdminDocumentDownloadsError, string>({
    mutationFn: (id) => adminDocumentDownloadsClient.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminDocumentDownloadsQueries.historyAll }),
  });
}

/** Asks again for a failed, expired or deleted ZIP; a fresh Idempotency-Key per click. */
export function useRetryDocumentDownload() {
  const queryClient = useQueryClient();
  return useMutation<DocumentDownload, AdminDocumentDownloadsError, string>({
    mutationFn: (id) => adminDocumentDownloadsClient.retry(id, newDocumentDownloadIdempotencyKey()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminDocumentDownloadsQueries.historyAll }),
  });
}

export function useDocumentDownloadAccess() {
  return useMutation<{ url: string; expiresAt: string }, AdminDocumentDownloadsError, string>({
    mutationFn: (id) => adminDocumentDownloadsClient.access(id),
  });
}

export function useCandidateDocumentArchive() {
  return useMutation<ArchiveFile, AdminDocumentDownloadsError, string>({
    mutationFn: (candidateId) => adminDocumentDownloadsClient.candidateArchive(candidateId),
  });
}
