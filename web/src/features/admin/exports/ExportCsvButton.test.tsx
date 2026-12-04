import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../../../contexts/LanguageContext';
import { triggerBlobDownload } from '../reports/triggerBlobDownload';
import { ExportCsvButton } from './ExportCsvButton';

vi.mock('../reports/triggerBlobDownload', () => ({ triggerBlobDownload: vi.fn() }));

const file = { blob: new Blob(['Name']), filename: 'payments-2026-12-04.csv' };

function renderButton(props: Parameters<typeof ExportCsvButton>[0]) {
  return render(
    <LanguageProvider>
      <QueryClientProvider client={new QueryClient()}>
        <ExportCsvButton {...props} />
      </QueryClientProvider>
    </LanguageProvider>
  );
}

describe('ExportCsvButton', () => {
  afterEach(() => vi.mocked(triggerBlobDownload).mockReset());

  it('saves the downloaded file', async () => {
    renderButton({ download: vi.fn().mockResolvedValue(file) });

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));

    await waitFor(() => expect(triggerBlobDownload).toHaveBeenCalledWith(file.blob, file.filename));
  });

  it('does nothing when the list is empty', () => {
    const download = vi.fn();
    renderButton({ download, disabled: true });

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));

    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
    expect(download).not.toHaveBeenCalled();
  });

  it('says when the download failed and retries it', async () => {
    renderButton({ download: vi.fn().mockRejectedValueOnce({ code: 'SERVER_ERROR' }).mockResolvedValue(file) });

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByText('The CSV file could not be downloaded.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(triggerBlobDownload).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('The CSV file could not be downloaded.')).not.toBeInTheDocument();
  });
});
