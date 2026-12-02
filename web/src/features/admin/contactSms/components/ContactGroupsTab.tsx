import { useState, type FormEvent } from 'react';
import { Plus, Users } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Card, ConfirmDialog, DataTable, Dialog, DialogContent, DialogFooter, EmptyState, Input, ValidationMessage, toast, type DataTableColumn } from '../../../../design-system';
import type { AdminContactSmsError, ContactGroup } from '../../../../lib/admin-contact-sms-client';
import { BULK_SMS_ERROR_KEYS } from '../../../../../../shared/adminBulkSms/errorMessages';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useContactGroups, useCreateGroup, useDeleteGroup, useRenameGroup } from '../hooks/useContactSms';

export function contactSmsErrorMessage(error: AdminContactSmsError | null, t: (key: TranslationKey) => string): string | undefined {
  return error ? error.message || t(BULK_SMS_ERROR_KEYS[error.code] as TranslationKey) : undefined;
}

/** The groups, like WhatsApp groups: create, rename, delete (contacts stay), and open one to see and text its members. */
export function ContactGroupsTab({ onOpenGroup }: { onOpenGroup: (id: string) => void }) {
  const { t, language } = useLanguage();
  const groups = useContactGroups();
  const create = useCreateGroup();
  const rename = useRenameGroup();
  const remove = useDeleteGroup();
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState<ContactGroup | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleting, setDeleting] = useState<ContactGroup | null>(null);
  const number = (value: number) => formatNumber(value, language);

  const submitNew = (event: FormEvent) => {
    event.preventDefault();
    if (!newName.trim()) return;
    create.mutate(newName.trim(), {
      onSuccess: () => {
        setNewName('');
        toast.success(t('adminContactSmsGroupCreated'));
      },
    });
  };

  const columns: DataTableColumn<ContactGroup>[] = [
    {
      key: 'name',
      header: t('adminContactSmsColumnGroup'),
      render: (group) => (
        <button type="button" onClick={() => onOpenGroup(group.id)} className="font-medium text-brand hover:underline">
          {group.name}
        </button>
      ),
    },
    { key: 'members', header: t('adminContactSmsColumnMembers'), render: (group) => number(group.memberCount) },
    { key: 'by', header: t('adminContactSmsColumnBy'), render: (group) => (group.createdBy ? staffActorLabel(group.createdBy, t) : '—') },
    { key: 'updated', header: t('adminContactSmsColumnUpdated'), render: (group) => formatDate(group.updatedAt, language, { dateStyle: 'medium', timeStyle: 'short' }) },
    {
      key: 'actions',
      header: t('adminContactSmsColumnActions'),
      render: (group) => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => onOpenGroup(group.id)}>
            {t('adminContactSmsViewMembers')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              rename.reset();
              setRenameValue(group.name);
              setRenaming(group);
            }}
          >
            {t('adminContactSmsRename')}
          </Button>
          <Button
            size="sm"
            variant="destructive"
            onClick={() => {
              remove.reset();
              setDeleting(group);
            }}
          >
            {t('adminContactSmsDelete')}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <Card className="mb-5 p-5">
        <h2 className="font-semibold text-text-primary">{t('adminContactSmsNewGroupTitle')}</h2>
        <p className="mb-4 text-xs text-text-secondary">{t('adminContactSmsNewGroupDescription')}</p>
        <form className="flex flex-col gap-3 sm:flex-row sm:items-start" onSubmit={submitNew}>
          <div className="flex-1">
            <Input
              label={t('adminContactSmsGroupNameLabel')}
              placeholder={t('adminContactSmsGroupNamePlaceholder')}
              value={newName}
              maxLength={80}
              onChange={(event) => setNewName(event.target.value)}
              errorMessage={contactSmsErrorMessage(create.error, t)}
            />
          </div>
          <Button type="submit" className="sm:mt-6" disabled={!newName.trim()} loading={create.isPending}>
            <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t('adminContactSmsCreateGroup')}
          </Button>
        </form>
      </Card>

      <QueryStateView query={groups}>
        {(groups.data ?? []).length === 0 ? (
          <EmptyState title={t('adminContactSmsNoGroupsTitle')} description={t('adminContactSmsNoGroupsDescription')} />
        ) : (
          <>
            <div className="mb-3 flex items-center gap-2 px-1 text-sm text-text-secondary">
              <Users className="h-4 w-4 text-brand" aria-hidden="true" />
              <strong className="font-semibold text-text-primary">{number(groups.data?.length ?? 0)}</strong>
            </div>
            <Card noPadding className="min-w-0 overflow-hidden">
              <DataTable columns={columns} rows={groups.data ?? []} getRowId={(group) => group.id} />
            </Card>
          </>
        )}
      </QueryStateView>

      <Dialog open={renaming !== null} onOpenChange={(open) => (!open && !rename.isPending ? setRenaming(null) : undefined)}>
        <DialogContent title={t('adminContactSmsRenameTitle')} closeLabel={t('dsClose')}>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!renaming || !renameValue.trim()) return;
              rename.mutate({ id: renaming.id, name: renameValue.trim() }, { onSuccess: () => setRenaming(null) });
            }}
          >
            <Input
              label={t('adminContactSmsGroupNameLabel')}
              value={renameValue}
              maxLength={80}
              onChange={(event) => setRenameValue(event.target.value)}
              errorMessage={contactSmsErrorMessage(rename.error, t)}
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenaming(null)} disabled={rename.isPending}>
                {t('dsDialogCancel')}
              </Button>
              <Button type="submit" loading={rename.isPending} disabled={!renameValue.trim()}>
                {t('save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title={t('adminContactSmsDeleteTitle')}
        description={deleting ? interpolate(t('adminContactSmsDeleteDescription'), { name: deleting.name, count: number(deleting.memberCount) }) : ''}
        confirmLabel={t('adminContactSmsDelete')}
        cancelLabel={t('dsDialogCancel')}
        closeLabel={t('dsClose')}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
        isConfirming={remove.isPending}
      >
        {remove.error ? <ValidationMessage>{contactSmsErrorMessage(remove.error, t)}</ValidationMessage> : null}
      </ConfirmDialog>
    </>
  );
}
