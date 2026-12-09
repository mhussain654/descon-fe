import { FolderDown } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Button, Card, ValidationMessage } from '../../../../design-system';
import { triggerBlobDownload } from '../../reports/triggerBlobDownload';
import { useCandidateDocumentArchive } from '../hooks/useDocumentDownloads';

/** The candidate page's Documents tab: this candidate's submitted documents as one ZIP, at once. */
export function CandidateDocumentsArchiveButton({ candidateId }: { candidateId: string }) {
  const { t } = useLanguage();
  const archive = useCandidateDocumentArchive();

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-secondary">{t('adminCandidateDocumentsArchiveHint')}</p>
        <Button
          variant="outline"
          loading={archive.isPending}
          onClick={() => archive.mutate(candidateId, { onSuccess: (file) => triggerBlobDownload(file.blob, file.filename) })}
        >
          <FolderDown className="me-1.5 h-4 w-4" aria-hidden="true" />
          {t('adminCandidateDocumentsArchiveAction')}
        </Button>
      </div>
      {archive.isError ? (
        <div className="mt-3">
          <ValidationMessage>{archive.error.message || t('somethingWentWrong')}</ValidationMessage>
        </div>
      ) : null}
    </Card>
  );
}
