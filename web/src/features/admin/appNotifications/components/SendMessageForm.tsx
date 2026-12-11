import { useState, type FormEvent } from 'react';
import { useCampaignStageCodes } from '../../campaigns/hooks/useCampaigns';
import { Send } from 'lucide-react';
import { APP_ANNOUNCEMENT_LIMITS } from '../../../../../../shared/adminAppNotifications/types';
import { workflowStageLabelKey } from '../../../../../../shared/adminCandidates/workflowStageLabels';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Card, ConfirmDialog, Input, Select, Textarea, toast, ValidationMessage } from '../../../../design-system';
import type { AppAnnouncementAudience } from '../../../../lib/admin-app-notifications-client';
import { CountryFilterSelect } from '../../shared/CountryFilterSelect';
import { CandidateMultiPicker, type ChosenCandidate } from './CandidateMultiPicker';
import { newAnnouncementIdempotencyKey, useCountRecipients, useSendAppAnnouncement } from '../hooks/useAppNotifications';

const EMPTY = { titleEn: '', titleUr: '', bodyEn: '', bodyUr: '' };
/** How much of an untitled message the confirm dialog quotes. */
const QUOTE_LENGTH = 60;

interface Review {
  count: number;
  idempotencyKey: string;
  audience: AppAnnouncementAudience;
}

/**
 * Write a message, choose who gets it, see how many that is, then confirm. With
 * `candidate` (their own page) it goes to them and there is nothing to choose.
 */
