import { useLanguage } from '../../../../contexts/LanguageContext';

interface AccessSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name, when no visible label is linked through `labelledBy`. */
  label?: string;
  labelledBy?: string;
  describedBy?: string;
  disabled?: boolean;
}

/** On/off switch for a setting on the access control page. */
export function AccessSwitch({ checked, onChange, label, labelledBy, describedBy, disabled }: AccessSwitchProps) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-brand' : 'bg-border'
      }`}
    >
      <span className="sr-only">{checked ? t('adminAppSettingsOn') : t('adminAppSettingsOff')}</span>
      <span
        aria-hidden="true"
        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0.5 rtl:-translate-x-0.5'
        }`}
      />
    </button>
  );
}
