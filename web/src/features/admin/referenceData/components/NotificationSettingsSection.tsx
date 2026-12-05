import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, Button, Card, Dialog, DialogContent, DialogFooter, EmptyState, Input, Textarea, ValidationMessage, toast } from '../../../../design-system';
import type { NotificationSettingInput, NotificationSettingRecord } from '../../../../lib/admin-reference-data-client';
import { useNotificationSettings, useUpdateNotificationSetting } from '../hooks/useReferenceDataAdmin';
import { ReferenceDataQueryState, referenceDataErrorMessage } from './ReferenceDataQueryState';

// The server's limits (CandidateNotificationSetting).
const TITLE_LIMIT = 80;
const BODY_LIMIT = 300;

/** The server lists them group by group, in the order a candidate meets them. */
function byGroup(rows: NotificationSettingRecord[]) {
  const groups = new Map<string, NotificationSettingRecord[]>();
  rows.forEach((row) => groups.set(row.group, [...(groups.get(row.group) ?? []), row]));
  return [...groups.values()];
}

/** Each automatic notification: whether it is listed in the app, pushed to the phone, and what it says. */
export function NotificationSettingsSection() {
  const { t } = useLanguage();
  const settings = useNotificationSettings();
  const [editing, setEditing] = useState<NotificationSettingRecord | null>(null);

  return (
    <Card className="p-4 sm:p-5">
      <h2 className="font-semibold text-text-primary">{t('adminRefDataNotifyTitle')}</h2>
      <p className="mb-4 text-xs text-text-secondary">{t('adminRefDataNotifyHelp')}</p>
      <ReferenceDataQueryState query={settings}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title={t('adminRefDataEmpty')} />
          ) : (
            <div className="space-y-6">
              {byGroup(rows).map((group) => (
                <section key={group[0].group} aria-labelledby={`notification-group-${group[0].group}`}>
                  <h3 id={`notification-group-${group[0].group}`} className="mb-2 text-sm font-semibold text-text-primary">
                    {group[0].groupLabel}
                  </h3>
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {group.map((row) => (
                      <NotificationRow key={row.code} row={row} onEdit={() => setEditing(row)} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )
        }
      </ReferenceDataQueryState>
      {editing ? <WordingDialog key={editing.code} setting={editing} onClose={() => setEditing(null)} /> : null}
    </Card>
  );
}

function NotificationRow({ row, onEdit }: { row: NotificationSettingRecord; onEdit: () => void }) {
  const { t, language } = useLanguage();
  // One per row, so saving a switch does not block the others.
  const update = useUpdateNotificationSetting();

  const toggle = (key: 'inApp' | 'push', label: string) => (
    <label className="flex items-center gap-2 text-sm text-text-primary">
      <input
        type="checkbox"
        className="h-4 w-4"
        aria-label={`${label}: ${row.label}`}
        checked={(update.isPending ? update.variables.input[key] : undefined) ?? row[key]}
        disabled={update.isPending}
        onChange={(event) =>
          update.mutate({ code: row.code, input: { [key]: event.target.checked } }, { onSuccess: () => toast.success(t('adminRefDataSaved')) })
        }
      />
      {label}
    </label>
  );

  return (
    <li className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-text-primary">
          {row.label}
          {row.reworded ? <Badge tone="info">{t('adminRefDataCustomName')}</Badge> : null}
        </p>
        <p className="mt-0.5 text-xs text-text-secondary">{row.title[language]}</p>
        {update.isError ? <ValidationMessage tone="error">{referenceDataErrorMessage(update.error, t('adminRefDataSaveError'))}</ValidationMessage> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-4">
        {toggle('inApp', t('adminRefDataNotifyInApp'))}
        {toggle('push', t('adminRefDataNotifyPush'))}
        <Button size="sm" variant="outline" aria-label={`${t('adminRefDataNotifyEdit')}: ${row.label}`} onClick={onEdit}>
          {t('adminRefDataNotifyEdit')}
        </Button>
      </div>
    </li>
  );
}

function wordingOf(setting: NotificationSettingRecord) {
  return {
    titleEn: setting.title.en,
    titleUr: setting.title.ur,
    bodyEn: setting.body.en,
    bodyUr: setting.body.ur,
    ...(setting.plainBody ? { plainBodyEn: setting.plainBody.en, plainBodyUr: setting.plainBody.ur } : {}),
  } satisfies NotificationSettingInput;
}

function WordingDialog({ setting, onClose }: { setting: NotificationSettingRecord; onClose: () => void }) {
  const { t } = useLanguage();
  const update = useUpdateNotificationSetting();
  const [form, setForm] = useState<NotificationSettingInput>(() => wordingOf(setting));
  const set = (key: keyof NotificationSettingInput) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const save = (input: NotificationSettingInput) =>
    update.mutate(
      { code: setting.code, input },
      {
        onSuccess: () => {
          toast.success(t('adminRefDataSaved'));
          onClose();
        },
      }
    );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save(form);
  };

  // Blank texts tell the server to drop the saved wording.
  const useBuiltIn = () => save(Object.fromEntries(Object.keys(wordingOf(setting)).map((key) => [key, ''])));

  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent size="wide" title={`${t('adminRefDataNotifyEditTitle')}: ${setting.label}`} description={t('adminRefDataNotifyEditHelp')} closeLabel={t('adminRefDataCancel')}>
        <form onSubmit={submit} className="space-y-4">
          {setting.placeholders.length > 0 ? (
            <p className="text-sm text-text-secondary">
              {t('adminRefDataNotifyPlaceholders')}{' '}
              <span className="font-mono text-text-primary" dir="ltr">
                {setting.placeholders.map((name) => `%{${name}}`).join('  ')}
              </span>
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <Input label={t('adminRefDataNotifyTitleEn')} value={form.titleEn} maxLength={TITLE_LIMIT} dir="ltr" lang="en" onChange={set('titleEn')} />
              <Textarea label={t('adminRefDataNotifyBodyEn')} value={form.bodyEn} maxLength={BODY_LIMIT} dir="ltr" lang="en" onChange={set('bodyEn')} />
              {setting.plainBody ? (
                <Textarea label={t('adminRefDataNotifyPlainBodyEn')} value={form.plainBodyEn} maxLength={BODY_LIMIT} dir="ltr" lang="en" onChange={set('plainBodyEn')} />
              ) : null}
            </div>
            <div className="space-y-4">
              <Input label={t('adminRefDataNotifyTitleUr')} value={form.titleUr} maxLength={TITLE_LIMIT} dir="rtl" lang="ur" onChange={set('titleUr')} />
              <Textarea label={t('adminRefDataNotifyBodyUr')} value={form.bodyUr} maxLength={BODY_LIMIT} dir="rtl" lang="ur" onChange={set('bodyUr')} />
              {setting.plainBody ? (
                <Textarea label={t('adminRefDataNotifyPlainBodyUr')} value={form.plainBodyUr} maxLength={BODY_LIMIT} dir="rtl" lang="ur" onChange={set('plainBodyUr')} />
              ) : null}
            </div>
          </div>
          {update.isError ? <ValidationMessage tone="error">{referenceDataErrorMessage(update.error, t('adminRefDataSaveError'))}</ValidationMessage> : null}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose} disabled={update.isPending}>
              {t('adminRefDataCancel')}
            </Button>
            {setting.reworded ? (
              <Button type="button" variant="outline" onClick={useBuiltIn} disabled={update.isPending}>
                {t('adminRefDataNotifyBuiltIn')}
              </Button>
            ) : null}
            <Button type="submit" loading={update.isPending} disabled={update.isPending}>
              {t('adminRefDataSave')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
