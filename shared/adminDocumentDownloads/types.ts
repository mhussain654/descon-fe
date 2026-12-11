// The admin Download documents page (`download_candidate_documents`, developers by default):
//   GET  /api/v1/admin/document_downloads/candidates
//   GET  /api/v1/admin/document_downloads           (history)
//   POST /api/v1/admin/document_downloads           (ask for a ZIP: one, or a part per 200 candidates)
//   GET  /api/v1/admin/document_downloads/{id}      (progress)
//   POST /api/v1/admin/document_downloads/{id}/access (a five-minute link)
//   POST /api/v1/admin/document_downloads/{id}/retry  (ask again for a failed, expired or deleted ZIP)
//   DELETE /api/v1/admin/document_downloads/{id}      (delete a ready ZIP's file now)
//   GET  /api/v1/admin/candidates/{id}/document_archive (one candidate's ZIP, at once)
import type { StaffActorRef } from '../staffActors/staffActor';

/** `all`: every submitted document not rejected; `verified`: verified ones only. */
export type DocumentSet = 'all' | 'verified';
/** `with_documents`: a file a ZIP would hold; `without_documents`: none; `pending`: a document awaits review; `verified`: all verified. */
export type DocumentStatusFilter = 'with_documents' | 'without_documents' | 'pending' | 'verified';
/** `with_documents`: only candidates with a file in the set; `everyone`: an empty folder for the rest. */
export type CandidateSet = 'with_documents' | 'everyone';
/** `expired`: past its two days; `deleted`: removed by staff sooner. */
export type DocumentDownloadStatus = 'queued' | 'building' | 'ready' | 'failed' | 'expired' | 'deleted';

export interface DocumentDownloadFilters {
  search?: string;
  stageCode?: string;
  countryCode?: string;
  craftCode?: string;
  documentStatus?: DocumentStatusFilter;
  /** Document type codes a ZIP holds, for every candidate chosen; none (or empty) means every type. */
  documentTypeCodes?: string[];
}

/** A document type to choose from, by its code; `name` in the request's language. */
export interface DocumentTypeOption {
  code: string;
  name: string;
}

export interface FileTotals {
  fileCount: number;
  byteSize: number;
}

/** A list's totals for one set, with how many candidates have at least one file in it. */
export interface SetTotals extends FileTotals {
  candidateCount: number;
}

export interface DocumentSizes {
  all: FileTotals;
  verified: FileTotals;
}

export interface DocumentDownloadCandidate {
  id: string;
  fullName: string;
  cnic: string;
  registrationNumber?: string;
  stageCode: string;
  country?: { code: string; name: string };
  craft?: { code: string; name: string };
  documents: DocumentSizes;
}

export interface DocumentDownloadCandidatePage {
  candidates: DocumentDownloadCandidate[];
  page: number;
  totalPages: number;
  /** Every match, not just this page. */
  totals: { candidateCount: number; all: SetTotals; verified: SetTotals };
  /** `secondsPerFile` and `bytesPerSecond` give the time estimate: it follows what goes in the ZIP, not the number of candidates. */
  /** A ZIP holds `maxCandidates`; a longer list comes as parts, at most `maxParts`. */
  limits: { maxCandidates: number; maxParts: number; secondsPerFile: number; bytesPerSecond: number; keptForHours: number };
  /** Every document type, by name: the choices for `documentTypeCodes`. */
  documentTypes: DocumentTypeOption[];
}

export interface DocumentDownload {
  id: string;
  status: DocumentDownloadStatus;
  documentSet: DocumentSet;
  candidateSet: CandidateSet;
  /** Shared by the parts of one request; the history shows them together. */
  groupId: string;
  /** Which part of its request this ZIP is: 1 of 1 unless the list was split. */
  partNumber: number;
  partCount: number;
  /** Names of the filters used (`chosen` for ticked candidates), never their values. */
  filterCodes: string[];
  /** The document types this ZIP holds; empty means every type. */
  documentTypes: DocumentTypeOption[];
  requestedBy?: StaffActorRef;
  candidateCount: number;
  processedCount: number;
  fileCount: number;
  byteSize?: number;
  estimatedByteSize: number;
  createdAt: string;
  completedAt?: string;
  expiresAt?: string;
}

export interface DocumentDownloadPage {
  downloads: DocumentDownload[];
  page: number;
  totalPages: number;
}

/** Everyone `filters` match, or only the ticked ones among them (`candidateIds`). The craft filter also names the ZIP; `filters.documentTypeCodes` narrows what goes in it. */
export interface CreateDocumentDownloadInput {
  documentSet: DocumentSet;
  candidateSet: CandidateSet;
  candidateIds?: string[];
  filters?: DocumentDownloadFilters;
  idempotencyKey: string;
}

export interface ArchiveFile {
  blob: Blob;
  filename: string;
}

export type AdminDocumentDownloadsErrorCode =
  | 'FORBIDDEN'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'VALIDATION_FAILED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AdminDocumentDownloadsError {
  code: AdminDocumentDownloadsErrorCode;
  message?: string;
}

export interface AdminDocumentDownloadsClient {
  listCandidates(filters: DocumentDownloadFilters, page: number): Promise<DocumentDownloadCandidatePage>;
  list(page: number): Promise<DocumentDownloadPage>;
  get(id: string): Promise<DocumentDownload>;
  /** The ZIPs asked for, one per part, in order. */
  create(input: CreateDocumentDownloadInput): Promise<DocumentDownload[]>;
  /** A path on the API host that downloads the ZIP for five minutes. */
  access(id: string): Promise<{ url: string; expiresAt: string }>;
  /** Deletes a ready ZIP's file at once; the row stays as `deleted`. */
  remove(id: string): Promise<DocumentDownload>;
  /** Asks again for a failed, expired or deleted ZIP: a new single ZIP of the same candidates and documents. */
  retry(id: string, idempotencyKey: string): Promise<DocumentDownload>;
  candidateArchive(candidateId: string): Promise<ArchiveFile>;
}
