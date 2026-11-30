// The translated name of each SMS message (e.g. `visa_issued` ->
// adminAppSettingsSmsVisaIssued), shared by the SMS settings tab and the
// candidate page's SMS tab.
import type { TranslationKey } from '../i18n/translations';

export function smsMessageLabelKey(code: string): TranslationKey {
  const camel = code.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  return `adminAppSettingsSms${camel.charAt(0).toUpperCase()}${camel.slice(1)}` as TranslationKey;
}

/** The translated name of a template value (e.g. `country`), falling back to the raw name. */
export function smsVariableLabelKey(variable: string): TranslationKey {
  const camel = variable.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  return `adminCandidateSmsValue${camel.charAt(0).toUpperCase()}${camel.slice(1)}` as TranslationKey;
}

/** A message's name: its own, for a developer-added one (the staff language, English when no Urdu), else the translated built-in name. */
export function smsMessageLabel(
  message: { messageCode: string; nameEn?: string | null; nameUr?: string | null; name?: string | null },
  t: (key: TranslationKey) => string,
  language: string
): string {
  const own = message.name || (language === 'ur' ? message.nameUr || message.nameEn : message.nameEn);
  return own || t(smsMessageLabelKey(message.messageCode));
}