export function SendMessageForm({ enabled, candidate }: { enabled: boolean; candidate?: { id: string; name: string } }) {
  const { t, language } = useLanguage();
  const count = useCountRecipients();
  const send = useSendAppAnnouncement();
  const [message, setMessage] = useState(EMPTY);
  const [to, setTo] = useState<'all' | 'chosen'>('all');
  const [countryCode, setCountryCode] = useState<string>();
  const [stageCode, setStageCode] = useState('');
  const stageCodes = useCampaignStageCodes(stageCode || undefined);
  const [chosen, setChosen] = useState<ChosenCandidate[]>([]);
  const [review, setReview] = useState<Review | null>(null);
  const [nobody, setNobody] = useState(false);

  const candidateIds = candidate ? [candidate.id] : to === 'chosen' ? chosen.map((item) => item.id) : undefined;
  const written = {
    titleEn: message.titleEn.trim(),
    titleUr: message.titleUr.trim(),
    bodyEn: message.bodyEn.trim(),
    bodyUr: message.bodyUr.trim(),
  };
  const hasBody = written.bodyEn !== '' || written.bodyUr !== '';
  const lacksEnglish = written.titleEn !== '' && written.bodyEn === '';
  const lacksUrdu = written.titleUr !== '' && written.bodyUr === '';
  const complete = hasBody && !lacksEnglish && !lacksUrdu && candidateIds?.length !== 0;
  const body = written.bodyEn || written.bodyUr;
  const quoted = written.titleEn || written.titleUr || (body.length > QUOTE_LENGTH ? `${body.slice(0, QUOTE_LENGTH)}…` : body);
  // Which language each recipient will read, said before and while confirming.
  const languageNote: TranslationKey =
    written.bodyEn && written.bodyUr
      ? 'adminAppNotificationsLanguageBoth'
      : written.bodyEn
        ? 'adminAppNotificationsLanguageEnglish'
        : written.bodyUr
          ? 'adminAppNotificationsLanguageUrdu'
          : 'adminAppNotificationsLanguageNone';
  // Only once the other language has its message: no complaint while a title is being typed first.
  const missingError = (field: keyof typeof EMPTY) => {
    if (field === 'bodyEn' && lacksEnglish && written.bodyUr) return t('adminAppNotificationsNeedsEnglishMessage');
    if (field === 'bodyUr' && lacksUrdu && written.bodyEn) return t('adminAppNotificationsNeedsUrduMessage');
    return undefined;
  };
  const set = (field: keyof typeof EMPTY) => (value: string) => {
    setMessage((current) => ({ ...current, [field]: value }));
  };
  const stageName = (code: string) => {
    const key = workflowStageLabelKey(code);
    return key ? t(key) : code;
  };

  const openReview = (event: FormEvent) => {
    event.preventDefault();
    if (!enabled || !complete) return;
    const audience: AppAnnouncementAudience = candidateIds
      ? { candidateIds }
      : { countryCode, stageCode: stageCode || undefined };
    setNobody(false);
    send.reset();
    count.mutate(audience, {
      onSuccess: (matching) => {
        if (matching === 0) setNobody(true);
        else setReview({ count: matching, idempotencyKey: newAnnouncementIdempotencyKey(), audience });
      },
    });
  };

  const confirm = () => {
    if (!review) return;
    send.mutate(
      {
        titleEn: written.titleEn || undefined,
        titleUr: written.titleUr || undefined,
        bodyEn: written.bodyEn || undefined,
        bodyUr: written.bodyUr || undefined,
        ...review.audience,
        idempotencyKey: review.idempotencyKey,
      },
      {
        onSuccess: (sent) => {
          setReview(null);
          setMessage(EMPTY);
          setChosen([]);
          toast.success(interpolate(t('adminAppNotificationsSentToast'), { count: formatNumber(sent.recipientCount, language) }));
        },
      }
    );
  };

  const textField = (field: keyof typeof EMPTY, labelKey: TranslationKey, urdu: boolean) => {
    const shared = {
      label: t(labelKey),
      value: message[field],
      maxLength: field.startsWith('title') ? APP_ANNOUNCEMENT_LIMITS.title : APP_ANNOUNCEMENT_LIMITS.body,
      helperText: field.startsWith('title') ? t('adminAppNotificationsTitleOptionalHint') : undefined,
      errorMessage: missingError(field),
      dir: urdu ? ('rtl' as const) : ('ltr' as const),
    };
    return field.startsWith('title') ? (
      <Input {...shared} onChange={(event) => set(field)(event.target.value)} />
    ) : (
      <Textarea {...shared} rows={4} onChange={(event) => set(field)(event.target.value)} />
    );
  };

  return (
    <Card className="mb-5 p-5">
      <h2 className="font-semibold text-text-primary">{t('adminAppNotificationsComposeTitle')}</h2>
      <p className="mt-1 text-sm text-text-secondary">{t('adminAppNotificationsComposeDescription')}</p>
      <form className="mt-4 space-y-4" onSubmit={openReview}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {textField('titleEn', 'adminAppNotificationsTitleEnLabel', false)}
          {textField('titleUr', 'adminAppNotificationsTitleUrLabel', true)}
          {textField('bodyEn', 'adminAppNotificationsBodyEnLabel', false)}
          {textField('bodyUr', 'adminAppNotificationsBodyUrLabel', true)}
        </div>
        <p className="text-sm text-text-secondary" aria-live="polite">{t(languageNote)}</p>
        {candidate ? null : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Select
              label={t('adminAppNotificationsSendToLabel')}
              helperText={to === 'all' ? t('adminAppNotificationsCampaignHint') : undefined}
              helperSize="xs"
              value={to}
              onChange={(event) => setTo(event.target.value === 'chosen' ? 'chosen' : 'all')}
              options={[
                { value: 'all', label: t('adminAppNotificationsSendToAll') },
                { value: 'chosen', label: t('adminAppNotificationsSendToChosen') },
              ]}
            />
            {to === 'chosen' ? (
              <div className="lg:col-span-2">
                <CandidateMultiPicker value={chosen} onChange={setChosen} />
              </div>
            ) : (
              <>
                <CountryFilterSelect value={countryCode} onChange={setCountryCode} t={t} />
                <Select
                  label={t('adminBulkCallStageLabel')}
                  value={stageCode}
                  onChange={(event) => setStageCode(event.target.value)}
                  options={[
                    { value: '', label: t('adminBulkCallStagePlaceholder') },
                    ...stageCodes.map((code) => ({ value: code, label: stageName(code) })),
                  ]}
                />
              </>
            )}
          </div>
        )}
        {!enabled ? <p className="text-sm text-text-secondary">{t('adminAppNotificationsSwitchedOffNote')}</p> : null}
        {nobody ? <ValidationMessage>{t('adminAppNotificationsNobody')}</ValidationMessage> : null}
        {count.isError ? <ValidationMessage>{count.error.message || t('somethingWentWrong')}</ValidationMessage> : null}
        <Button type="submit" disabled={!enabled || !complete} loading={count.isPending}>
          <Send className="me-1.5 h-4 w-4" aria-hidden="true" />
          {t('adminAppNotificationsReviewAction')}
        </Button>
      </form>

      <ConfirmDialog
        open={review !== null}
        onOpenChange={(open) => {
          if (!open) setReview(null);
        }}
        title={t('adminAppNotificationsConfirmTitle')}
        description={interpolate(t('adminAppNotificationsConfirmDescription'), {
          title: quoted,
          count: formatNumber(review?.count ?? 0, language),
        })}
        confirmLabel={t('adminAppNotificationsConfirmAction')}
        cancelLabel={t('adminBulkCallCancelAction')}
        closeLabel={t('dsClose')}
        onConfirm={confirm}
        isConfirming={send.isPending}
      >
        <p className="mb-2 text-sm text-text-secondary">{t(languageNote)}</p>
        {send.isError ? <ValidationMessage>{send.error.message || t('somethingWentWrong')}</ValidationMessage> : null}
      </ConfirmDialog>
    </Card>
  );
}
