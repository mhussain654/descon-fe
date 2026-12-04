import { useEffect, useMemo, useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Card, ConfirmDialog, DataTable, EmptyState, Input, Pagination, Select, toast, ValidationMessage, type DataTableColumn } from '../../../../design-system';
import type { Contact } from '../../../../lib/admin-contact-sms-client';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useDebouncedValue } from '../../documentReviews/hooks/useDebouncedValue';
import { CONTACTS_PAGE_SIZE, useContactGroups, useContacts, useDeleteContact } from '../hooks/useContactSms';
import { ContactFormDialog } from './ContactFormDialog';
import { contactSmsErrorMessage } from './contactSmsErrors';
import { GroupMultiSelect } from './GroupMultiSelect';

const dash = <span className="text-text-tertiary">—</span>;

/**
 * The contact book like a phone's: everyone, narrowed by group, name or number
 * and campaign; add a contact, edit one or delete it.
 */
export function ContactsTab({ groupIds, onGroupsChange }: { groupIds: string[]; onGroupsChange: (groupIds: string[]) => void }) {
  const { t, language } = useLanguage();
  const groups = useContactGroups();
  const remove = useDeleteContact();
  const [searchDraft, setSearchDraft] = useState('');
  const search = useDebouncedValue(searchDraft.trim(), 400);
  const [campaign, setCampaign] = useState('');
  const [page, setPage] = useState(1);
  /** `'new'` while adding. */
  const [editing, setEditing] = useState<Contact | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Contact | null>(null);
  const number = (value: number) => formatNumber(value, language);

  const groupKey = groupIds.join(',');
  const query = useMemo(
    () => ({ groupIds, search: search || undefined, campaign: campaign || undefined, sent: 'all' as const, page, pageSize: CONTACTS_PAGE_SIZE }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- groupIds is compared by value through groupKey
    [groupKey, search, campaign, page]
  );
  const contacts = useContacts(query);
  const result = contacts.data;
  const rows = result?.contacts ?? [];
  const totalPages = result?.pagination.totalPages ?? 1;
  const filtered = groupIds.length > 0 || search !== '' || campaign !== '';

  useEffect(() => setPage(1), [groupKey, search, campaign]);
  // Deleting the only contact on the last page leaves that page empty.
  useEffect(() => {
    if (totalPages > 0 && page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const columns: DataTableColumn<Contact>[] = [
    { key: 'name', header: t('adminContactSmsColumnName'), render: (contact) => contact.fullName ?? dash, phone: 'title' },
    { key: 'mobile', header: t('adminContactSmsColumnMobile'), render: (contact) => <span dir="ltr" className="whitespace-nowrap">{contact.mobileNumber}</span> },
    { key: 'cnic', header: t('adminContactSmsColumnCnic'), render: (contact) => (contact.cnic ? <span dir="ltr" className="whitespace-nowrap">{contact.cnic}</span> : dash) },
    { key: 'passport', header: t('adminContactSmsColumnPassport'), render: (contact) => (contact.passportNumber ? <span dir="ltr" className="whitespace-nowrap">{contact.passportNumber}</span> : dash) },
    { key: 'campaign', header: t('adminContactSmsColumnCampaign'), render: (contact) => contact.campaignName ?? dash },
    { key: 'groups', header: t('adminContactSmsColumnGroups'), render: (contact) => (contact.groups.length > 0 ? contact.groups.map((group) => group.name).join(', ') : dash) },
    {
      key: 'actions',
      header: t('adminContactSmsColumnActions'),
      render: (contact) => {
        const name = contact.fullName ?? contact.mobileNumber;
        return (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" aria-label={interpolate(t('adminContactSmsEditNamed'), { name })} onClick={() => setEditing(contact)}>
              {t('adminContactSmsEdit')}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              aria-label={interpolate(t('adminContactSmsDeleteNamed'), { name })}
              onClick={() => {
                remove.reset();
                setDeleting(contact);
              }}
            >
              {t('adminContactSmsDelete')}
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <>
      <Card className="mb-5 p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <GroupMultiSelect groups={groups.data ?? []} value={groupIds} onChange={onGroupsChange} disabled={groups.isPending} />
          <Input label={t('adminContactSmsSearchLabel')} placeholder={t('adminContactSmsSearchPlaceholder')} value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} />
          <Select
            label={t('adminContactSmsColumnCampaign')}
            value={campaign}
            onChange={(event) => setCampaign(event.target.value)}
            options={[{ value: '', label: t('adminContactSmsAllCampaigns') }, ...(result?.campaigns ?? []).map((name) => ({ value: name, label: name }))]}
          />
        </div>
      </Card>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2 text-sm text-text-secondary">
          <Users className="h-4 w-4 text-brand" aria-hidden="true" />
          <strong className="font-semibold text-text-primary">{number(result?.pagination.totalCount ?? 0)}</strong>
        </div>
        <Button onClick={() => setEditing('new')}>
          <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
          {t('adminContactSmsAddContact')}
        </Button>
      </div>

      <QueryStateView query={contacts}>
        {rows.length === 0 ? (
          <EmptyState title={t('adminContactSmsNoContactsTitle')} description={t(filtered ? 'adminContactSmsNoMatchDescription' : 'adminContactSmsBookEmptyDescription')} />
        ) : (
          <>
            <Card noPadding className="min-w-0 overflow-hidden">
              <DataTable columns={columns} rows={rows} getRowId={(contact) => contact.id} />
            </Card>
            {totalPages > 1 ? (
              <div className="mt-4">
                <Pagination page={result?.pagination.page ?? page} pageCount={totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
              </div>
            ) : null}
          </>
        )}
      </QueryStateView>

      {editing ? (
        <ContactFormDialog
          contact={editing === 'new' ? undefined : editing}
          groups={groups.data ?? []}
          initialGroupIds={groupIds}
          onClose={() => setEditing(null)}
          onSaved={(added) => {
            setEditing(null);
            toast.success(t(added ? 'adminContactSmsContactAdded' : 'adminContactSmsContactSaved'));
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title={t('adminContactSmsDeleteContactTitle')}
        description={deleting ? interpolate(t('adminContactSmsDeleteContactDescription'), { name: deleting.fullName ?? deleting.mobileNumber }) : ''}
        confirmLabel={t('adminContactSmsDelete')}
        confirmVariant="destructive"
        cancelLabel={t('dsDialogCancel')}
        closeLabel={t('dsClose')}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(null);
              toast.success(t('adminContactSmsContactDeleted'));
            },
          })
        }
        isConfirming={remove.isPending}
      >
        {remove.error ? <ValidationMessage>{contactSmsErrorMessage(remove.error, t)}</ValidationMessage> : null}
      </ConfirmDialog>
    </>
  );
}
