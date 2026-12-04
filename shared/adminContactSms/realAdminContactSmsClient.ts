// Real AdminContactSmsClient (see ./types.ts for the endpoints). Errors map to
// the same taxonomy as Bulk SMS (toBulkSmsError); templates and batches have
// the same shape as Bulk SMS's, so their mapping is shared too.
import type { ApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { toBatch, toBulkSmsError, toPagination, toTemplate } from '../adminBulkSms/realAdminBulkSmsClient';
import type { BatchResponse, TemplateResponse } from '../adminBulkSms/realAdminBulkSmsClient';
import { toStaffActorRef } from '../staffActors/staffActor';
import type {
  AdminContactSmsClient,
  AdminContactSmsError,
  Contact,
  ContactGroup,
  ContactInput,
  ContactImport,
  ContactImportRow,
  ContactsQuery,
  ContactsSummary,
  ContactSmsState,
  ImportRowErrorCode,
  ImportRowStatus,
} from './types';

interface GroupResponse {
  id: string;
  name: string;
  member_count: number;
  created_by: unknown;
  created_at: string;
  updated_at: string;
}

interface ImportResponse {
  id: string;
  source_filename: string;
  group: { id: string | null; name: string };
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  new_contacts: number;
  created_by: unknown;
  created_at: string;
}

interface ImportRowResponse {
  row_number: number;
  mobile_number: string;
  full_name: string | null;
  status: ImportRowStatus;
  error_code: ImportRowErrorCode | null;
}

interface ContactResponse {
  id: string;
  mobile_number: string;
  full_name: string | null;
  cnic: string | null;
  passport_number: string | null;
  campaign_name: string | null;
  groups: { id: string; name: string }[] | null;
  sms_state: ContactSmsState | null;
}

export interface RealAdminContactSmsClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  getLocale: () => 'en' | 'ur';
}

