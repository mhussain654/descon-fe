import { useState } from 'react';
import { approvalSkipSentenceKey } from '../../../../../../shared/adminDocumentApprovals/labels';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Dialog, DialogContent, DialogFooter, ValidationMessage } from '../../../../design-system';
import type { ApprovalPreview } from '../../../../lib/admin-document-approvals-client';
import { BulkStageFields, defaultValues, evidenceFrom, missingFields } from '../../bulkStageUpdates/components/BulkStageForm';

const APPOINTMENT_MESSAGE_KEYS = {
  medical_center_name: 'adminDocumentApprovalEnterCentre',
  medical_center_address: 'adminDocumentApprovalEnterAddress',
  medical_appointment_date: 'adminDocumentApprovalEnterDate',
} as const;

// Under the "Medical appointment" heading, so short enough to sit side by side.
const APPOINTMENT_LABEL_KEYS = {
  medical_appointment_date: 'adminDocumentApprovalDateLabel',
  medical_appointment_time: 'adminDocumentApprovalTimeLabel',
} as const;

const MOVE_KEYS = {
  move: { one: 'adminDocumentApprovalConfirmMoveOne', other: 'adminDocumentApprovalConfirmMove' },
  stay: { one: 'adminDocumentApprovalConfirmStayOne', other: 'adminDocumentApprovalConfirmStay' },
} as const;

const moveKey = (moves: boolean, count: number) => MOVE_KEYS[moves ? 'move' : 'stay'][count === 1 ? 'one' : 'other'];

interface ApproveAllCandidatesDialogProps {
  preview: ApprovalPreview;
  onClose: () => void;
  onConfirm: (evidence: Record<string, string>) => void;
  isConfirming: boolean;
  errorMessage?: string;
}

/**
 * The confirm pop-up of "Approve N candidates": which stage each country's
 * candidates go to, who is skipped and why, and the medical appointment they
 * all get -- all but the time required, filled in from the Medical
 * appointment settings.
 */
export function ApproveAllCandidatesDialog({ preview, onClose, onConfirm, isConfirming, errorMessage }: ApproveAllCandidatesDialogProps) {
  const { t, language } = useLanguage();
  const [values, setValues] = useState(() => defaultValues(preview.fields));
  const [showErrors, setShowErrors] = useState(false);
  const number = (value: number) => formatNumber(value, language);
  const nobody = preview.approvableCount === 0;
  // The backend asks for the appointment only when someone moves to a medical appointment.
  const needsAppointment = preview.fields.length > 0;
  const textFields = preview.fields.filter((field) => field.type === 'string');
  const whenFields = preview.fields.filter((field) => field.type !== 'string');
  const incomplete = needsAppointment && missingFields(preview.fields, values).length > 0;

  const submit = () => {
    if (incomplete) {
      setShowErrors(true);
      return;
    }
    onConfirm(needsAppointment ? evidenceFrom(values) : {});
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        title={interpolate(t('adminDocumentApprovalConfirmTitle'), { count: number(preview.approvableCount) })}
        closeLabel={t('dsClose')}
      >
        {/* The 4px padding, taken back by the negative margin, keeps the focus ring of the inputs inside the scroll area. */}
        <div className="-m-1 max-h-[60vh] space-y-4 overflow-y-auto p-1 text-sm text-text-primary">
          {preview.moves.length > 0 ? (
            <ul className="space-y-1 rounded-xl bg-brand-subtle px-4 py-3 text-base font-semibold text-brand">
              {preview.moves.map((move) => (
                <li key={`${move.country.code}-${move.toStage.code}-${move.moves}`}>
                  {interpolate(t(moveKey(move.moves, move.candidateCount)), {
                    count: number(move.candidateCount),
                    country: move.country.name,
                    stage: move.toStage.name,
                  })}
                </li>
              ))}
            </ul>
          ) : null}

          {preview.skipped.length > 0 ? (
            <ul className="space-y-1 text-text-secondary">
              {preview.skipped.map((skip) => (
                <li key={skip.reason}>{interpolate(t(approvalSkipSentenceKey(skip.reason)), { count: number(skip.count) })}</li>
              ))}
            </ul>
          ) : null}

          {preview.readyCount > preview.candidateCount ? (
            <p className="rounded-xl bg-warning-subtle px-4 py-3">
              {interpolate(t('adminDocumentApprovalConfirmLimit'), { count: number(preview.candidateCount), total: number(preview.readyCount) })}
            </p>
          ) : null}

          {needsAppointment && !nobody ? (
            <section className="space-y-4">
              <h3 className="font-semibold">{t('adminDocumentApprovalConfirmMedicalTitle')}</h3>
              {/* The centre and its address one under another; the date and time side by side from tablet width up. */}
              <div className="space-y-4">
                <BulkStageFields
                  fields={textFields}
                  values={values}
                  showErrors={showErrors}
                  plainLabels
                  requiredMessageKeys={APPOINTMENT_MESSAGE_KEYS}
                  labelKeys={APPOINTMENT_LABEL_KEYS}
                  onChange={(name, value) => setValues((previous) => ({ ...previous, [name]: value }))}
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <BulkStageFields
                  fields={whenFields}
                  values={values}
                  showErrors={showErrors}
                  plainLabels
                  requiredMessageKeys={APPOINTMENT_MESSAGE_KEYS}
                  labelKeys={APPOINTMENT_LABEL_KEYS}
                  onChange={(name, value) => setValues((previous) => ({ ...previous, [name]: value }))}
                />
              </div>
            </section>
          ) : null}

          {nobody ? <ValidationMessage>{t('adminDocumentApprovalConfirmNobody')}</ValidationMessage> : null}
          {errorMessage ? <ValidationMessage>{errorMessage}</ValidationMessage> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isConfirming}>
            {t('adminDocumentReviewCancelAction')}
          </Button>
          <Button onClick={submit} loading={isConfirming} disabled={nobody}>
            {interpolate(t('adminDocumentApprovalConfirmAction'), { count: number(preview.approvableCount) })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
