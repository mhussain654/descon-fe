import { formatCurrency, formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { bulkFieldLabelKey, bulkReasonLabelKey, bulkValueLabel } from '../../../../../../shared/adminBulkStageUpdates/labels';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { ConfirmDialog, ValidationMessage } from '../../../../design-system';
import type { BulkStagePreview } from '../../../../lib/admin-bulk-stage-updates-client';

interface BulkStageConfirmDialogProps {
  preview: BulkStagePreview | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isConfirming: boolean;
  errorMessage?: string;
}

/**
 * The confirm popup: how many move (a count, no names), from and to which
 * stage, the values set for all of them, who will be skipped and why, and what
 * follows -- e.g. after Fit the fee stage, a voucher for each sent by SMS, its
 * default amount, and anyone whose fee is their own.
 */
export function BulkStageConfirmDialog({ preview, open, onOpenChange, onConfirm, isConfirming, errorMessage }: BulkStageConfirmDialogProps) {
  const { t, language } = useLanguage();
  if (!preview) return null;
  const number = (value: number) => formatNumber(value, language);
  const money = (value: string) => formatCurrency(Number(value), language, 'PKR', { maximumFractionDigits: 2 });
  const values = Object.entries(preview.evidence);
  const voucher = preview.feeVoucher;
  const nobody = preview.movableCount === 0;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('adminBulkStageConfirmTitle')}
      description={interpolate(t('adminBulkStageConfirmDescription'), {
        count: number(preview.movableCount),
        from: preview.fromStage.name,
        to: preview.toStage.name,
      })}
      confirmLabel={interpolate(t('adminBulkStageConfirmAction'), { count: number(preview.movableCount) })}
      cancelLabel={t('adminBulkStageCancel')}
      closeLabel={t('dsClose')}
      onConfirm={() => {
        if (!nobody) onConfirm();
      }}
      isConfirming={isConfirming}
    >
      <div className="space-y-4 text-sm text-text-primary">
        {values.length > 0 ? (
          <section>
            <h3 className="mb-1 font-semibold">{t('adminBulkStageConfirmValuesTitle')}</h3>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-xl bg-surface-sunken px-4 py-3">
              {values.map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-text-secondary">{t(bulkFieldLabelKey(name) as TranslationKey)}</dt>
                  <dd className="font-medium">{bulkValueLabel(value, t)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-1 text-xs text-text-secondary">{t('adminBulkStageConfirmValuesHint')}</p>
          </section>
        ) : null}

        {preview.skipped.length > 0 ? (
          <section>
            <h3 className="mb-1 font-semibold">
              {interpolate(t('adminBulkStageConfirmSkippedTitle'), { count: number(preview.candidateCount - preview.movableCount) })}
            </h3>
            <ul className="list-disc space-y-0.5 ps-5 text-text-secondary">
              {preview.skipped.map((skip) => (
                <li key={skip.reason}>
                  {t(bulkReasonLabelKey(skip.reason) as TranslationKey)}: {number(skip.count)}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {preview.staysAtStage ? <p className="rounded-xl bg-warning-subtle px-4 py-3">{t('adminBulkStageConfirmStays')}</p> : null}

        {preview.thenMovesTo.map((stage) => (
          <p key={stage.code} className="rounded-xl bg-brand-subtle px-4 py-3">
            {interpolate(t('adminBulkStageConfirmThenMoves'), { count: number(voucher?.candidateCount ?? 0), stage: stage.name })}
          </p>
        ))}

        {voucher && voucher.notReadyCount > 0 ? (
          <p className="rounded-xl bg-warning-subtle px-4 py-3">
            {interpolate(t('adminBulkStageConfirmNotVerified'), { count: number(voucher.notReadyCount), stage: preview.toStage.name })}
          </p>
        ) : null}

        {voucher && voucher.candidateCount > 0 ? (
          <section>
            <h3 className="mb-1 font-semibold">{t('adminBulkStageConfirmVoucherTitle')}</h3>
            <p>
              {interpolate(t('adminBulkStageConfirmVoucherAmount'), {
                amount: money(voucher.voucherAmount),
                fee: money(voucher.feeAmount),
                charge: money(voucher.kuickpayFee),
              })}
            </p>
            {voucher.ownFeeCandidates.length > 0 ? (
              <>
                <p className="mt-2 text-text-secondary">
                  {interpolate(t('adminBulkStageConfirmOwnFee'), { count: number(voucher.ownFeeCandidates.length) })}
                </p>
                <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto ps-1">
                  {voucher.ownFeeCandidates.map((candidate) => (
                    <li key={candidate.id} className="flex justify-between gap-4">
                      <span>{candidate.fullName}</span>
                      <span className="font-medium">{money(candidate.voucherAmount)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-1 text-text-secondary">{t('adminBulkStageConfirmNoOwnFee')}</p>
            )}
          </section>
        ) : null}

        {nobody ? <ValidationMessage>{t('adminBulkStageConfirmNobody')}</ValidationMessage> : null}
        {errorMessage ? <ValidationMessage>{errorMessage}</ValidationMessage> : null}
      </div>
    </ConfirmDialog>
  );
}
