import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { bulkFieldLabelKey, bulkValueLabel } from '../../../../../../shared/adminBulkStageUpdates/labels';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Input, Select } from '../../../../design-system';
import type { BulkStageField } from '../../../../lib/admin-bulk-stage-updates-client';

function inputType(field: BulkStageField): 'date' | 'time' | 'text' {
  if (field.type === 'iso_date') return 'date';
  if (field.type === 'time') return 'time';
  return 'text';
}

/** The values the form opens with: each field's default (today, the default medical centre, Fit), if any. */
export function defaultValues(fields: BulkStageField[]): Record<string, string> {
  return Object.fromEntries(fields.flatMap((field) => (field.defaultValue ? [[field.name, field.defaultValue] as const] : [])));
}

/** The required fields still empty. */
export function missingFields(fields: BulkStageField[], values: Record<string, string>): string[] {
  return fields.filter((field) => field.required && !values[field.name]?.trim()).map((field) => field.name);
}

/** The values filled in, trimmed, empty ones left out. */
export function evidenceFrom(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).flatMap(([name, value]) => (value.trim() ? [[name, value.trim()] as const] : [])));
}

interface BulkStageFormProps {
  fields: BulkStageField[];
  values: Record<string, string>;
  note: string;
  showErrors: boolean;
  onChange: (name: string, value: string) => void;
  onNoteChange: (note: string) => void;
}

/** The values set for every moved candidate, and an optional note for their history. */
export function BulkStageForm({ fields, values, note, showErrors, onChange, onNoteChange }: BulkStageFormProps) {
  const { t } = useLanguage();
  const missing = new Set(showErrors ? missingFields(fields, values) : []);
  const label = (field: BulkStageField) => t(bulkFieldLabelKey(field.name) as TranslationKey);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {fields.map((field) =>
        field.type === 'enum' ? (
          <Select
            key={field.name}
            label={label(field)}
            requirementText={field.required ? t('adminBulkStageRequired') : t('adminBulkStageOptional')}
            value={values[field.name] ?? ''}
            onChange={(event) => onChange(field.name, event.target.value)}
            errorMessage={missing.has(field.name) ? t('adminBulkStageFieldRequiredError') : undefined}
            options={[
              { value: '', label: t('adminBulkStageChoose') },
              ...field.values.map((value) => ({ value, label: bulkValueLabel(value, t) })),
            ]}
          />
        ) : (
          <Input
            key={field.name}
            type={inputType(field)}
            label={label(field)}
            requirementText={field.required ? t('adminBulkStageRequired') : t('adminBulkStageOptional')}
            value={values[field.name] ?? ''}
            onChange={(event) => onChange(field.name, event.target.value)}
            errorMessage={missing.has(field.name) ? t('adminBulkStageFieldRequiredError') : undefined}
          />
        )
      )}
      <div className="sm:col-span-2">
        <Input
          label={t('adminBulkStageNoteLabel')}
          requirementText={t('adminBulkStageOptional')}
          helperText={t('adminBulkStageNoteHelper')}
          helperSize="xs"
          value={note}
          maxLength={1000}
          onChange={(event) => onNoteChange(event.target.value)}
        />
      </div>
    </div>
  );
}
