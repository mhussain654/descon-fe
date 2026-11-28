import type { ReactNode } from 'react';
import { Badge, Dialog, DialogContent, type BadgeTone } from '../../../../design-system';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import type { CandidateSignIn, OtpStatus, StaffSignIn } from '../../../../../../shared/adminAuthenticationLogs/types';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useCandidateSignInDetail, useStaffSignInDetail } from '../hooks/useAuthenticationLogs';
import { formatActivityTime, QueryStatus, SummaryStat } from './signInListParts';

const OTP_STATUS: Record<OtpStatus, { labelKey: TranslationKey; tone: BadgeTone }> = {
  used: { labelKey: 'adminAuthLogsOtpUsed', tone: 'success' },
  locked: { labelKey: 'adminAuthLogsOtpLocked', tone: 'danger' },
  expired: { labelKey: 'adminAuthLogsOtpExpired', tone: 'neutral' },
  pending: { labelKey: 'adminAuthLogsOtpPending', tone: 'info' },
};

const EVENT_LABEL_KEYS: Record<string, TranslationKey> = {
  login_succeeded: 'adminAuthLogsEventLoginSucceeded',
  logout_succeeded: 'adminAuthLogsEventLogoutSucceeded',
  account_locked_login_rejected: 'adminAuthLogsEventLockedRejected',
  inactive_account_login_rejected: 'adminAuthLogsEventInactiveRejected',
  refresh_failed: 'adminAuthLogsEventRefreshFailed',
  refresh_token_reuse_detected: 'adminAuthLogsEventTokenReuse',
};

const EVENT_TONES: Record<string, BadgeTone> = {
  login_succeeded: 'success',
  logout_succeeded: 'neutral',
  account_locked_login_rejected: 'danger',
  inactive_account_login_rejected: 'warning',
  refresh_token_reuse_detected: 'danger',
};

function HistorySection({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-text-primary">{title}</h3>
      {children.length === 0 ? (
        <p className="text-sm text-text-secondary">{empty}</p>
      ) : (
        <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle">{children}</ul>
      )}
    </section>
  );
}

/** IP address and device (user agent) under a history entry, left-to-right in both languages. */
function DeviceLine({ ipAddress, userAgent }: { ipAddress?: string; userAgent?: string }) {
  const parts = [ipAddress, userAgent].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <p className="mt-0.5 break-all text-xs text-text-tertiary" dir="ltr">
      {parts.join(' · ')}
    </p>
  );
}

/**
 * A candidate's sign-in summary, recent sign-ins and the sign-in codes (OTPs)
 * sent to them. Used by the Authentication page's history dialog and the
 * developer-only Sign-ins tab on the candidate page.
 */
export function CandidateSignInHistory({ candidateId }: { candidateId: string }) {
  const { t, language } = useLanguage();
  const detail = useCandidateSignInDetail(candidateId);
  const time = (value: string | undefined) => formatActivityTime(value, language, t);

  return (
    <QueryStatus query={detail} t={t}>
      {(data) => (
        <>
          <dl className="grid grid-cols-2 gap-2">
            <SummaryStat label={t('adminAuthLogsColumnOtpsSent')} value={formatNumber(data.otpCount, language)} />
            <SummaryStat label={t('adminAuthLogsColumnLogins')} value={formatNumber(data.loginCount, language)} />
            <SummaryStat label={t('adminAuthLogsColumnLastLogin')} value={time(data.lastLoginAt)} />
            <SummaryStat label={t('adminAuthLogsColumnLastUsedApp')} value={time(data.lastSeenAt)} />
          </dl>
          <HistorySection title={t('adminAuthLogsSignInsTitle')} empty={t('adminAuthLogsNoSignIns')}>
            {data.signIns.map((entry) => (
              <li key={entry.signedInAt} className="px-3 py-2 text-sm">
                <p className="font-medium text-text-primary">{time(entry.signedInAt)}</p>
                <p className="text-xs text-text-secondary">
                  {t('adminAuthLogsLastUsed')}: {time(entry.lastSeenAt)}
                  {entry.signedOutAt ? ` · ${t('adminAuthLogsSignedOut')}: ${time(entry.signedOutAt)}` : ''}
                </p>
                <DeviceLine ipAddress={entry.ipAddress} userAgent={entry.userAgent} />
              </li>
            ))}
          </HistorySection>
          <HistorySection title={t('adminAuthLogsOtpsTitle')} empty={t('adminAuthLogsNoOtps')}>
            {data.otps.map((entry) => (
              <li key={entry.sentAt} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-text-primary">{time(entry.sentAt)}</p>
                  {entry.wrongAttempts > 0 ? (
                    <p className="text-xs text-text-secondary">
                      {t('adminAuthLogsWrongCodes')}: {formatNumber(entry.wrongAttempts, language)}
                    </p>
                  ) : null}
                  <DeviceLine ipAddress={entry.ipAddress} />
                </div>
                <span className="shrink-0 whitespace-nowrap">
                  <Badge tone={OTP_STATUS[entry.status].tone}>{t(OTP_STATUS[entry.status].labelKey)}</Badge>
                </span>
              </li>
            ))}
          </HistorySection>
          <p className="text-xs text-text-tertiary">{t('adminAuthLogsHistoryLimit')}</p>
        </>
      )}
    </QueryStatus>
  );
}

