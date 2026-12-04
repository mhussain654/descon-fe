// Downloads one of the admin lists as CSV (GET .../export). Shared by the staff
// clients; each one maps a failure with its own error type.
import type { ApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';

/** A large list takes longer to write than the usual request timeout allows. */
const EXPORT_TIMEOUT_MS = 120_000;

export interface CsvExportFile {
  blob: Blob;
  filename: string;
}

export interface DownloadStaffCsvOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  getLocale: () => 'en' | 'ur';
  /** Path with its query string. */
  path: string;
  /** Used when the API's file name cannot be read (Content-Disposition is not CORS-exposed), without date or extension. */
  name: string;
}

/** Resolves to null when there is no signed-in staff session to download with. */
export async function downloadStaffCsv({ apiClient, staffAuthClient, getLocale, path, name }: DownloadStaffCsvOptions): Promise<CsvExportFile | null> {
  const result = await staffAuthClient.authenticatedDataRequest((token) =>
    apiClient.getBinaryFile(path, {
      headers: { Authorization: `Bearer ${token}`, 'X-Locale': getLocale() },
      timeoutMs: EXPORT_TIMEOUT_MS,
    })
  );
  if (!result) return null;
  return { blob: result.blob, filename: result.filename ?? `${name}-${new Date().toISOString().slice(0, 10)}.csv` };
}
