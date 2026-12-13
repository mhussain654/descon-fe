import { useState, type FormEvent } from 'react';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Input, Textarea, ValidationMessage } from '../../../../design-system';
import type { TrainingVideo, TrainingVideoInput } from '../../../../lib/training-videos-client';

export type TrainingVideoDetails = Required<Omit<TrainingVideoInput, 'published'>>;

interface TrainingVideoEditFormProps {
  video: TrainingVideo;
  onSave: (details: TrainingVideoDetails) => void;
  onCancel: () => void;
  isSaving: boolean;
  hasError: boolean;
}

/** Edits a training video's titles, descriptions and place in the candidates' list; the video file stays as it is. */
export function TrainingVideoEditForm({ video, onSave, onCancel, isSaving, hasError }: TrainingVideoEditFormProps) {
  const { t, language } = useLanguage();
  const [details, setDetails] = useState({
    title_en: video.title_en,
    title_ur: video.title_ur,
    description_en: video.description_en ?? '',
    description_ur: video.description_ur ?? '',
  });
  const [position, setPosition] = useState(String(video.position));
  const isPositionValid = /^\d{1,6}$/.test(position.trim());
  const change = (name: keyof typeof details, value: string) => setDetails((previous) => ({ ...previous, [name]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isPositionValid || isSaving) return;
    onSave({ ...details, title_en: details.title_en.trim(), title_ur: details.title_ur.trim(), position: Number(position) });
  };

  return (
    <form
      onSubmit={submit}
      aria-label={interpolate(t('trainingEditTitle'), { title: language === 'ur' ? video.title_ur : video.title_en })}
      className="mt-4 space-y-4 border-t border-border-subtle pt-4"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input label={t('training_title_en')} value={details.title_en} maxLength={150} required onChange={(event) => change('title_en', event.target.value)} />
        <Input label={t('training_title_ur')} dir="rtl" value={details.title_ur} maxLength={150} required onChange={(event) => change('title_ur', event.target.value)} />
        <Textarea label={t('training_description_en')} value={details.description_en} onChange={(event) => change('description_en', event.target.value)} />
        <Textarea label={t('training_description_ur')} dir="rtl" value={details.description_ur} onChange={(event) => change('description_ur', event.target.value)} />
      </div>
      <div className="max-w-xs">
        <Input
          label={t('trainingPosition')}
          type="number"
          inputMode="numeric"
          min={0}
          value={position}
          helperText={t('trainingPositionHint')}
          errorMessage={isPositionValid ? undefined : t('trainingPositionError')}
          onChange={(event) => setPosition(event.target.value)}
        />
      </div>
      {hasError ? <ValidationMessage tone="error">{t('trainingSaveError')}</ValidationMessage> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={isSaving} disabled={!isPositionValid}>{t('trainingSave')}</Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSaving}>{t('trainingCancel')}</Button>
      </div>
    </form>
  );
}
