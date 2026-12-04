import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { adminContactSmsClient } from '../../../../lib/admin-contact-sms-client';
import type {
  AdminContactSmsError,
  Contact,
  ContactGroup,
  ContactImport,
  ContactImportGroup,
  ContactInput,
  ContactImportRow,
  ContactsQuery,
  ContactsResult,
  ContactSmsBatch,
  ContactSmsTemplate,
  ImportRowStatus,
  StartContactSmsInput,
} from '../../../../lib/admin-contact-sms-client';
import type { BulkSmsPagination } from '../../../../lib/admin-bulk-sms-client';
import { adminContactSmsQueries } from '../../../../../../shared/queryKeys/adminContactSmsQueries';

export const CONTACTS_PAGE_SIZE = 50;

/** A fresh Idempotency-Key, minted each time the confirm dialog opens: a retry inside it replays the same batch. */
export function newContactSmsIdempotencyKey(): string {
  return `admin-contact-sms-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Any change to the contact book or groups refreshes everything Contact SMS shows. */
function useRefreshAll() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: adminContactSmsQueries.all });
}

export function useContactGroups() {
  const { language } = useLanguage();
  return useQuery<ContactGroup[], AdminContactSmsError>({
    queryKey: adminContactSmsQueries.groups(language),
    queryFn: () => adminContactSmsClient.listGroups(),
  });
}

export function useCreateGroup() {
  const refresh = useRefreshAll();
  return useMutation<ContactGroup, AdminContactSmsError, string>({ mutationFn: (name) => adminContactSmsClient.createGroup(name), onSuccess: refresh });
}

export function useRenameGroup() {
  const refresh = useRefreshAll();
  return useMutation<ContactGroup, AdminContactSmsError, { id: string; name: string }>({
    mutationFn: ({ id, name }) => adminContactSmsClient.renameGroup(id, name),
    onSuccess: refresh,
  });
}

export function useDeleteGroup() {
  const refresh = useRefreshAll();
  return useMutation<void, AdminContactSmsError, string>({ mutationFn: (id) => adminContactSmsClient.deleteGroup(id), onSuccess: refresh });
}

export function useRemoveMember() {
  const refresh = useRefreshAll();
  return useMutation<void, AdminContactSmsError, { groupId: string; contactId: string }>({
    mutationFn: ({ groupId, contactId }) => adminContactSmsClient.removeMember(groupId, contactId),
    onSuccess: refresh,
  });
}

/** Adds a contact, or with an `id` saves changes to that one. */
export function useSaveContact() {
  const refresh = useRefreshAll();
  return useMutation<Contact, AdminContactSmsError, { id?: string; input: ContactInput }>({
    mutationFn: ({ id, input }) => (id ? adminContactSmsClient.updateContact(id, input) : adminContactSmsClient.createContact(input)),
    onSuccess: refresh,
  });
}

export function useDeleteContact() {
  const refresh = useRefreshAll();
  return useMutation<void, AdminContactSmsError, string>({ mutationFn: (id) => adminContactSmsClient.deleteContact(id), onSuccess: refresh });
}

export function useContactImports() {
  const { language } = useLanguage();
  return useQuery<ContactImport[], AdminContactSmsError>({
    queryKey: adminContactSmsQueries.imports(language),
    queryFn: () => adminContactSmsClient.listImports(),
  });
}

export function useUploadContacts() {
  const refresh = useRefreshAll();
  return useMutation<ContactImport, AdminContactSmsError, { file: File; group: ContactImportGroup }>({
    mutationFn: ({ file, group }) => adminContactSmsClient.uploadImport(file, group),
    onSuccess: refresh,
  });
}

export function useImportRows(id: string | null, status: ImportRowStatus | '', page: number) {
  const { language } = useLanguage();
  return useQuery<{ rows: ContactImportRow[]; pagination: BulkSmsPagination }, AdminContactSmsError>({
    queryKey: adminContactSmsQueries.importRows(language, id ?? '', status, page),
    queryFn: () => adminContactSmsClient.listImportRows(id ?? '', { status: status || undefined, page, pageSize: CONTACTS_PAGE_SIZE }),
    enabled: id !== null,
    placeholderData: keepPreviousData,
  });
}

export function useContacts(query: ContactsQuery) {
  const { language } = useLanguage();
  return useQuery<ContactsResult, AdminContactSmsError>({
    queryKey: adminContactSmsQueries.contacts(language, query),
    queryFn: () => adminContactSmsClient.listContacts(query),
    placeholderData: keepPreviousData,
  });
}

export function useContactSmsTemplates() {
  const { language } = useLanguage();
  return useQuery<ContactSmsTemplate[], AdminContactSmsError>({
    queryKey: adminContactSmsQueries.templates(language),
    queryFn: () => adminContactSmsClient.listTemplates(),
  });
}

/** Recent contact batches; refreshes while one is still sending. */
export function useContactSmsBatches() {
  const { language } = useLanguage();
  return useQuery<ContactSmsBatch[], AdminContactSmsError>({
    queryKey: adminContactSmsQueries.batches(language),
    queryFn: () => adminContactSmsClient.listBatches(),
    refetchInterval: (query) => (query.state.data?.some((batch) => batch.counts.pending > 0) ? 10_000 : false),
  });
}

export function useStartContactSms() {
  const refresh = useRefreshAll();
  return useMutation<ContactSmsBatch, AdminContactSmsError, StartContactSmsInput>({
    mutationFn: (input) => adminContactSmsClient.startBatch(input),
    onSuccess: refresh,
  });
}
