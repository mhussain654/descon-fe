import { Card } from '../../../../design-system';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { CandidateSignInHistory } from './SignInHistoryDialogs';

/**
 * Developer-only Sign-ins tab on the candidate page: OTPs sent, sign-ins,
 * last app use and the recent history. CandidateWorkspace shows the tab only
 * with view_authentication_logs; the backend enforces it either way.
 */
export function CandidateSignInsCard({ candidateId }: { candidateId: string }) {
  const { t } = useLanguage();

  return (
    <Card noPadding className="p-4 sm:p-5">
      <h2 className="font-semibold text-text-primary">{t('adminCandidateSignInsTitle')}</h2>
      <p className="mb-4 mt-1 text-xs text-text-secondary">{t('adminAuthLogsCandidatesHelp')}</p>
      <div className="max-w-2xl space-y-5">
        <CandidateSignInHistory candidateId={candidateId} />
      </div>
    </Card>
  );
}
