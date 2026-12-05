import type { Language } from './translations';

/** BCP 47 locale used for Intl formatting per supported language. */
const INTL_LOCALES: Record<Language, string> = {
  en: 'en-PK',
  ur: 'ur-PK',
};

export function isRTL(language: Language): boolean {
  return language === 'ur';
}

export function toIntlLocale(language: Language): string {
  return INTL_LOCALES[language];
}

export function formatDate(
  date: Date | number | string,
  language: Language,
  options?: Intl.DateTimeFormatOptions
): string {
  const value = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat(toIntlLocale(language), {
    dateStyle: 'medium',
    ...options,
  }).format(value);
}

/**
 * The app's one short date format -- 14/11/2026 (day/month/year) -- for the
 * candidate screens, so Home, My Journey and Documents read the same.
 */
export function formatShortDate(date: Date | number | string, language: Language): string {
  const value = date instanceof Date ? date : new Date(date);
  return value.toLocaleDateString(language === 'ur' ? 'ur-PK' : 'en-GB');
}

type RelativeDateLabels = { today: string; yesterday: string };

/** A notification timestamp that stays compact while keeping its exact received time. */
export function formatRelativeDateTime(
  date: Date | number | string,
  language: Language,
  labels: RelativeDateLabels,
  now: Date = new Date()
): string {
  const value = date instanceof Date ? date : new Date(date);
  const dayNumber = (item: Date) => Date.UTC(item.getFullYear(), item.getMonth(), item.getDate()) / 86_400_000;
  const daysAgo = dayNumber(now) - dayNumber(value);
  const locale = language === 'ur' ? 'ur-PK' : 'en-GB';
  const format = (options: Intl.DateTimeFormatOptions) => {
    const result = new Intl.DateTimeFormat(locale, options).format(value);
    if (language !== 'en') return result;

    return result
      .replace(/\b(am|pm)\b/gi, (period) => period.toUpperCase())
      .replace(/\b0:(\d{2})\s(AM|PM)\b/g, '12:$1 $2');
  };
  const time = format({ hour: 'numeric', minute: '2-digit', hour12: true });

  if (daysAgo === 0) return `${labels.today}, ${time}`;
  if (daysAgo === 1) return `${labels.yesterday}, ${time}`;

  return format({ day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
}

export function formatNumber(value: number, language: Language, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(toIntlLocale(language), options).format(value);
}

export function formatCurrency(
  value: number,
  language: Language,
  currency = 'PKR',
  options?: Intl.NumberFormatOptions
): string {
  return new Intl.NumberFormat(toIntlLocale(language), {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
    ...options,
  }).format(value);
}
