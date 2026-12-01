import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Dialog, DialogContent, DialogFooter, Textarea, ValidationMessage, toast } from '../../../../design-system';
import { adminWorkflowClient } from '../../../../lib/admin-workflow-client';
import type { AdminWorkflowError, AdminWorkflowState } from '../../../../../../shared/adminWorkflow/types';
import { ADMIN_WORKFLOW_ERROR_KEYS } from '../../../../../../shared/adminWorkflow/errorMessages';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { workflowQueries } from '../../../../../../shared/queryKeys/workflowQueries';

const MIN_REASON_LENGTH = 3;

function newKey(): string {
  return `admin-medical-skip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * "Skip medical": for candidates the client waives the medical for (it is
 * expensive). Shown while the medical is the candidate's next step. Staff give
 * a short reason; both medical stages are then passed, the result is saved as
 * "Not required", and the candidate moves on to the fee.
 */
export function SkipMedicalCard({ candidateId }: { candidateId: string }) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(newKey);

  const mutation = useMutation<AdminWorkflowState, AdminWorkflowError, string>({
    mutationFn: (text) => adminWorkflowClient.skipMedical({ candidateId, reason: text, idempotencyKey: key }),
    onSuccess: () => {
      for (const queryKey of [
        workflowQueries.adminState(candidateId, language),
        workflowQueries.adminTransitions(candidateId, language),
        workflowQueries.adminHistory(candidateId, language),
      ]) {
        queryClient.invalidateQueries({ queryKey });
      }
      toast.success(t('adminWorkflowSkipMedicalSuccessToast'));
      setOpen(false);
    },
  });

  const openDialog = () => {
    setReason('');
    setKey(newKey());
    mutation.reset();
    setOpen(true);
  };
  const tooShort = reason.trim().length < MIN_REASON_LENGTH;
  const error = mutation.error;
  const errorMessage = error ? error.message || t((ADMIN_WORKFLOW_ERROR_KEYS[error.code] ?? 'somethingWentWrong') as TranslationKey) : undefined;

  return (
    <div className="rounded-lg border border-dashed border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-medium text-text-primary">{t('adminWorkflowSkipMedicalTitle')}</div>
          <p className="mt-1 text-sm text-text-secondary">{t('adminWorkflowSkipMedicalDescription')}</p>
        </div>
        <Button variant="outline" onClick={openDialog}>
          {t('adminWorkflowSkipMedicalAction')}
        </Button>
      </div>
      <Dialog open={open} onOpenChange={(value) => (!value && !mutation.isPending ? setOpen(false) : undefined)}>
        <DialogContent title={t('adminWorkflowSkipMedicalConfirmTitle')} description={t('adminWorkflowSkipMedicalConfirmDescription')} closeLabel={t('dsClose')}>
          <Textarea
            label={t('adminWorkflowSkipMedicalReasonLabel')}
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
          />
          {errorMessage ? <ValidationMessage tone="error">{errorMessage}</ValidationMessage> : null}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={mutation.isPending}>
              {t('adminWorkflowSkipMedicalCancel')}
            </Button>
            <Button onClick={() => mutation.mutate(reason)} loading={mutation.isPending} disabled={tooShort || mutation.isPending}>
              {t('adminWorkflowSkipMedicalConfirmAction')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
