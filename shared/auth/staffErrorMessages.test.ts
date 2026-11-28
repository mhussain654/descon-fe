// Framework-agnostic: runs under both web's Vitest and mobile's Jest.
import { STAFF_AUTH_ERROR_KEYS, staffAuthErrorReference } from './staffErrorMessages';
import { translations } from '../i18n/translations';

describe('staff auth error -> translation key mapping', () => {
  it('maps every StaffAuthErrorCode to a real, translated key', () => {
    for (const key of Object.values(STAFF_AUTH_ERROR_KEYS)) {
      expect(translations.en).toHaveProperty(key);
      expect(translations.ur).toHaveProperty(key);
    }
  });
});

describe('staffAuthErrorReference', () => {
  it('joins the HTTP status and the first 8 characters of the request id', () => {
    expect(staffAuthErrorReference({ httpStatus: 500, requestId: 'cc5940709bbc0667' })).toBe('500 · cc594070');
  });

  it('shows just the status when there is no request id', () => {
    expect(staffAuthErrorReference({ httpStatus: 403 })).toBe('403');
  });

  it('is empty when there is nothing to show', () => {
    expect(staffAuthErrorReference({})).toBe('');
  });
});
