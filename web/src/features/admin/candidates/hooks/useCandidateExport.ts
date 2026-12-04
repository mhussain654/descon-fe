import { useMutation } from '@tanstack/react-query';
import {
  adminCandidateClient,
  type AdminCandidateError,
  type AdminCandidateListFilters,
  type AdminCandidateListSort,
} from '../../../../lib/admin-candidates-client';
import { triggerBlobDownload } from '../../reports/triggerBlobDownload';

interface ExportVariables {
  filters: AdminCandidateListFilters;
  sort: AdminCandidateListSort | undefined;
}

/** Downloads the filtered candidate list as CSV and saves it. A mutation: a one-off action with nothing to cache. */
export function useCandidateExport() {
  return useMutation<void, AdminCandidateError, ExportVariables>({
    mutationFn: async ({ filters, sort }) => {
      const result = await adminCandidateClient.exportCandidates(filters, sort);
      triggerBlobDownload(result.blob, result.filename);
    },
  });
}