export function toGroup(data: GroupResponse): ContactGroup {
  return {
    id: data.id,
    name: data.name,
    memberCount: data.member_count ?? 0,
    createdBy: toStaffActorRef(data.created_by) ?? null,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export function toImport(data: ImportResponse): ContactImport {
  return {
    id: data.id,
    sourceFilename: data.source_filename,
    group: { id: data.group?.id ?? null, name: data.group?.name ?? '' },
    totalRows: data.total_rows,
    validRows: data.valid_rows,
    invalidRows: data.invalid_rows,
    newContacts: data.new_contacts ?? 0,
    createdBy: toStaffActorRef(data.created_by) ?? null,
    createdAt: data.created_at,
  };
}

function toImportRow(data: ImportRowResponse): ContactImportRow {
  return {
    rowNumber: data.row_number,
    mobileNumber: data.mobile_number,
    fullName: data.full_name ?? undefined,
    status: data.status,
    errorCode: data.error_code ?? undefined,
  };
}

function toContact(data: ContactResponse): Contact {
  return {
    id: data.id,
    mobileNumber: data.mobile_number,
    fullName: data.full_name ?? undefined,
    cnic: data.cnic ?? undefined,
    passportNumber: data.passport_number ?? undefined,
    campaignName: data.campaign_name ?? undefined,
    groups: Array.isArray(data.groups) ? data.groups : [],
    smsState: data.sms_state ?? undefined,
  };
}

/** Every value is sent, so emptying a field clears what was saved. */
function contactBody(input: ContactInput) {
  return {
    sms_contact: {
      mobile_number: input.mobileNumber,
      full_name: input.fullName,
      cnic: input.cnic,
      passport_number: input.passportNumber,
      campaign_name: input.campaignName,
      group_ids: input.groupIds,
    },
  };
}

function toSummary(raw: unknown): ContactsSummary {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const optional = (key: string) => (typeof value[key] === 'number' ? (value[key] as number) : undefined);
  return { matching: optional('matching') ?? 0, sent: optional('sent'), remaining: optional('remaining'), missingName: optional('missing_name') };
}

export function buildContactsQuery(query: ContactsQuery): string {
  const params = new URLSearchParams();
  query.groupIds.forEach((id) => params.append('group_ids[]', id));
  if (query.search) params.set('search', query.search);
  if (query.campaign) params.set('campaign', query.campaign);
  if (query.messageCode) {
    params.set('message_code', query.messageCode);
    params.set('sent', query.sent);
  }
  params.set('page[number]', String(query.page));
  params.set('page[size]', String(query.pageSize));
  return `?${params.toString()}`;
}

export function createAdminContactSmsClient(options: RealAdminContactSmsClientOptions): AdminContactSmsClient {
  const { apiClient, staffAuthClient, getLocale } = options;
  const headers = (token: string, extra: Record<string, string> = {}) => ({
    Authorization: `Bearer ${token}`,
    'X-Locale': getLocale(),
    ...extra,
  });

  async function guarded<T>(request: () => Promise<T>): Promise<T> {
    try {
      return await request();
    } catch (error) {
      throw toBulkSmsError(error) as AdminContactSmsError;
    }
  }

  function required<T>(data: T | undefined): T {
    if (data === undefined) throw { code: 'UNKNOWN' } satisfies AdminContactSmsError;
    return data;
  }

  const get = <T>(path: string) => staffAuthClient.authenticatedDataRequest((token) => apiClient.get<T>(path, { headers: headers(token) }));
  const groupsPath = '/admin/sms_contact_groups';
  const contactsPath = '/admin/sms_contacts';

  return {
    listGroups: () => guarded(async () => ((await get<GroupResponse[]>(groupsPath)) ?? []).map(toGroup)),

    createGroup: (name) =>
      guarded(async () =>
        toGroup(required(await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.post<GroupResponse>(groupsPath, { sms_contact_group: { name } }, { headers: headers(token) })
        )))
      ),

    renameGroup: (id, name) =>
      guarded(async () =>
        toGroup(required(await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.patch<GroupResponse>(`${groupsPath}/${encodeURIComponent(id)}`, { sms_contact_group: { name } }, { headers: headers(token) })
        )))
      ),

    deleteGroup: (id) =>
      guarded(async () => {
        await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.del<null>(`${groupsPath}/${encodeURIComponent(id)}`, { headers: headers(token) })
        );
      }),

    removeMember: (groupId, contactId) =>
      guarded(async () => {
        await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.del<null>(`${groupsPath}/${encodeURIComponent(groupId)}/members/${encodeURIComponent(contactId)}`, { headers: headers(token) })
        );
      }),

    listImports: () => guarded(async () => ((await get<ImportResponse[]>('/admin/sms_contact_imports')) ?? []).map(toImport)),

    uploadImport: (file, group) =>
      guarded(async () => {
        const form = new FormData();
        form.append('sms_contact_import[file]', file);
        if ('groupId' in group) form.append('sms_contact_import[group_id]', group.groupId);
        else form.append('sms_contact_import[group_name]', group.groupName);
        return toImport(required(await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.post<ImportResponse>('/admin/sms_contact_imports', form, { headers: headers(token) })
        )));
      }),

    listImportRows: (id, query) =>
      guarded(async () => {
        const params = new URLSearchParams();
        if (query.status) params.set('filter[status]', query.status);
        params.set('page[number]', String(query.page));
        params.set('page[size]', String(query.pageSize));
        const envelope = required(await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.getWithMeta<ImportRowResponse[]>(`/admin/sms_contact_imports/${encodeURIComponent(id)}/rows?${params.toString()}`, { headers: headers(token) })
        ));
        return {
          rows: Array.isArray(envelope.data) ? envelope.data.map(toImportRow) : [],
          pagination: toPagination((envelope.meta as { pagination?: unknown } | undefined)?.pagination),
        };
      }),

    listContacts: (query) =>
      guarded(async () => {
        const envelope = required(await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.getWithMeta<ContactResponse[]>(`/admin/sms_contacts${buildContactsQuery(query)}`, { headers: headers(token) })
        ));
        const meta = (envelope.meta ?? {}) as { pagination?: unknown; summary?: unknown; campaigns?: unknown; batch_limit?: unknown; per_minute?: unknown };
        return {
          contacts: Array.isArray(envelope.data) ? envelope.data.map(toContact) : [],
          pagination: toPagination(meta.pagination),
          summary: toSummary(meta.summary),
          campaigns: Array.isArray(meta.campaigns) ? meta.campaigns.filter((c): c is string => typeof c === 'string') : [],
          batchLimit: typeof meta.batch_limit === 'number' ? meta.batch_limit : 500,
          perMinute: typeof meta.per_minute === 'number' ? meta.per_minute : 20,
        };
      }),

    createContact: (input) =>
      guarded(async () =>
        toContact(required(await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.post<ContactResponse>(contactsPath, contactBody(input), { headers: headers(token) })
        )))
      ),

    updateContact: (id, input) =>
      guarded(async () =>
        toContact(required(await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.patch<ContactResponse>(`${contactsPath}/${encodeURIComponent(id)}`, contactBody(input), { headers: headers(token) })
        )))
      ),

    deleteContact: (id) =>
      guarded(async () => {
        await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.del<null>(`${contactsPath}/${encodeURIComponent(id)}`, { headers: headers(token) })
        );
      }),

    listTemplates: () => guarded(async () => ((await get<TemplateResponse[]>('/admin/sms_contacts/templates')) ?? []).map(toTemplate)),

    listBatches: () => guarded(async () => ((await get<BatchResponse[]>('/admin/sms_contact_batches')) ?? []).map(toBatch)),

    startBatch: (input) =>
      guarded(async () => {
        const body = {
          sms_batch: {
            message_code: input.messageCode,
            locale: input.locale,
            limit: input.limit,
            group_ids: input.groupIds,
            ...(input.search ? { search: input.search } : {}),
            ...(input.campaign ? { campaign: input.campaign } : {}),
            ...(input.contactIds && input.contactIds.length > 0 ? { contact_ids: input.contactIds } : {}),
          },
        };
        return toBatch(required(await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.post<BatchResponse>('/admin/sms_contact_batches', body, { headers: headers(token, { 'Idempotency-Key': input.idempotencyKey }) })
        )));
      }),
  };
}
