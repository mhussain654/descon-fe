import { useEffect, useState } from 'react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import { Badge, Button, Card, RetryBanner, ValidationMessage } from '../../../../design-system';
import { formatDate } from '../../../../../../shared/i18n/locale';
import type { Language, TranslationKey } from '../../../../../../shared/i18n/translations';
import type { CandidateOtp, CandidateOtpStatus, SentCandidateOtp } from '../../../../../../shared/adminCandidateOtps/types';
import { useCandidateOtpOverview, useSendCandidateOtp } from '../hooks/useCandidateOtps';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';

const STATUS_TONES: Record<CandidateOtpStatus, 'neutral' | 'success' | 'danger' | 'warning'> = {
  pending: 'warning',
  used: 'success',
  expired: 'neutral',
  locked: 'danger',
};

const STATUS_KEYS: Record<CandidateOtpStatus, TranslationKey> = {
  pending: 'adminCandidateOtpStatusPending',
  used: 'adminCandidateOtpStatusUsed',
  expired: 'adminCandidateOtpStatusExpired',
  locked: 'adminCandidateOtpStatusLocked',
};

const LANGUAGE_KEYS: Record<Language, TranslationKey> = {
  en: 'adminCandidateSmsLanguageEnglish',
  ur: 'adminCandidateSmsLanguageUrdu',
};

/**
 * Developer-only OTP tab on the candidate page: send the candidate a new
 * sign-in code in English or Urdu -- shown here once, to read out when the
 * SMS is late -- and the codes sent so far (never their values).
 * CandidateWorkspace shows the tab only with send_candidate_otp; the backend
 * enforces it either way.
 */
export function CandidateOtpCard({ candidateId }: { candidateId: string }) {
  const { t, language } = useLanguage();
  const { signOut } = useStaffAuth();
  const query = useCandidateOtpOverview(candidateId);

  useEffect(() => {
    const code = query.error?.code;
    if (code === 'SESSION_EXPIRED') signOut('expired');
    else if (code === 'INACTIVE_ACCOUNT') signOut('manual');
  }, [query.error, signOut]);

  if (query.isLoading) return null;
  if (query.isError) {
    return (
      <Card>
        <RetryBanner message={query.error.message || t('adminCandidateOtpLoadError')} retryLabel={t('retry')} onRetry={() => query.refetch()} />
      </Card>
    );
  }
  const overview = query.data;
  if (!overview) return null;

  return (
    <>
      <SendOtpForm candidateId={candidateId} defaultLocale={overview.defaultLocale} senderName={overview.senderName} />
      <Card>
        <h2 className="mb-3 text-sm font-semibold text-text-primary">{t('adminCandidateOtpHistoryTitle')}</h2>
        {overview.otps.length === 0 ? (
          <p className="text-sm text-text-tertiary">{t('adminCandidateOtpHistoryEmpty')}</p>
        ) : (
          <ul className="divide-y divide-border-subtle">
            {overview.otps.map((otp) => (
              <OtpRow key={otp.sentAt} otp={otp} language={language} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function OtpRow({ otp, language }: { otp: CandidateOtp; language: Language }) {
  const { t } = useLanguage();
  const when = (value: string) => formatDate(value, language, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0">
      <span className="text-sm font-medium text-text-primary">{when(otp.sentAt)}</span>
      <Badge tone={STATUS_TONES[otp.status]}>{t(STATUS_KEYS[otp.status])}</Badge>
      <span className="text-xs text-text-tertiary">
        {otp.sentBy ? `${t('adminCandidateOtpSentByLabel')}: ${staffActorLabel(otp.sentBy, t)}` : t('adminCandidateOtpRequestedInApp')}
        {otp.usedAt ? ` · ${t('adminCandidateOtpUsedAtLabel')}: ${when(otp.usedAt)}` : ''}
        {otp.wrongAttempts > 0 ? ` · ${t('adminCandidateOtpWrongAttemptsLabel')}: ${otp.wrongAttempts}` : ''}
      </span>
    </li>
  );
}

interface SendOtpFormProps {
  candidateId: string;
  defaultLocale: Language;
  senderName?: string;
}

function SendOtpForm({ candidateId, defaultLocale, senderName }: SendOtpFormProps) {
  const { t } = useLanguage();
  const mutation = useSendCandidateOtp(candidateId);
  const [locale, setLocale] = useState<Language>(defaultLocale);
  const [sent, setSent] = useState<SentCandidateOtp | null>(null);

  const submit = () => {
    if (mutation.isPending) return;
    setSent(null);
    mutation.mutate(locale, { onSuccess: setSent });
  };

  return (
    <Card>
      <h2 className="text-sm font-semibold text-text-primary">{t('adminCandidateOtpSendTitle')}</h2>
      <p className="mt-1 text-sm text-text-secondary">{t('adminCandidateOtpSendHelp')}</p>
      <div className="mt-4 space-y-4">
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-text-primary">{t('adminCandidateSmsLanguageLabel')}</legend>
          <div className="flex flex-wrap gap-4">
            {(['en', 'ur'] as const).map((option) => (
              <label key={option} className="inline-flex items-center gap-2 text-sm text-text-primary">
                <input
                  type="radio"
                  name={`otp-language-${candidateId}`}
                  value={option}
                  checked={locale === option}
                  onChange={() => setLocale(option)}
                  className="h-4 w-4 accent-brand"
                />
                {t(LANGUAGE_KEYS[option])}
              </label>
            ))}
          </div>
        </fieldset>
        {senderName ? <p className="text-xs text-text-tertiary">{`${t('adminCandidateOtpSenderLabel')}: ${senderName}`}</p> : null}
        {mutation.isError ? <ValidationMessage>{mutation.error.message || t('adminCandidateOtpSendError')}</ValidationMessage> : null}
        <div className="flex justify-end">
          <Button onClick={submit} loading={mutation.isPending}>
            {t('adminCandidateOtpSendAction')}
          </Button>
        </div>
        {sent ? <SentCode sent={sent} /> : null}
      </div>
    </Card>
  );
}

/** The new code, shown once in this view; it is gone when the page is left. */
function SentCode({ sent }: { sent: SentCandidateOtp }) {
  const { t, language } = useLanguage();

  return (
    <div role="status" className="rounded-lg border border-border bg-surface-sunken p-4">
      <p className="text-xs font-medium text-text-secondary">{t('adminCandidateOtpNewCodeLabel')}</p>
      <p dir="ltr" className="mt-1 font-mono text-3xl font-bold tracking-widest text-text-primary">
        {sent.code}
      </p>
      <p className="mt-2 text-sm text-text-primary">
        {`${t('adminCandidateOtpValidUntilLabel')}: ${formatDate(sent.expiresAt, language, { timeStyle: 'short' })}`}
      </p>
      <p className={`mt-1 text-sm ${sent.smsSent ? 'text-text-secondary' : 'text-danger-emphasis'}`}>
        {sent.smsSent ? t('adminCandidateOtpSmsSent') : t('adminCandidateOtpSmsFailed')}
      </p>
      <p className="mt-2 text-xs text-text-tertiary">{t('adminCandidateOtpShownOnce')}</p>
    </div>
  );
}
