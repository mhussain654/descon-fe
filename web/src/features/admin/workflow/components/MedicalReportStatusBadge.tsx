import type { MedicalReportStatus } from '../../../../../../shared/adminWorkflow/types';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge } from '../../../../design-system';

const STATUS_DISPLAY: Record<MedicalReportStatus, { key: TranslationKey; tone: 'success' | 'info' | 'danger' }> = {
  verified: { key: 'adminWorkflowMedicalReportVerified', tone: 'success' },
  uploaded: { key: 'adminWorkflowMedicalReportAwaitingReview', tone: 'info' },
  pending_review: { key: 'adminWorkflowMedicalReportAwaitingReview', tone: 'info' },
  rejected: { key: 'adminWorkflowMedicalReportRejected', tone: 'danger' },
};

/** Whether the candidate already uploaded a GAMCA / Wafid medical report, and where its review stands. Nothing when none was uploaded. */
export function MedicalReportStatusBadge({ status }: { status: MedicalReportStatus | null }) {
  const { t } = useLanguage();
  if (!status) return null;

  const display = STATUS_DISPLAY[status];
  return <Badge tone={display.tone}>{t(display.key)}</Badge>;
}