/** A candidate's history in a dialog, loaded when the dialog opens. */
export function CandidateHistoryDialog({ candidate, onClose }: { candidate: CandidateSignIn | null; onClose: () => void }) {
  const { t } = useLanguage();

  return (
    <Dialog open={Boolean(candidate)} onOpenChange={(open) => (open ? undefined : onClose())}>
      {candidate ? (
        <DialogContent title={candidate.fullName} description={t('adminAuthLogsCandidateHistoryDescription')} closeLabel={t('dsClose')}>
          <div className="max-h-[65vh] space-y-5 overflow-y-auto pe-1">
            <CandidateSignInHistory candidateId={candidate.id} />
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/** A staff account's recent sign-ins, sign-outs and rejected sign-ins, loaded when the dialog opens. */
export function StaffHistoryDialog({ staff, onClose }: { staff: StaffSignIn | null; onClose: () => void }) {
  const { t, language } = useLanguage();
  const detail = useStaffSignInDetail(staff?.id ?? null);
  const time = (value: string | undefined) => formatActivityTime(value, language, t);

  return (
    <Dialog open={Boolean(staff)} onOpenChange={(open) => (open ? undefined : onClose())}>
      {staff ? (
        <DialogContent title={staff.email} description={t('adminAuthLogsStaffHistoryDescription')} closeLabel={t('dsClose')}>
          <div className="max-h-[65vh] space-y-5 overflow-y-auto pe-1">
            <QueryStatus query={detail} t={t}>
              {(data) => (
                <>
                  <dl className="grid grid-cols-2 gap-2">
                    <SummaryStat label={t('adminAuthLogsColumnLogins')} value={formatNumber(data.loginCount, language)} />
                    <SummaryStat label={t('adminAuthLogsColumnWrongPasswords')} value={formatNumber(data.failedAttempts, language)} />
                    <SummaryStat label={t('adminAuthLogsColumnLastLogin')} value={time(data.lastLoginAt)} />
                    <SummaryStat label={t('adminAuthLogsColumnLastActive')} value={time(data.lastSeenAt)} />
                  </dl>
                  <HistorySection title={t('adminAuthLogsEventsTitle')} empty={t('adminAuthLogsNoEvents')}>
                    {data.events.map((event, index) => (
                      <li key={`${event.occurredAt}-${index}`} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                        <div className="min-w-0">
                          <p className="font-medium text-text-primary">{time(event.occurredAt)}</p>
                          <DeviceLine ipAddress={event.ipAddress} userAgent={event.userAgent} />
                        </div>
                        <span className="shrink-0 whitespace-nowrap">
                          <Badge tone={EVENT_TONES[event.eventCode] ?? 'neutral'}>
                            {EVENT_LABEL_KEYS[event.eventCode] ? t(EVENT_LABEL_KEYS[event.eventCode]) : event.eventCode}
                          </Badge>
                        </span>
                      </li>
                    ))}
                  </HistorySection>
                  <p className="text-xs text-text-tertiary">{t('adminAuthLogsHistoryLimit')}</p>
                </>
              )}
            </QueryStatus>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
