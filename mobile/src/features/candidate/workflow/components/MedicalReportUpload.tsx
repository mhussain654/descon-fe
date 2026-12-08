import { View } from 'react-native';
import { AlertCircle, CheckCircle2, Clock, Upload } from 'lucide-react-native';
import { Button } from '../../../../design-system';
import { Text } from '../../../../design-system/Text';
import { spacing } from '../../../../design-system/tokens';
import { colors, themed, themedStyles } from '../../../../design-system/theme';
import { rowDirectionTowards } from '../../../../lib/layoutDirection';
import type { CandidateDocumentChecklistItem } from '../../../../../../shared/candidateDocuments/types';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import type { Language, TranslationKey } from '../../../../../../shared/i18n/translations';
import { statusCopyStyle } from '../../progress/components/StatusPresentation';
import { DocumentUploadPanel } from '../../documents/components/DocumentUploadPanel';
import { useDocumentUpload } from '../../documents/hooks/useDocumentUpload';

interface MedicalReportUploadProps {
  /** The candidate's `gamca_medical_report` checklist item. */
  item: CandidateDocumentChecklistItem;
  language: Language;
  t: (key: TranslationKey) => string;
}

/**
 * Under the Medical step while a KSA candidate is at "GAMCA/Wafid Medical
 * Pending" (client request, Dec 2026): a candidate who already has their
 * GAMCA / Wafid medical report uploads it here. The backend sends it straight
 * to staff review, so there is no submit step; staff then record the medical
 * result themselves. A rejected report can be uploaded again.
 */
export function MedicalReportUpload({ item, language, t }: MedicalReportUploadProps) {
  const upload = useDocumentUpload();
  const rowDirection = rowDirectionTowards(language === 'ur' ? 'right' : 'left');
  const isActive = upload.activeRequirementCode === item.requirementCode;
  const reviewing = item.status === 'pending_review';
  const approved = item.status === 'verified';
  const rejectionReason = item.status === 'rejected' ? item.document?.rejectionReason : undefined;
  const canUpload = !reviewing && !approved && item.status !== 'unknown';

  return (
    <View style={styles.box} accessibilityLabel={t('candidateMedicalReportTitle')}>
      <Text style={[styles.title, statusCopyStyle(language, 13)]}>{t('candidateMedicalReportTitle')}</Text>

      {reviewing ? (
        <View style={[styles.row, { flexDirection: rowDirection }]}>
          <Clock size={16} color={themed('#9A5700', '#FFC57A')} />
          <Text style={[styles.reviewing, styles.flex, statusCopyStyle(language, 14)]}>{t('candidateMedicalReportUnderReview')}</Text>
        </View>
      ) : null}

      {approved ? (
        <View style={[styles.row, { flexDirection: rowDirection }]}>
          <CheckCircle2 size={16} color={themed('#087443', '#83F6C2')} />
          <Text style={[styles.approved, styles.flex, statusCopyStyle(language, 14)]}>{t('candidateMedicalReportApproved')}</Text>
        </View>
      ) : null}

      {item.status === 'rejected' ? (
        <View style={styles.rejection} accessibilityRole="alert">
          <View style={[styles.row, { flexDirection: rowDirection }]}>
            <AlertCircle size={16} color={themed('#B42318', '#FDA29B')} />
            <Text style={[styles.rejectedTitle, styles.flex, statusCopyStyle(language, 14)]}>{t('candidateMedicalReportRejected')}</Text>
          </View>
          {rejectionReason ? (
            <Text style={[styles.rejectedReason, statusCopyStyle(language, 13)]}>
              {interpolate(t('candidateMedicalReportRejectedReason'), { reason: rejectionReason })}
            </Text>
          ) : null}
        </View>
      ) : null}

      {canUpload && !isActive ? (
        <>
          <Text style={[styles.hint, statusCopyStyle(language, 13)]}>{t('candidateMedicalReportHint')}</Text>
          <View style={[styles.actions, { flexDirection: rowDirection }]}>
            <Button
              variant="primary"
              size="sm"
              style={styles.flex}
              language={language}
              onPress={() => upload.startUpload(item)}
              leadingIcon={<Upload size={16} color={colors.brand.on} />}
            >
              {t(item.status === 'rejected' ? 'candidateMedicalReportUploadAgain' : 'candidateDocumentsUploadAction')}
            </Button>
          </View>
        </>
      ) : null}

      {canUpload && isActive ? (
        <DocumentUploadPanel
          labelText={t('candidateDocumentsUploadAction')}
          instructions={item.instructions}
          upload={upload}
          t={t}
          language={language}
        />
      ) : null}
    </View>
  );
}

const styles = themedStyles(() => ({
  box: {
    marginTop: spacing[2],
    borderRadius: 10,
    padding: spacing[3],
    gap: spacing[2],
    backgroundColor: themed('#EEF6FF', '#172554'),
    borderWidth: 1,
    borderColor: themed('#CFE3FA', '#1E3A8A'),
  },
  title: { fontSize: 13, color: themed('#0065B3', '#93C5FD') },
  row: { gap: spacing[2], alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  approved: { fontSize: 14, color: themed('#087443', '#83F6C2') },
  reviewing: { fontSize: 14, color: themed('#9A5700', '#FFC57A') },
  hint: { fontSize: 13, color: themed('#526581', '#A9BFE5') },
  actions: { gap: spacing[2] },
  rejection: {
    borderRadius: 8,
    padding: spacing[2],
    gap: spacing[1],
    backgroundColor: themed('#FEF3F2', '#3B1212'),
    borderWidth: 1,
    borderColor: themed('#FECDCA', '#7A271A'),
  },
  rejectedTitle: { fontSize: 14, color: themed('#B42318', '#FDA29B') },
  rejectedReason: { fontSize: 13, color: themed('#7A271A', '#FECDCA') },
}));
