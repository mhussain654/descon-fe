import { ExternalLink } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';

/**
 * Opens a preview's short-lived link in a new browser tab, where the browser's
 * own viewer can zoom, rotate and print. The link is the same expiring one the
 * preview shows, never a permanent URL.
 */
export function OpenInNewTabLink({ url }: { url: string }) {
  const { t } = useLanguage();
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-brand hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ExternalLink className="h-4 w-4" aria-hidden="true" />
      {t('adminDocumentPreviewOpenNewTab')}
    </a>
  );
}
