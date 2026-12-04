import { useState } from 'react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Dialog, DialogContent, DialogFooter, Input, ValidationMessage } from '../../../../design-system';
import type { Contact, ContactGroup, ContactInput } from '../../../../lib/admin-contact-sms-client';
import { useSaveContact } from '../hooks/useContactSms';
import { contactSmsErrorMessage } from './contactSmsErrors';
import { GroupMultiSelect } from './GroupMultiSelect';

/** The server keeps at most this much of each value, as for an uploaded file. */
const VALUE_LIMIT = 100;

interface ContactFormDialogProps {
  /** The contact being edited; none = a new one. */
  contact?: Contact;
  groups: ContactGroup[];
  /** Groups a new contact starts in: those being viewed. */
  initialGroupIds?: string[];
  onClose: () => void;
  onSaved: (added: boolean) => void;
}

/** Add or edit one contact, like on a phone: only the mobile number is required. Mounted only while open. */
export function ContactFormDialog({ contact, groups, initialGroupIds = [], onClose, onSaved }: ContactFormDialogProps) {
  const { t } = useLanguage();
  const save = useSaveContact();
  const [input, setInput] = useState<ContactInput>(() => ({
    mobileNumber: contact?.mobileNumber ?? '',
    fullName: contact?.fullName ?? '',
    cnic: contact?.cnic ?? '',
    passportNumber: contact?.passportNumber ?? '',
    campaignName: contact?.campaignName ?? '',
    groupIds: contact ? contact.groups.map((group) => group.id) : initialGroupIds,
  }));
  const set = (field: Exclude<keyof ContactInput, 'groupIds'>) => (event: { target: { value: string } }) =>
    setInput((current) => ({ ...current, [field]: event.target.value }));
  const complete = input.mobileNumber.trim() !== '';

  return (
    <Dialog open onOpenChange={(open) => (!open && !save.isPending ? onClose() : undefined)}>
      <DialogContent
        title={t(contact ? 'adminContactSmsEditContactTitle' : 'adminContactSmsAddContact')}
        description={t('adminContactSmsContactFormDescription')}
        closeLabel={t('dsClose')}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!complete) return;
            save.mutate({ id: contact?.id, input }, { onSuccess: () => onSaved(!contact) });
          }}
        >
          <Input label={t('adminContactSmsColumnMobile')} dir="ltr" inputMode="tel" placeholder="0300 1234567" value={input.mobileNumber} onChange={set('mobileNumber')} required autoFocus />
          <Input label={t('adminContactSmsColumnName')} value={input.fullName} maxLength={VALUE_LIMIT} onChange={set('fullName')} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label={t('adminContactSmsColumnCnic')} dir="ltr" value={input.cnic} maxLength={VALUE_LIMIT} onChange={set('cnic')} />
            <Input label={t('adminContactSmsColumnPassport')} dir="ltr" value={input.passportNumber} maxLength={VALUE_LIMIT} onChange={set('passportNumber')} />
          </div>
          <Input label={t('adminContactSmsColumnCampaign')} value={input.campaignName} maxLength={VALUE_LIMIT} onChange={set('campaignName')} />
          <GroupMultiSelect
            groups={groups}
            value={input.groupIds}
            onChange={(groupIds) => setInput((current) => ({ ...current, groupIds }))}
            emptyLabel={t('adminContactSmsNoGroup')}
            hint={null}
          />
          {save.error ? <ValidationMessage tone="error">{contactSmsErrorMessage(save.error, t)}</ValidationMessage> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
              {t('dsDialogCancel')}
            </Button>
            <Button type="submit" loading={save.isPending} disabled={!complete}>
              {t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
