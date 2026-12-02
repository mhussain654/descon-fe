import { useEffect, useState, type FormEvent } from 'react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Dialog, DialogContent, DialogFooter, Input, toast } from '../../../../design-system';
import type { ContactGroup } from '../../../../lib/admin-contact-sms-client';
import { useCreateGroup } from '../hooks/useContactSms';
import { contactSmsErrorMessage } from './contactSmsErrors';

interface NewGroupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the new group, so a caller (the import form) can select it straight away. */
  onCreated?: (group: ContactGroup) => void;
}

/** "New group" pop-up, used on the Groups tab and next to the import form's group picker. */
export function NewGroupDialog({ open, onOpenChange, onCreated }: NewGroupDialogProps) {
  const { t } = useLanguage();
  const create = useCreateGroup();
  const [name, setName] = useState('');

  useEffect(() => {
    if (!open) return;
    setName('');
    create.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset the form each time it opens
  }, [open]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    create.mutate(name.trim(), {
      onSuccess: (group) => {
        toast.success(t('adminContactSmsGroupCreated'));
        onOpenChange(false);
        onCreated?.(group);
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!create.isPending ? onOpenChange(next) : undefined)}>
      <DialogContent title={t('adminContactSmsNewGroupTitle')} description={t('adminContactSmsNewGroupDescription')} closeLabel={t('dsClose')}>
        <form className="space-y-4" onSubmit={submit}>
          <Input
            label={t('adminContactSmsGroupNameLabel')}
            placeholder={t('adminContactSmsGroupNamePlaceholder')}
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            errorMessage={contactSmsErrorMessage(create.error, t)}
            autoFocus
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={create.isPending}>
              {t('dsDialogCancel')}
            </Button>
            <Button type="submit" loading={create.isPending} disabled={!name.trim()}>
              {t('adminContactSmsCreateGroup')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
