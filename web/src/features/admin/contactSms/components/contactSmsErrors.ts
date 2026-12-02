import type { AdminContactSmsError } from '../../../../lib/admin-contact-sms-client';
import { BULK_SMS_ERROR_KEYS } from '../../../../../../shared/adminBulkSms/errorMessages';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';

/** The server's message for a Contact SMS error, or the translated one for its code. */
export function contactSmsErrorMessage(error: AdminContactSmsError | null, t: (key: TranslationKey) => string): string | undefined {
  return error ? error.message || t(BULK_SMS_ERROR_KEYS[error.code] as TranslationKey) : undefined;
}
