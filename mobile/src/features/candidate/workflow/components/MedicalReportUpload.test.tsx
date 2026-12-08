import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as DocumentPicker from 'expo-document-picker';
import { candidateDocumentsClient } from '../../../../lib/candidate-documents-client';
import type { CandidateDocumentChecklistItem } from '../../../../../../shared/candidateDocuments/types';
import { translations, type Language, type TranslationKey } from '../../../../../../shared/i18n/translations';
import { createQueryClientTestLifecycle } from '../../../../testSupport/queryClientTestLifecycle';
import { MedicalReportUpload } from './MedicalReportUpload';

jest.mock('sonner-native', () => ({ toast: { success: jest.fn(), error: jest.fn() }, Toaster: () => null }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

jest.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    session: { accessToken: 'candidate-token', candidateId: 'candidate-1' },
    status: 'authenticated',
    getAccessToken: () => Promise.resolve('candidate-token'),
  }),
}));

jest.mock('../../../../contexts/LanguageContext', () => ({
  useLanguage: () => ({ language: 'en', t: (key: TranslationKey) => jest.requireActual('../../../../../../shared/i18n/translations').translations.en[key] }),
}));

jest.mock('../../../../lib/candidate-documents-client', () => ({
  candidateDocumentsClient: { getChecklist: jest.fn(), uploadDocument: jest.fn(), requestDocumentAccess: jest.fn() },
}));

const { createTestQueryClient, trackRender, cleanup } = createQueryClientTestLifecycle();

afterEach(async () => {
  await cleanup();
  jest.mocked(candidateDocumentsClient.uploadDocument).mockReset();
});

function report(overrides: Partial<CandidateDocumentChecklistItem> = {}): CandidateDocumentChecklistItem {
  return {
    requirementCode: 'gamca_medical_report',
    name: 'GAMCA / Wafid Medical Report',
    required: false,
    displayPosition: 9,
    instructions: 'Upload your GAMCA / Wafid medical report as a PDF.',
    uploadRules: {
      minimumFiles: 1,
      maximumFiles: 1,
      combinedPdfAllowed: false,
      allowedSideCodes: [],
      acceptedContentTypes: ['application/pdf'],
      maximumFileSize: 5 * 1024 * 1024,
    },
    status: 'missing',
    replacementAllowed: true,
    document: null,
    ...overrides,
  } as CandidateDocumentChecklistItem;
}

function renderCard(item: CandidateDocumentChecklistItem, language: Language = 'en') {
  const t = (key: TranslationKey) => translations[language][key];
  return trackRender(
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MedicalReportUpload item={item} language={language} t={t} />
      </QueryClientProvider>
    )
  );
}

describe('MedicalReportUpload', () => {
  it('uploads the report, which the backend sends straight to review', async () => {
    jest.mocked(candidateDocumentsClient.uploadDocument).mockResolvedValue(report({ status: 'pending_review' }));
    renderCard(report());

    expect(screen.getByText('Already have your GAMCA / Wafid medical report? Upload it here and our staff will review it.')).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Upload' }));
    jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///tmp/report.pdf', name: 'report.pdf', size: 1024, mimeType: 'application/pdf', lastModified: 1 }],
    } as DocumentPicker.DocumentPickerResult);
    fireEvent.press(screen.getByRole('button', { name: 'Choose file' }));
    await screen.findByText(/Selected file: report\.pdf/);

    const buttons = screen.getAllByRole('button');
    await act(async () => {
      fireEvent.press(buttons[buttons.indexOf(screen.getByRole('button', { name: 'Cancel' })) - 1]);
    });

    await waitFor(() => expect(candidateDocumentsClient.uploadDocument).toHaveBeenCalledTimes(1));
    expect(jest.mocked(candidateDocumentsClient.uploadDocument).mock.calls[0][0].requirementCode).toBe('gamca_medical_report');
  });

  it('says the report is with staff while it is reviewed, with nothing to upload', () => {
    renderCard(report({ status: 'pending_review' }));

    expect(screen.getByText('Your report is with our staff for review.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Upload' })).toBeNull();
  });

  it('says the report was approved', () => {
    renderCard(report({ status: 'verified' }));

    expect(screen.getByText('Your report was approved.')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it("shows staff's reason for a rejected report and lets the candidate upload again", () => {
    renderCard(report({ status: 'rejected', document: { rejectionReason: 'The report is not readable.' } as CandidateDocumentChecklistItem['document'] }));

    expect(screen.getByText('Your report was not accepted')).toBeOnTheScreen();
    expect(screen.getByText('Reason: The report is not readable.')).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Upload again' }));
    expect(screen.getByRole('button', { name: 'Choose file' })).toBeOnTheScreen();
  });

  it('is shown in Urdu', () => {
    renderCard(report(), 'ur');

    expect(screen.getByText('GAMCA / وافد میڈیکل رپورٹ')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'اپ لوڈ کریں' })).toBeOnTheScreen();
  });
});
