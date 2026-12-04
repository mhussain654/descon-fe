// Contact SMS (developers only), wired to the backend documented in
// descon-be's openapi.yaml:
//   GET/POST          /api/v1/admin/sms_contact_groups
//   PATCH/DELETE      /api/v1/admin/sms_contact_groups/{id}
//   DELETE            /api/v1/admin/sms_contact_groups/{group_id}/members/{contact_id}
//   GET/POST          /api/v1/admin/sms_contact_imports, GET .../{id}/rows
//   GET/POST          /api/v1/admin/sms_contacts, GET /api/v1/admin/sms_contacts/templates
//   PATCH/DELETE      /api/v1/admin/sms_contacts/{id}
//   GET/POST          /api/v1/admin/sms_contact_batches
//
// A contact book of people who are not candidates -- one contact per mobile
// number -- grouped like WhatsApp groups. A developer adds, edits and deletes
// contacts like on a phone, or uploads an Excel or CSV
// file into a group, then texts one or several groups, anyone matching a
// filter, or only the contacts they tick -- sent one by one, a few seconds
// apart, in the same queue as candidate Bulk SMS. Web-only.

import type { BulkSmsBatch, BulkSmsPagination, BulkSmsTemplate } from '../adminBulkSms/types';
import type { SmsLocale } from '../adminCandidateSms/types';
import type { StaffActorRef } from '../staffActors/staffActor';

export type ContactSmsTemplate = BulkSmsTemplate;
export type ContactSmsBatch = BulkSmsBatch;

export interface ContactGroup {
  id: string;
  name: string;
  memberCount: number;
  createdBy: StaffActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContactImport {
  id: string;
  sourceFilename: string;
  /** `id` is null once the group has been deleted; the name stays. */
  group: { id: string | null; name: string };
  totalRows: number;
  validRows: number;
  invalidRows: number;
  /** Numbers the contact book did not have yet. */
  newContacts: number;
  createdBy: StaffActorRef | null;
  createdAt: string;
}

export type ImportRowStatus = 'valid' | 'invalid';
export type ImportRowErrorCode = 'mobile_number_missing' | 'mobile_number_invalid' | 'duplicate_mobile_number';

export interface ContactImportRow {
  rowNumber: number;
  /** +92... for a valid row; what the file had for an invalid one. */
  mobileNumber: string;
  fullName?: string;
  status: ImportRowStatus;
  errorCode?: ImportRowErrorCode;
}

export type ContactSmsState = 'not_sent' | 'queued' | 'sent';
export type ContactSentFilter = 'not_sent' | 'sent' | 'all';

export interface Contact {
  id: string;
  mobileNumber: string;
  fullName?: string;
  cnic?: string;
  passportNumber?: string;
  campaignName?: string;
  groups: { id: string; name: string }[];
  /** Only with a chosen message. */
  smsState?: ContactSmsState;
}

/** One contact as typed in the add or edit pop-up. A blank value is not saved. */
export interface ContactInput {
  mobileNumber: string;
  fullName: string;
  cnic: string;
  passportNumber: string;
  campaignName: string;
  groupIds: string[];
}

export interface ContactsQuery {
  /** None = the whole contact book. */
  groupIds: string[];
  search?: string;
  campaign?: string;
  messageCode?: string;
  sent: ContactSentFilter;
  page: number;
  pageSize: number;
}

export interface ContactsSummary {
  matching: number;
  /** The rest only with a chosen message. */
  sent?: number;
  remaining?: number;
  /** Left out of a message that uses the name, for having no name. */
  missingName?: number;
}

export interface ContactsResult {
  contacts: Contact[];
  pagination: BulkSmsPagination;
  summary: ContactsSummary;
  campaigns: string[];
  batchLimit: number;
  perMinute: number;
}

export interface StartContactSmsInput {
  messageCode: string;
  locale: SmsLocale;
  limit: number;
  groupIds: string[];
  search?: string;
  campaign?: string;
  /** Only these ticked contacts; left out to send to all matching. */
  contactIds?: string[];
  idempotencyKey: string;
}

export type ContactImportGroup = { groupId: string } | { groupName: string };

export type AdminContactSmsErrorCode =
  | 'VALIDATION_FAILED'
  | 'FORBIDDEN'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'NOT_FOUND'
  | 'NOTHING_TO_SEND'
  | 'IDEMPOTENCY_CONFLICT'
  | 'MISSING_IDEMPOTENCY_KEY'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AdminContactSmsError {
  code: AdminContactSmsErrorCode;
  /** Already-localized server message, when the backend provided one. */
  message?: string;
  field?: string;
}

export interface AdminContactSmsClient {
  listGroups(): Promise<ContactGroup[]>;
  createGroup(name: string): Promise<ContactGroup>;
  renameGroup(id: string, name: string): Promise<ContactGroup>;
  deleteGroup(id: string): Promise<void>;
  removeMember(groupId: string, contactId: string): Promise<void>;
  listImports(): Promise<ContactImport[]>;
  uploadImport(file: File, group: ContactImportGroup): Promise<ContactImport>;
  listImportRows(id: string, query: { status?: ImportRowStatus; page: number; pageSize: number }): Promise<{ rows: ContactImportRow[]; pagination: BulkSmsPagination }>;
  listContacts(query: ContactsQuery): Promise<ContactsResult>;
  createContact(input: ContactInput): Promise<Contact>;
  updateContact(id: string, input: ContactInput): Promise<Contact>;
  deleteContact(id: string): Promise<void>;
  listTemplates(): Promise<ContactSmsTemplate[]>;
  listBatches(): Promise<ContactSmsBatch[]>;
  startBatch(input: StartContactSmsInput): Promise<ContactSmsBatch>;
}
