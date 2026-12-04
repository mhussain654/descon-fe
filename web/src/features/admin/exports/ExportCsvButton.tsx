import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { Button, RetryBanner } from '../../../design-system';
import { triggerBlobDownload } from '../reports/triggerBlobDownload';

interface ExportCsvButtonProps {
  /** Fetches the CSV for the filters currently on the page. */
  download: () => Promise<{ blob: Blob; filename: string }>;
  /** When the list has nothing to export. */
  disabled?: boolean;
  className?: string;
}

/** "Export CSV" on an admin list: downloads every record the filters match, not just the visible page. */
export function ExportCsvButton({ download, disabled, className }: ExportCsvButtonProps) {
  const { t } = useLanguage();
  // A mutation: a one-off action with nothing to cache.
  const csv = useMutation({
    mutationFn: async () => {
      const file = await download();
      triggerBlobDownload(file.blob, file.filename);
    },
  });

  return (
    <div className={`flex flex-col items-end gap-2 ${className ?? ''}`}>
      <Button variant="primary" size="sm" leadingIcon={<Download className="h-4 w-4" aria-hidden="true" />}
        loading={csv.isPending} disabled={disabled} onClick={() => csv.mutate()}>
        {t('adminExportCsv')}
      </Button>
      {csv.isError ? <RetryBanner message={t('adminExportCsvError')} retryLabel={t('retry')} onRetry={() => csv.mutate()} /> : null}
    </div>
  );
}
