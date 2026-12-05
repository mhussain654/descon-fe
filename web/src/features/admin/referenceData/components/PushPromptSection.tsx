import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Card, Input, Textarea, ValidationMessage, toast } from '../../../../design-system';
import type { PushPromptSettings } from '../../../../lib/admin-reference-data-client';
import { usePushPromptSettings, useUpdatePushPrompt } from '../hooks/useReferenceDataAdmin';
import { ReferenceDataQueryState, referenceDataErrorMessage } from './ReferenceDataQueryState';

// The server's limits (PushPermissionPromptSetting).
const TITLE_LIMIT = 80;
const BODY_LIMIT = 300;

/** The app's "allow notifications" pop-up: whether it is shown, and its wording in both languages. */
export function PushPromptSection() {
  const { t } = useLanguage();
  const prompt = usePushPromptSettings();
  // Held here, not in the form, which is remounted with the saved wording.
  const update = useUpdatePushPrompt();
  const save = (input: PushPromptSettings) => update.mutate(input, { onSuccess: () => toast.success(t('adminRefDataSaved')) });

  return (
    <Card className="p-4 sm:p-5">
      <h2 className="font-semibold text-text-primary">{t('adminRefDataPopupTitle')}</h2>
      <p className="mb-4 text-xs text-text-secondary">{t('adminRefDataPopupHelp')}</p>
      <ReferenceDataQueryState query={prompt}>
        {(saved) => (
          <PushPromptForm
            key={JSON.stringify(saved)}
            saved={saved}
            saving={update.isPending}
            errorMessage={update.isError ? referenceDataErrorMessage(update.error, t('adminRefDataSaveError')) : undefined}
            onSave={save}
          />
        )}
      </ReferenceDataQueryState>
    </Card>
  );
}

function PushPromptForm({
  saved,
  saving,
  errorMessage,
  onSave,
}: {
  saved: PushPromptSettings;
  saving: boolean;
  errorMessage: string | undefined;
  onSave: (input: PushPromptSettings) => void;
}) {
  const { t } = useLanguage();
  const [form, setForm] = useState(saved);
  const set = <K extends keyof PushPromptSettings>(key: K, value: PushPromptSettings[K]) => setForm((current) => ({ ...current, [key]: value }));

  const changed = (Object.keys(saved) as Array<keyof PushPromptSettings>).some((key) => form[key] !== saved[key]);
  const complete = [form.titleEn, form.titleUr, form.bodyEn, form.bodyUr].every((text) => text.trim() !== '');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(form);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="flex items-center gap-2 text-sm font-medium text-text-primary">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={form.show}
            aria-describedby="push-prompt-show-help"
            onChange={(event) => set('show', event.target.checked)}
          />
          {t('adminRefDataPopupShow')}
        </label>
        <p id="push-prompt-show-help" className="mt-1 text-xs text-text-secondary">{t('adminRefDataPopupShowHelp')}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Input label={t('adminRefDataPopupTitleEn')} value={form.titleEn} maxLength={TITLE_LIMIT} dir="ltr" lang="en" onChange={(event) => set('titleEn', event.target.value)} />
          <Textarea label={t('adminRefDataPopupBodyEn')} value={form.bodyEn} maxLength={BODY_LIMIT} dir="ltr" lang="en" onChange={(event) => set('bodyEn', event.target.value)} />
        </div>
        <div className="space-y-4">
          <Input label={t('adminRefDataPopupTitleUr')} value={form.titleUr} maxLength={TITLE_LIMIT} dir="rtl" lang="ur" onChange={(event) => set('titleUr', event.target.value)} />
          <Textarea label={t('adminRefDataPopupBodyUr')} value={form.bodyUr} maxLength={BODY_LIMIT} dir="rtl" lang="ur" onChange={(event) => set('bodyUr', event.target.value)} />
        </div>
      </div>

      {complete ? null : <ValidationMessage tone="error">{t('adminRefDataPopupAllRequired')}</ValidationMessage>}
      {errorMessage ? <ValidationMessage tone="error">{errorMessage}</ValidationMessage> : null}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={saving} disabled={saving || !changed || !complete}>
          {t('adminRefDataSave')}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setForm(saved)} disabled={saving || !changed}>
          {t('adminRefDataUndo')}
        </Button>
      </div>
    </form>
  );
}
