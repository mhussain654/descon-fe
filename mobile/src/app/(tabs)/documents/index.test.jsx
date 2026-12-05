import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ActionSheetIOS, Image, Keyboard, Linking, Platform, RefreshControl, Text } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { AuthProvider, useAuth } from "../../../contexts/AuthContext";
import { LanguageProvider } from "../../../contexts/LanguageContext";
import { candidateDocumentsClient } from "../../../lib/candidate-documents-client";
import { applicationProgressClient } from "../../../lib/application-progress-client";
import { candidateBankDetailsClient } from "../../../lib/candidate-bank-details-client";
import { createQueryClientTestLifecycle } from "../../../testSupport/queryClientTestLifecycle";
import DocumentsScreen from "./index";
import { candidateNotificationsClient } from "../../../lib/candidate-notifications-client";

// Matches design-system/toast.test.ts's own mock -- without it, toast.success()
// throws "ToastContext is not initialized" (no <Toaster/> is mounted here),
// which was silently aborting the rest of useSubmitDocuments' onSuccess
// callback before it ever reached setConfirmOpen(false).
jest.mock("sonner-native", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn(), dismiss: jest.fn() },
  Toaster: () => null,
}));

const TEST_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: (...args) => mockReplace(...args), push: (...args) => mockPush(...args), back: jest.fn() }),
}));

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() =>
    Promise.resolve(
      JSON.stringify({
        accessToken: "candidate-access-token",
        refreshToken: "refresh",
        candidateId: "candidate-public-id-1",
        candidateName: "Ahmed Ali",
        preferredLocale: "en",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        consent: { currentPolicyVersion: "v1", accepted: true, acceptedAt: "2026-09-06T12:00:00Z" },
      })
    )
  ),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve()),
}));

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

jest.mock("@react-navigation/native", () => ({ useFocusEffect: () => {} }));

jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

// Candidates can upload PDFs or photos (uploadOptions.ts); the "PDF-only
// uploads" block below checks the setting that hides the photo options.
let mockPdfOnlyUploads = false;
jest.mock("../../../features/candidate/documents/uploadOptions", () => {
  const actual = jest.requireActual("../../../features/candidate/documents/uploadOptions");
  const current = () => actual.createUploadOptions(mockPdfOnlyUploads);
  return {
    ...actual,
    offeredContentTypes: (rules) => current().offeredContentTypes(rules),
    offersPhotoCapture: (rules) => current().offersPhotoCapture(rules),
    offeredPairModes: (layout) => current().offeredPairModes(layout),
  };
});

jest.mock("../../../lib/candidate-documents-client", () => ({
  candidateDocumentsClient: { getChecklist: jest.fn(), uploadDocument: jest.fn(), requestDocumentAccess: jest.fn() },
}));
jest.mock("../../../lib/application-progress-client", () => ({
  applicationProgressClient: { getProgress: jest.fn(), submitDocuments: jest.fn() },
}));
jest.mock("../../../lib/candidate-bank-details-client", () => ({
  candidateBankDetailsClient: { getBankDetail: jest.fn(), submitBankDetail: jest.fn() },
}));

function documentsSummary(overrides = {}) {
  return {
    requiredTotal: 1,
    missing: 1,
    uploaded: 0,
    pendingReview: 0,
    verified: 0,
    rejected: 0,
    submittedTotal: 0,
    completionPercentage: 0,
    canSubmit: false,
    submissionState: "incomplete",
    blockingRequirements: [],
    ...overrides,
  };
}

function progress(overrides = {}) {
  return {
    candidateStatus: "registered",
    currentWorkflowStage: { code: "registered", name: "Registered" },
    documents: documentsSummary(),
    ...overrides,
  };
}

/** Backend upload rules for an ordinary single-file document. */
const SINGLE_FILE_RULES = {
  minimumFiles: 1,
  maximumFiles: 1,
  combinedPdfAllowed: false,
  allowedSideCodes: [],
  acceptedContentTypes: ["application/pdf", "image/jpeg", "image/png"],
  maximumFileSize: 5 * 1024 * 1024,
};

function item(overrides = {}) {
  return {
    requirementCode: "passport",
    name: "Passport",
    required: true,
    displayPosition: 1,
    instructions: null,
    uploadRules: SINGLE_FILE_RULES,
    status: "missing",
    replacementAllowed: true,
    document: null,
    ...overrides,
  };
}

function uploadedDocument(overrides = {}) {
  return {
    id: "30fcedd6-7fe6-4d12-a5ae-f6b5ef3d91dd",
    fileName: "passport.pdf",
    contentType: "application/pdf",
    uploadedAt: "2026-08-26T12:00:00Z",
    rejectionReason: null,
    complianceStatus: "not_applicable",
    files: [{ id: "file-1", sideCode: null, position: 1, fileName: "passport.pdf", contentType: "application/pdf", fileSize: 1024 }],
    ...overrides,
  };
}

function submissionResult(overrides = {}) {
  return {
    message: "Documents submitted for review.",
    submissionId: "0f5b8c9a-4f88-440d-94eb-cf70f780ff95",
    submittedAt: "2026-08-26T12:00:00Z",
    submissionState: "submitted",
    documents: { requiredTotal: 1, pendingReview: 1, canSubmit: false },
    ...overrides,
  };
}

function pdfAsset(name = "passport.pdf", size = 1024) {
  return {
    uri: `file:///tmp/${name}`,
    name,
    size,
    mimeType: "application/pdf",
    lastModified: 1_700_000_000_000,
  };
}

function imagePickerAsset(overrides = {}) {
  return {
    uri: "file:///tmp/photo.jpg",
    fileName: "photo.jpg",
    fileSize: 2048,
    mimeType: "image/jpeg",
    width: 1200,
    height: 1600,
    ...overrides,
  };
}

function grantedPermission() {
  return { status: "granted", granted: true, canAskAgain: true, expires: "never" };
}

function deniedPermission(canAskAgain) {
  return { status: "denied", granted: false, canAskAgain, expires: "never" };
}

function bankDetailSummary(overrides = {}) {
  return { status: "missing", bankDetail: null, ...overrides };
}

function bankDetail(overrides = {}) {
  return {
    id: "d86f5c87-4379-433a-9a29-c8c3d51f859a",
    status: "submitted",
    accountTitle: "Ahmed Ali",
    accountNumber: "****************6702",
    bankName: "Meezan Bank",
    proof: { fileName: "cheque.pdf", contentType: "application/pdf", fileSize: 123456, uploadedAt: "2026-08-28T12:00:00Z" },
    submittedAt: "2026-08-28T12:00:00Z",
    updatedAt: "2026-08-28T12:00:00Z",
    ...overrides,
  };
}

const { createTestQueryClient, trackRender, cleanup } = createQueryClientTestLifecycle();

// BankDetailsPanel unconditionally queries bank-detail state as soon as it
// mounts -- default it to the "missing" state here so the pre-existing
// tests below (none of which are about bank details) don't each need their
// own mock, mirroring web's identical page.test.jsx convention.
// The file picker reports no pixel size, so a picked JPEG/PNG is measured with
// Image.getSize; photos are 1200 x 1600 unless a test says otherwise.
let mockImageSize = { width: 1200, height: 1600 };
// Tests run as iPhone, where "Choose file" first asks Photo library or Files
// (fileSourceChooser.ts); the candidate picks Files unless a test says otherwise.
const PHOTO_LIBRARY = 0;
const FILES = 1;
const CANCEL = 2;
let mockSheetChoice = FILES;

beforeEach(() => {
  candidateBankDetailsClient.getBankDetail.mockResolvedValue(bankDetailSummary());
  mockImageSize = { width: 1200, height: 1600 };
  jest.spyOn(Image, "getSize").mockImplementation((_uri, onSuccess) => onSuccess(mockImageSize.width, mockImageSize.height));
  mockSheetChoice = FILES;
  jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockClear().mockImplementation((_options, onChoice) => onChoice(mockSheetChoice));
});

afterEach(async () => {
  await cleanup();
  jest.mocked(candidateDocumentsClient.getChecklist).mockReset();
  jest.mocked(candidateDocumentsClient.uploadDocument).mockReset();
  jest.mocked(candidateDocumentsClient.requestDocumentAccess).mockReset();
  jest.mocked(applicationProgressClient.getProgress).mockReset();
  jest.mocked(applicationProgressClient.submitDocuments).mockReset();
  jest.mocked(candidateBankDetailsClient.getBankDetail).mockReset();
  jest.mocked(candidateBankDetailsClient.submitBankDetail).mockReset();
  jest.mocked(DocumentPicker.getDocumentAsync).mockReset();
  jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockReset();
  jest.mocked(ImagePicker.requestMediaLibraryPermissionsAsync).mockReset();
  jest.mocked(ImagePicker.launchCameraAsync).mockReset();
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockReset();
  mockReplace.mockReset();
  // Two tests below persist "ur" via AsyncStorage (there's no in-memory
  // LanguageContext reset between tests the way web's localStorage-cleanup
  // afterEach handles) -- without removing it here, every test running
  // after either of them in file order silently renders in Urdu instead of
  // the English strings it actually asserts on.
  const AsyncStorage = require("@react-native-async-storage/async-storage");
  await AsyncStorage.removeItem("descon.language");
});

/** Test-only harness: mounted alongside DocumentsScreen inside the same AuthProvider so a test can end the session mid-flight, mirroring how a real logout could race an in-flight upload's response. */
function LogoutTrigger() {
  const { logout } = useAuth();
  return <Text onPress={() => logout()}>test-logout-trigger</Text>;
}

jest.mock("../../../lib/candidate-notifications-client", () => ({
  candidateNotificationsClient: { list: jest.fn(() => Promise.resolve({ enabled: false, showBell: false, showTab: false, items: [], unreadCount: 0 })) },
}));

function renderDocumentsScreen() {
  const queryClient = createTestQueryClient();
  return trackRender(
    render(
      <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
        <QueryClientProvider client={queryClient}>
          <LanguageProvider>
            <AuthProvider>
              <DocumentsScreen />
            </AuthProvider>
          </LanguageProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    )
  );
}


// The open panel's own Upload button. The row action that opened the panel is
// also named "Upload"; the panel's button is the one right before its Cancel.
function panelUploadButton() {
  const buttons = screen.getAllByRole("button");
  return buttons[buttons.indexOf(screen.getByRole("button", { name: "Cancel" })) - 1];
}

describe("DocumentsScreen", () => {
  it("shows a loading state before the checklist resolves", async () => {
    candidateDocumentsClient.getChecklist.mockReturnValue(new Promise(() => {}));
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    // This is the first test in the file to mount DocumentsScreen, so it's
    // also the first to pay for useFonts' async load and AuthProvider's
    // SecureStore restore -- a slower/loaded CI runner can push that past
    // findByText's default ~1s timeout even though nothing here is
    // otherwise racy (getChecklist deliberately never resolves). A longer,
    // explicit timeout only widens the window; it doesn't change what's
    // being asserted.
    expect(await screen.findByText("Loading…", {}, { timeout: 5000 })).toBeOnTheScreen();
  });

  it("shows an empty state, not zeroed stat tiles, when the checklist has no requirements", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress({ documents: documentsSummary({ requiredTotal: 0 }) }));
    renderDocumentsScreen();

    expect(await screen.findByText("No documents required")).toBeOnTheScreen();
    expect(screen.getByText("There is nothing to upload right now.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
  });

  function summaryCount(group) {
    return within(screen.getByTestId(`documents-summary-${group}`));
  }

  it("shows Approved, Uploaded and the fixed Required total before submitting, counting the bank account", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ requirementCode: "passport", status: "uploaded", document: uploadedDocument() }),
      item({ requirementCode: "cnic", name: "CNIC", status: "uploaded", document: uploadedDocument() }),
      item({ requirementCode: "cv", name: "CV", status: "missing" }),
      item({ requirementCode: "polio_certificate", name: "Polio", status: "missing", required: false }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    candidateBankDetailsClient.getBankDetail.mockResolvedValue(bankDetailSummary({ status: "missing", bankDetail: null }));
    renderDocumentsScreen();

    await screen.findByText("Passport");
    // Required is every required item (passport, CNIC, CV and the bank account), however many are uploaded.
    await waitFor(() => expect(summaryCount("required").getByText("4")).toBeOnTheScreen());
    expect(summaryCount("required").getByText("Required")).toBeOnTheScreen();
    expect(summaryCount("uploaded").getByText("2")).toBeOnTheScreen();
    expect(summaryCount("approved").getByText("0")).toBeOnTheScreen();
    expect(screen.queryByTestId("documents-summary-under_approval")).toBeNull();
    expect(screen.queryByTestId("documents-summary-rejected")).toBeNull();
  });

  it("switches to Approved, Under Approval and Rejected once the documents are submitted for review", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ requirementCode: "passport", status: "verified", document: uploadedDocument() }),
      item({ requirementCode: "cnic", name: "CNIC", status: "verified", document: uploadedDocument() }),
      item({ requirementCode: "photograph", name: "Photo", status: "pending_review", document: uploadedDocument() }),
      item({ requirementCode: "cv", name: "CV", status: "rejected", document: uploadedDocument() }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    candidateBankDetailsClient.getBankDetail.mockResolvedValue(bankDetailSummary({ status: "submitted", bankDetail: bankDetail() }));
    renderDocumentsScreen();

    await screen.findByText("Passport");
    // The photo and the bank account are under approval.
    await waitFor(() => expect(summaryCount("under_approval").getByText("2")).toBeOnTheScreen());
    expect(summaryCount("approved").getByText("2")).toBeOnTheScreen();
    expect(summaryCount("rejected").getByText("1")).toBeOnTheScreen();
    expect(screen.queryByTestId("documents-summary-required")).toBeNull();
    expect(screen.queryByTestId("documents-summary-uploaded")).toBeNull();
    // Each row shows its own step: Approved, Under Approval or Rejected.
    expect(screen.getAllByText(/^Approved • /)).toHaveLength(2);
    // The photo and the bank account (each with its date).
    expect(screen.getAllByText(/^Under Approval • /)).toHaveLength(2);
    expect(screen.getByText(/^Rejected • /)).toBeOnTheScreen();
    expect(screen.queryByText("Missing")).toBeNull();
    expect(screen.queryByText("Pending review")).toBeNull();
  });

  it("renders a required missing document with an Upload action", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing", required: true })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    await screen.findByText("Passport");
    // The row's status and the summary tile both say Required.
    expect(screen.getAllByText("Required").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("button", { name: "Upload" })).toBeOnTheScreen();
  });

  it("renders a verified document with no upload/replace action when replacement isn't allowed", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ status: "verified", document: uploadedDocument(), replacementAllowed: false }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    await screen.findByText("Passport");
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Replace" })).toBeNull();
  });

  it("does not show an expandable View/Download row for a document with no file attached yet", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing", document: null })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    await screen.findByText("Passport");
    expect(screen.queryByRole("button", { name: "View" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
  });

  it("expands a view-only document row on tap to reveal View and Download actions, collapsing on a second tap", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ status: "verified", document: uploadedDocument(), replacementAllowed: false }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    await screen.findByText("Passport");
    expect(screen.queryByRole("button", { name: "View" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "Passport" }));

    expect(await screen.findByRole("button", { name: "View" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Download" })).toBeOnTheScreen();

    fireEvent.press(screen.getByRole("button", { name: "Passport" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "View" })).toBeNull());
  });

  it("keeps only one card open: opening Bank Account Details closes a document's panel, and back again", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ status: "verified", document: uploadedDocument(), replacementAllowed: false }),
    ]);
    candidateBankDetailsClient.getBankDetail.mockResolvedValue(bankDetailSummary({ status: "verified", bankDetail: bankDetail({ status: "verified" }) }));
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();
    const locked = "Your bank details are verified and can no longer be changed. Contact Descon MPS if they are wrong.";

    await screen.findByText("Passport");
    fireEvent.press(screen.getByRole("button", { name: "Passport" }));
    expect(await screen.findByRole("button", { name: "View" })).toBeOnTheScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Update bank details" }));
    expect(await screen.findByText(locked)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "View" })).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "Passport" }));
    expect(await screen.findByRole("button", { name: "View" })).toBeOnTheScreen();
    expect(screen.queryByText(locked)).toBeNull();
  });

  it("requests a signed URL on View and hands it to the OS via Linking.openURL, for a document with no other action", async () => {
    const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
    process.env.EXPO_PUBLIC_API_BASE_URL = "http://localhost:3000/api/v1";
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ status: "verified", document: uploadedDocument(), replacementAllowed: false }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    candidateDocumentsClient.requestDocumentAccess.mockResolvedValue({
      documentId: "30fcedd6-7fe6-4d12-a5ae-f6b5ef3d91dd",
      url: "/rails/active_storage/blobs/proxy/abc/passport.pdf",
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
    renderDocumentsScreen();

    await screen.findByText("Passport");
    fireEvent.press(screen.getByRole("button", { name: "Passport" }));
    await act(async () => {
      fireEvent.press(await screen.findByRole("button", { name: "View" }));
    });

    await waitFor(() => expect(openURL).toHaveBeenCalledTimes(1));
    expect(candidateDocumentsClient.requestDocumentAccess).toHaveBeenCalledWith(
      "candidate-access-token",
      "30fcedd6-7fe6-4d12-a5ae-f6b5ef3d91dd",
      "inline",
      "file-1"
    );
    expect(openURL.mock.calls[0][0]).toContain("/rails/active_storage/blobs/proxy/abc/passport.pdf");
    openURL.mockRestore();
    process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
  });

  it("requests an attachment-disposition signed URL on Download", async () => {
    const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
    process.env.EXPO_PUBLIC_API_BASE_URL = "http://localhost:3000/api/v1";
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ status: "verified", document: uploadedDocument(), replacementAllowed: false }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    candidateDocumentsClient.requestDocumentAccess.mockResolvedValue({
      documentId: "30fcedd6-7fe6-4d12-a5ae-f6b5ef3d91dd",
      url: "/rails/active_storage/blobs/proxy/abc/passport.pdf?disposition=attachment",
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
    renderDocumentsScreen();

    await screen.findByText("Passport");
    fireEvent.press(screen.getByRole("button", { name: "Passport" }));
    await act(async () => {
      fireEvent.press(await screen.findByRole("button", { name: "Download" }));
    });

    await waitFor(() => expect(openURL).toHaveBeenCalledTimes(1));
    expect(candidateDocumentsClient.requestDocumentAccess).toHaveBeenCalledWith(
      "candidate-access-token",
      "30fcedd6-7fe6-4d12-a5ae-f6b5ef3d91dd",
      "attachment",
      "file-1"
    );
    openURL.mockRestore();
    process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
  });

  it("reveals view/download and replacement only after expanding a rejected card", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ status: "rejected", document: uploadedDocument({ rejectionReason: "Photo is blurry." }), replacementAllowed: true }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    await screen.findByText("Passport");
    expect(screen.queryByText("Replace")).toBeNull();
    expect(screen.queryByRole("button", { name: "View" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Passport" }));
    expect(screen.getByRole("button", { name: "Passport" }).props.accessibilityState.expanded).toBe(true);
    expect(screen.getByRole("button", { name: "Replace" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Choose file" })).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Replace" }));
    expect(screen.getByRole("button", { name: "Choose file" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "View" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Download" })).toBeOnTheScreen();
  });

  it("shows a generic error and never calls Linking.openURL when the signed URL does not resolve to our own API origin (fails closed)", async () => {
    const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
    process.env.EXPO_PUBLIC_API_BASE_URL = "http://localhost:3000/api/v1";
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ status: "verified", document: uploadedDocument(), replacementAllowed: false }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    candidateDocumentsClient.requestDocumentAccess.mockResolvedValue({
      documentId: "30fcedd6-7fe6-4d12-a5ae-f6b5ef3d91dd",
      url: "https://evil.example/passport.pdf",
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
    renderDocumentsScreen();

    await screen.findByText("Passport");
    fireEvent.press(screen.getByRole("button", { name: "Passport" }));
    await act(async () => {
      fireEvent.press(await screen.findByRole("button", { name: "View" }));
    });

    expect(await screen.findByText("Something went wrong.")).toBeOnTheScreen();
    expect(openURL).not.toHaveBeenCalled();
    openURL.mockRestore();
    process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
  });

  it("shows the specific error inside the expanded panel when the backend reports the document's attachment is missing", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ status: "verified", document: uploadedDocument(), replacementAllowed: false }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    candidateDocumentsClient.requestDocumentAccess.mockRejectedValue({
      code: "DOCUMENT_ATTACHMENT_MISSING",
      message: "The requested document file is unavailable.",
    });
    renderDocumentsScreen();

    await screen.findByText("Passport");
    fireEvent.press(screen.getByRole("button", { name: "Passport" }));
    await act(async () => {
      fireEvent.press(await screen.findByRole("button", { name: "View" }));
    });

    expect(await screen.findByText("The requested document file is unavailable.")).toBeOnTheScreen();
  });

  it("ends the session and returns to sign-in when viewing a document fails because the session expired", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ status: "verified", document: uploadedDocument(), replacementAllowed: false }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    candidateDocumentsClient.requestDocumentAccess.mockRejectedValue({ code: "SESSION_EXPIRED" });
    renderDocumentsScreen();

    await screen.findByText("Passport");
    fireEvent.press(screen.getByRole("button", { name: "Passport" }));
    await act(async () => {
      fireEvent.press(await screen.findByRole("button", { name: "View" }));
    });

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
  });

  it("shows the rejection reason for a rejected document", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ status: "rejected", document: uploadedDocument({ rejectionReason: "Photo is blurry." }) }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    expect(await screen.findByText("Photo is blurry.")).toBeOnTheScreen();
  });

  it("shows the PCC compliance state for a police-character document nearing expiry", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({
        requirementCode: "police_character",
        name: "Police Character Certificate",
        status: "verified",
        replacementAllowed: false,
        document: uploadedDocument({ complianceStatus: "near_expiry" }),
      }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    expect(await screen.findByText(/Expiring soon/)).toBeOnTheScreen();
  });

  it("clearly requests a new PCC and issue date once the current one has expired and replacement is allowed", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({
        requirementCode: "police_character",
        name: "Police Character Certificate",
        status: "verified",
        replacementAllowed: true,
        document: uploadedDocument({ complianceStatus: "expired" }),
      }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    expect(await screen.findByText(/Expired/)).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Police Character Certificate" }));
    fireEvent.press(screen.getByRole("button", { name: "Replace" }));

    expect(await screen.findByLabelText("Police Character Certificate issue date")).toBeOnTheScreen();
  });

  it("shows a submit-for-review button only when the backend reports canSubmit", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "uploaded", document: uploadedDocument() })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress({ documents: documentsSummary({ canSubmit: true }) }));
    renderDocumentsScreen();

    expect(await screen.findByRole("button", { name: "Submit for review" })).toBeOnTheScreen();
  });

  it("pins the submit bar outside the scrolling list, with a ready message, and hides it while the keyboard is open", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "uploaded", document: uploadedDocument() })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress({ documents: documentsSummary({ canSubmit: true }) }));
    const keyboardListeners = {};
    jest.spyOn(Keyboard, "addListener").mockImplementation((event, listener) => {
      keyboardListeners[event] = listener;
      return { remove: jest.fn() };
    });
    renderDocumentsScreen();

    expect(await screen.findByText("All documents are uploaded. Submit them for review.")).toBeOnTheScreen();
    expect(screen.getAllByRole("button", { name: "Submit for review" })).toHaveLength(1);

    act(() => {
      keyboardListeners.keyboardDidShow();
    });
    expect(screen.queryByRole("button", { name: "Submit for review" })).toBeNull();

    act(() => {
      keyboardListeners.keyboardDidHide();
    });
    expect(screen.getByRole("button", { name: "Submit for review" })).toBeOnTheScreen();
  });

  it("does not show a submit-for-review button when the backend reports canSubmit as false", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    await screen.findByText("Passport");
    expect(screen.queryByRole("button", { name: "Submit for review" })).toBeNull();
  });

  it("submits the checklist for review after confirming", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "uploaded", document: uploadedDocument() })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress({ documents: documentsSummary({ canSubmit: true }) }));
    applicationProgressClient.submitDocuments.mockResolvedValue(submissionResult());
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Submit for review" }));
    await screen.findByText("Submit documents for review?");
    // A bare `fireEvent.press` here starts the mutation but doesn't await the
    // microtask chain that resolves it (mutationFn -> onSuccess ->
    // setConfirmOpen(false)) -- without wrapping it in `act`, React defers
    // committing that state update to a low-priority scheduling lane that
    // the react-test-renderer takes ~3s to flush on its own, well past the
    // `waitFor` below's default 1s timeout, even though the dialog's own
    // state closes correctly and near-instantly in the real app. Wrapping
    // the press in `act(async () => ...)` flushes that chain immediately.
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Submit" }));
    });

    await waitFor(() => expect(screen.queryByText("Submit documents for review?")).toBeNull());
    expect(applicationProgressClient.submitDocuments).toHaveBeenCalledTimes(1);
  });

  it("ends the session and returns to sign-in on a session-expired error during submission", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "uploaded", document: uploadedDocument() })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress({ documents: documentsSummary({ canSubmit: true }) }));
    applicationProgressClient.submitDocuments.mockRejectedValue({ code: "SESSION_EXPIRED" });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Submit for review" }));
    await screen.findByText("Submit documents for review?");
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Submit" }));
    });

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
  });

  it("picks, validates and uploads a missing document, replacing the row with the server's response", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset()] });
    let resolveUpload;
    candidateDocumentsClient.uploadDocument.mockReturnValue(
      new Promise((resolve) => {
        resolveUpload = resolve;
      })
    );
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
    await screen.findByText(/Selected file: passport\.pdf/);
    fireEvent.press(panelUploadButton());

    expect(await screen.findByText("Uploading…")).toBeOnTheScreen();

    resolveUpload(item({ status: "uploaded", document: uploadedDocument() }));
    // The row reads Uploaded until the documents are submitted for review.
    await waitFor(() => expect(screen.getByText(/^Uploaded • /)).toBeOnTheScreen());
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });

  it("refreshes application progress after a successful upload, so Dashboard/Status next-action and counts don't go stale", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset()] });
    candidateDocumentsClient.uploadDocument.mockResolvedValue(item({ status: "uploaded", document: uploadedDocument() }));
    renderDocumentsScreen();

    await screen.findByText("Passport");
    const progressCallsBeforeUpload = applicationProgressClient.getProgress.mock.calls.length;

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
    await screen.findByText(/Selected file: passport\.pdf/);
    await act(async () => {
      fireEvent.press(panelUploadButton());
    });

    await waitFor(() =>
      expect(applicationProgressClient.getProgress.mock.calls.length).toBeGreaterThan(progressCallsBeforeUpload)
    );
  });

  it("does not show a stale success toast or update the cache when the candidate logs out while an upload is still in flight", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset()] });
    let resolveUpload;
    candidateDocumentsClient.uploadDocument.mockReturnValue(
      new Promise((resolve) => {
        resolveUpload = resolve;
      })
    );
    const queryClient = createTestQueryClient();
    trackRender(
      render(
        <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
          <QueryClientProvider client={queryClient}>
            <LanguageProvider>
              <AuthProvider>
                <DocumentsScreen />
                <LogoutTrigger />
              </AuthProvider>
            </LanguageProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      )
    );

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
    await screen.findByText(/Selected file: passport\.pdf/);
    fireEvent.press(panelUploadButton());
    await screen.findByText("Uploading…");

    const { toast } = require("sonner-native");
    jest.mocked(toast.success).mockClear();

    await act(async () => {
      fireEvent.press(screen.getByText("test-logout-trigger"));
    });

    await act(async () => {
      resolveUpload(item({ status: "uploaded", document: uploadedDocument() }));
    });

    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows the selected file's type and size alongside its name", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset("passport.pdf", 1536)] });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));

    expect(await screen.findByText("Selected file: passport.pdf • PDF • 1.5 KB")).toBeOnTheScreen();
  });

  it("takes a photo with the camera once permission is granted, showing a local preview before upload", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue(grantedPermission());
    ImagePicker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [imagePickerAsset()] });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Take photo" }));
    });

    expect(await screen.findByText(/Selected file: photo\.jpg • JPEG/)).toBeOnTheScreen();
    expect(screen.UNSAFE_getByType(Image).props.source).toEqual({ uri: "file:///tmp/photo.jpg" });
  });

  it("chooses an image from the gallery once permission is granted", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    ImagePicker.requestMediaLibraryPermissionsAsync.mockResolvedValue(grantedPermission());
    ImagePicker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [imagePickerAsset({ fileName: "gallery.png", mimeType: "image/png" })] });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      mockSheetChoice = PHOTO_LIBRARY;
      fireEvent.press(screen.getByRole("button", { name: "Choose file" }));
    });

    expect(await screen.findByText(/Selected file: gallery\.png • PNG/)).toBeOnTheScreen();
  });

  it("refuses a camera photo under 500 x 500 pixels, saying how small it is", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue(grantedPermission());
    ImagePicker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [imagePickerAsset({ width: 640, height: 480 })] });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Take photo" }));
    });

    expect(
      await screen.findByText("This photo is too small (640 × 480 px). Use a clearer photo at least 500 × 500 px, or upload a PDF.")
    ).toBeOnTheScreen();
    expect(screen.queryByText(/Selected file: photo\.jpg/)).toBeNull();
  });

  it("refuses a chosen image file under 500 x 500 pixels, and accepts the next one that is large enough", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    const image = { uri: "file:///tmp/scan.png", name: "scan.png", size: 2048, mimeType: "image/png", lastModified: 1_700_000_000_000 };
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [image] });
    mockImageSize = { width: 499, height: 900 };
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Choose file" }));
    });
    expect(await screen.findByText(/This photo is too small \(499 × 900 px\)/)).toBeOnTheScreen();

    mockImageSize = { width: 500, height: 500 };
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Choose file" }));
    });
    expect(await screen.findByText(/Selected file: scan\.png • PNG/)).toBeOnTheScreen();
    expect(screen.queryByText(/This photo is too small/)).toBeNull();
  });

  it("asks Photo library or Files on iPhone when Choose file is pressed, and does nothing on cancel", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    mockSheetChoice = CANCEL;
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Choose file" }));
    });

    expect(ActionSheetIOS.showActionSheetWithOptions).toHaveBeenCalledWith(
      { options: ["Photo library", "Files", "Cancel"], cancelButtonIndex: 2 },
      expect.any(Function)
    );
    expect(DocumentPicker.getDocumentAsync).not.toHaveBeenCalled();
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(screen.getByText("No file chosen")).toBeOnTheScreen();
  });

  it("opens the file picker straight away on Android, which already includes the gallery", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset()] });
    const originalOS = Platform.OS;
    Platform.OS = "android";
    try {
      renderDocumentsScreen();
      fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
      await act(async () => {
        fireEvent.press(screen.getByRole("button", { name: "Choose file" }));
      });

      expect(await screen.findByText(/Selected file: passport\.pdf/)).toBeOnTheScreen();
      expect(ActionSheetIOS.showActionSheetWithOptions).not.toHaveBeenCalled();
    } finally {
      Platform.OS = originalOS;
    }
  });

  it("silently ignores a cancelled document/file pick, showing no error", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: true, assets: null });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Choose file" }));
    });

    expect(screen.getByText("No file chosen")).toBeOnTheScreen();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("silently ignores a cancelled camera capture, showing no error", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue(grantedPermission());
    ImagePicker.launchCameraAsync.mockResolvedValue({ canceled: true, assets: null });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Take photo" }));
    });

    expect(screen.getByText("No file chosen")).toBeOnTheScreen();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("silently ignores a cancelled gallery pick, showing no error", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    ImagePicker.requestMediaLibraryPermissionsAsync.mockResolvedValue(grantedPermission());
    ImagePicker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      mockSheetChoice = PHOTO_LIBRARY;
      fireEvent.press(screen.getByRole("button", { name: "Choose file" }));
    });

    expect(screen.getByText("No file chosen")).toBeOnTheScreen();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows recoverable guidance when camera permission is denied but can be asked again, never launching the camera", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue(deniedPermission(true));
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Take photo" }));
    });

    expect(await screen.findByText("Allow camera access to take a photo, or choose a file instead.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Open Settings" })).toBeNull();
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it("shows an Open Settings action when camera permission is permanently blocked, and opens device settings", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue(deniedPermission(false));
    const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Take photo" }));
    });

    expect(await screen.findByText("Camera access is turned off for this app. Open Settings to allow it, or choose a file instead.")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Open Settings" }));
    expect(openSettings).toHaveBeenCalled();
    openSettings.mockRestore();
  });

  it("shows an Open Settings action when photo library permission is permanently blocked", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    ImagePicker.requestMediaLibraryPermissionsAsync.mockResolvedValue(deniedPermission(false));
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      mockSheetChoice = PHOTO_LIBRARY;
      fireEvent.press(screen.getByRole("button", { name: "Choose file" }));
    });

    expect(
      await screen.findByText("Photo access is turned off for this app. Open Settings to allow it, or choose a file instead.")
    ).toBeOnTheScreen();
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it("still allows choosing a file from the document picker when camera access is unavailable", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue(deniedPermission(false));
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset()] });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Take photo" }));
    });
    await screen.findByText("Camera access is turned off for this app. Open Settings to allow it, or choose a file instead.");

    fireEvent.press(screen.getByRole("button", { name: "Choose file" }));
    await screen.findByText(/Selected file: passport\.pdf/);
  });

  it.each([
    ["a PDF-only requirement", ["application/pdf"]],
  ])(
    "hides camera/gallery capture for %s, offering only Choose file -- decided by the backend's accepted types",
    async (_label, acceptedContentTypes) => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([
        item({
          requirementCode: "cv",
          name: "CV / Resume",
          status: "missing",
          uploadRules: { ...SINGLE_FILE_RULES, acceptedContentTypes },
        }),
      ]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Upload" }));

      expect(screen.queryByRole("button", { name: "Take photo" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Choose from gallery" })).toBeNull();
      expect(screen.queryByText("Make sure the whole document is visible, right-side up and not cropped.")).toBeNull();
      expect(screen.getByRole("button", { name: "Choose file" })).toBeOnTheScreen();
    }
  );

  it("still shows camera/gallery capture for a physical document like the police character certificate", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ requirementCode: "police_character", name: "Police Character Certificate", status: "missing" }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));

    expect(screen.getByRole("button", { name: "Take photo" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Choose file" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Choose from gallery" })).toBeNull();
  });

  it("does not show the PCC issue-date field for a non-PCC requirement", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    expect(screen.queryByLabelText("Police Character Certificate issue date")).toBeNull();
  });

  it("requires the PCC issue date before submitting, without calling the API", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ requirementCode: "police_character", name: "Police Character Certificate", status: "missing" }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset()] });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    expect(screen.getByLabelText("Police Character Certificate issue date")).toBeOnTheScreen();
    fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
    await screen.findByText(/Selected file: passport\.pdf/);
    fireEvent.press(panelUploadButton());

    expect(await screen.findByText("Choose the Police Character Certificate issue date.")).toBeOnTheScreen();
    expect(candidateDocumentsClient.uploadDocument).not.toHaveBeenCalled();
  });

  it("sends the PCC issue date chosen in the date picker as issued_on", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ requirementCode: "police_character", name: "Police Character Certificate", status: "missing" }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset()] });
    candidateDocumentsClient.uploadDocument.mockResolvedValue(
      item({ requirementCode: "police_character", status: "uploaded", document: uploadedDocument() })
    );
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    // Choose the 1st of this month from the picker -- within the last 5 months, never in the future.
    const now = new Date();
    const month = now.toLocaleString("en-US", { month: "long" });
    const year = String(now.getFullYear());
    const monthNumber = String(now.getMonth() + 1).padStart(2, "0");
    fireEvent.press(screen.getByLabelText("Police Character Certificate issue date"));
    fireEvent.press(screen.getByRole("button", { name: `1 ${month} ${year}` }));
    fireEvent.press(screen.getByRole("button", { name: "Done" }));
    fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
    await screen.findByText(/Selected file: passport\.pdf/);
    // Wrapped in act() -- see "submits the checklist for review after
    // confirming"'s comment for why: the mutation's success callback runs
    // outside a synchronous event handler, and without this the react-test-
    // renderer defers the resulting state update to a low-priority
    // scheduling lane instead of committing it (and warns accordingly).
    await act(async () => {
      fireEvent.press(panelUploadButton());
    });

    await waitFor(() => expect(candidateDocumentsClient.uploadDocument).toHaveBeenCalledTimes(1));
    const [call] = candidateDocumentsClient.uploadDocument.mock.calls[0];
    expect(call.formData.get("candidate_document[issued_on]")).toBe(`${year}-${monthNumber}-01`);
  });

  it("flags a PCC issued more than 5 months ago as soon as the date is chosen, and keeps Submit disabled", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ requirementCode: "police_character", name: "Police Character Certificate", status: "missing" }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset()] });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    fireEvent.press(screen.getByLabelText("Police Character Certificate issue date"));
    // The 1st of January last year: always more than 5 months ago.
    const lastYear = String(new Date().getFullYear() - 1);
    fireEvent.press(screen.getByRole("button", { name: /^Year, / }));
    fireEvent.press(screen.getByRole("button", { name: lastYear }));
    fireEvent.press(screen.getByRole("button", { name: "January" }));
    fireEvent.press(screen.getByRole("button", { name: `1 January ${lastYear}` }));
    fireEvent.press(screen.getByRole("button", { name: "Done" }));

    expect(await screen.findByText("This PCC was issued more than 5 months ago. Please get a new one and upload it.")).toBeOnTheScreen();
    fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
    await screen.findByText(/Selected file: passport\.pdf/);
    expect(panelUploadButton()).toBeDisabled();
    fireEvent.press(panelUploadButton());
    expect(candidateDocumentsClient.uploadDocument).not.toHaveBeenCalled();

    // Choosing a recent date clears the error and enables Submit again.
    const now = new Date();
    fireEvent.press(screen.getByLabelText("Police Character Certificate issue date"));
    fireEvent.press(screen.getByRole("button", { name: /^Year, / }));
    fireEvent.press(screen.getByRole("button", { name: String(now.getFullYear()) }));
    fireEvent.press(screen.getByRole("button", { name: now.toLocaleString("en-US", { month: "long" }) }));
    fireEvent.press(screen.getByRole("button", { name: `1 ${now.toLocaleString("en-US", { month: "long" })} ${now.getFullYear()}` }));
    fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByText("This PCC was issued more than 5 months ago. Please get a new one and upload it.")).toBeNull();
    expect(panelUploadButton()).toBeEnabled();
  });

  it("shows \"Next of Kin\" in bold in the next of kin's CNIC instructions", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({
        requirementCode: "next_of_kin_cnic",
        name: "Next of Kin CNIC",
        status: "missing",
        instructions: "Only your father, mother, brother, wife, son, or unmarried sister or daughter can be your Next of Kin.",
      }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));

    expect(await screen.findByText("Next of Kin")).toHaveStyle({ fontFamily: "Inter_700Bold" });
    expect(screen.getByText(/unmarried sister or daughter can be your/)).toHaveStyle({ fontFamily: "Inter_400Regular" });
  });

  it("asks how the Next of Kin is related before uploading their CNIC, and sends the relation", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ requirementCode: "next_of_kin_cnic", name: "Next of Kin CNIC", status: "missing" }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset()] });
    candidateDocumentsClient.uploadDocument.mockResolvedValue(
      item({ requirementCode: "next_of_kin_cnic", status: "uploaded", document: uploadedDocument() })
    );
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
    await screen.findByText(/Selected file: passport\.pdf/);
    fireEvent.press(panelUploadButton());
    expect(await screen.findByText("Choose how your Next of Kin is related to you.")).toBeOnTheScreen();
    expect(candidateDocumentsClient.uploadDocument).not.toHaveBeenCalled();

    fireEvent.press(screen.getByLabelText("Relation with your Next of Kin"));
    fireEvent.press(await screen.findByRole("button", { name: "Wife" }));
    expect(await screen.findByText("You will also need to upload your marriage certificate (Nikah Nama).")).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(panelUploadButton());
    });

    await waitFor(() => expect(candidateDocumentsClient.uploadDocument).toHaveBeenCalledTimes(1));
    const [call] = candidateDocumentsClient.uploadDocument.mock.calls[0];
    expect(call.formData.get("candidate_document[next_of_kin_relation]")).toBe("wife");
  });

  it("ends the session and returns to sign-in on a session-expired error during upload", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset()] });
    candidateDocumentsClient.uploadDocument.mockRejectedValue({ code: "SESSION_EXPIRED" });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
    fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
    await screen.findByText(/Selected file: passport\.pdf/);
    fireEvent.press(panelUploadButton());

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
  });

  it("disables other rows' upload/replace actions while one upload is pending", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      item({ requirementCode: "passport", status: "missing" }),
      item({ requirementCode: "cnic_front", name: "CNIC", status: "missing" }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset()] });
    candidateDocumentsClient.uploadDocument.mockReturnValue(new Promise(() => {}));
    renderDocumentsScreen();

    const uploadButtons = await screen.findAllByRole("button", { name: "Upload" });
    fireEvent.press(uploadButtons[0]);
    fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
    await screen.findByText(/Selected file: passport\.pdf/);
    fireEvent.press(panelUploadButton());

    await screen.findByText("Uploading…");
    expect(screen.getAllByRole("button", { name: "Upload" })[1]).toBeDisabled();
  });

  it("shows a session-expired state and returns to sign-in on the confirming action", async () => {
    candidateDocumentsClient.getChecklist.mockRejectedValue({ code: "SESSION_EXPIRED" });
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    expect(await screen.findByText("Session expired")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Sign in again" }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
  });

  it("shows a distinct inactive-account state", async () => {
    candidateDocumentsClient.getChecklist.mockRejectedValue({ code: "INACTIVE_ACCOUNT" });
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    expect(await screen.findByText("Account inactive")).toBeOnTheScreen();
  });

  it("shows an offline state with a retry action", async () => {
    candidateDocumentsClient.getChecklist.mockRejectedValueOnce({ code: "OFFLINE" }).mockResolvedValueOnce([item()]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    expect(await screen.findByText("You are offline")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Retry" }));

    await screen.findByText("Passport");
  });

  it("renders in Urdu when that is the persisted language", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item()]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    const AsyncStorage = require("@react-native-async-storage/async-storage");
    await AsyncStorage.setItem("descon.language", "ur");
    renderDocumentsScreen();

    expect((await screen.findAllByText("درکار")).length).toBeGreaterThanOrEqual(2);
  });

  it("renders the capture buttons, guidance and a permission-blocked notice in Urdu", async () => {
    candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue(deniedPermission(false));
    const AsyncStorage = require("@react-native-async-storage/async-storage");
    await AsyncStorage.setItem("descon.language", "ur");
    renderDocumentsScreen();

    fireEvent.press(await screen.findByRole("button", { name: "اپ لوڈ کریں" }));
    expect(screen.getByRole("button", { name: "تصویر لیں" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "فائل منتخب کریں" })).toBeOnTheScreen();
    expect(screen.getByText("یقینی بنائیں کہ پوری دستاویز نظر آ رہی ہے، سیدھی ہے اور کٹی ہوئی نہیں۔")).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "تصویر لیں" }));
    });

    expect(
      await screen.findByText("اس ایپ کے لیے کیمرے تک رسائی بند ہے۔ اسے اجازت دینے کے لیے ترتیبات کھولیں، یا اس کے بجائے فائل منتخب کریں۔")
    ).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "ترتیبات کھولیں" })).toBeOnTheScreen();
  });

  describe("bank details", () => {
    it("shows Incomplete when no bank detail has been submitted", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDocumentsScreen();

      expect((await screen.findAllByText("Required")).length).toBeGreaterThan(0);
    });

    it("shows Uploaded when a bank detail already exists and nothing is submitted for review yet", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      candidateBankDetailsClient.getBankDetail.mockResolvedValue(bankDetailSummary({ status: "submitted", bankDetail: bankDetail() }));
      renderDocumentsScreen();

      // The bank account row (with the date it was sent) and the Uploaded summary card.
      expect(await screen.findByText(/^Uploaded • /)).toBeOnTheScreen();
      expect(screen.getByText("Uploaded")).toBeOnTheScreen();
    });

    it("shows rejected bank details with the reason, and lets the candidate correct them", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      candidateBankDetailsClient.getBankDetail.mockResolvedValue(
        bankDetailSummary({ status: "rejected", bankDetail: bankDetail({ status: "rejected", rejectionReason: "The IBAN does not match the cheque." }) })
      );
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Update bank details" }));

      expect(screen.getAllByText(/^Rejected/).length).toBeGreaterThan(0);
      expect(screen.getByText("Rejected because: The IBAN does not match the cheque.")).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "Submit" })).toBeOnTheScreen();
    });

    it("shows verified bank details as approved and no longer editable", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      candidateBankDetailsClient.getBankDetail.mockResolvedValue(bankDetailSummary({ status: "verified", bankDetail: bankDetail({ status: "verified" }) }));
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Update bank details" }));

      expect(screen.getAllByText("Approved").length).toBeGreaterThan(0);
      expect(screen.getByText(/verified and can no longer be changed/)).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
    });

    it("picks up a staff approval of the bank details on pull to refresh", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      candidateBankDetailsClient.getBankDetail.mockResolvedValue(bankDetailSummary({ status: "submitted", bankDetail: bankDetail() }));
      renderDocumentsScreen();
      expect(await screen.findByText(/^Uploaded • /)).toBeOnTheScreen();

      candidateBankDetailsClient.getBankDetail.mockResolvedValue(bankDetailSummary({ status: "verified", bankDetail: bankDetail({ status: "verified" }) }));
      await act(async () => {
        screen.UNSAFE_getByType(RefreshControl).props.onRefresh();
      });

      expect(await screen.findByText(/^Approved • /)).toBeOnTheScreen();
    });

    it("validates required fields client-side before calling the API", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Add bank details" }));
      fireEvent.press(screen.getByRole("button", { name: "Submit" }));

      expect(await screen.findByText("Enter the account title.")).toBeOnTheScreen();
      expect(screen.getByText("Enter your IBAN.")).toBeOnTheScreen();
      expect(screen.getByText("Select your bank.")).toBeOnTheScreen();
      expect(candidateBankDetailsClient.submitBankDetail).not.toHaveBeenCalled();
    });

    it("rejects an account number that is not a full Pakistani IBAN, without calling the API", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Add bank details" }));
      fireEvent.changeText(screen.getByLabelText("Account title"), "Ahmed Ali");
      fireEvent.changeText(screen.getByLabelText("IBAN"), "0000001123456702");
      fireEvent.press(screen.getByLabelText("Bank name"));
      fireEvent.press(screen.getByRole("button", { name: "Meezan Bank Limited" }));
      fireEvent.press(screen.getByRole("button", { name: "Submit" }));

      expect(await screen.findByText("This is not a valid IBAN. Copy it exactly as your bank gives it: PK, 2 digits, your bank’s 4-letter code, then 16 digits (for example PK36 SCBL 0000 0011 2345 6702).")).toBeOnTheScreen();
      expect(candidateBankDetailsClient.submitBankDetail).not.toHaveBeenCalled();
    });

    it("refuses a proof photo under 500 x 500 pixels", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      const photo = { uri: "file:///tmp/cheque.jpg", name: "cheque.jpg", size: 2048, mimeType: "image/jpeg", lastModified: 1_700_000_000_000 };
      DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [photo] });
      mockImageSize = { width: 320, height: 240 };
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Add bank details" }));
      await act(async () => {
        fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
      });

      expect(await screen.findByText(/This photo is too small \(320 × 240 px\)/)).toBeOnTheScreen();
      expect(screen.queryByText(/Selected file: cheque\.jpg/)).toBeNull();
    });

    it("picks a proof file, submits and shows Uploaded after success", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset("cheque.pdf")] });
      candidateBankDetailsClient.submitBankDetail.mockResolvedValue(bankDetailSummary({ status: "submitted", bankDetail: bankDetail() }));
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Add bank details" }));
      fireEvent.changeText(screen.getByLabelText("Account title"), "Ahmed Ali");
      fireEvent.changeText(screen.getByLabelText("IBAN"), "PK36SCBL0000001123456702");
      fireEvent.press(screen.getByLabelText("Bank name"));
      fireEvent.press(screen.getByRole("button", { name: "Meezan Bank Limited" }));
      fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
      await screen.findByText(/Selected file: cheque\.pdf/);

      await act(async () => {
        fireEvent.press(screen.getByRole("button", { name: "Submit" }));
      });

      await waitFor(() => expect(candidateBankDetailsClient.submitBankDetail).toHaveBeenCalledTimes(1));
      const [params] = candidateBankDetailsClient.submitBankDetail.mock.calls[0];
      expect(params.accessToken).toBe("candidate-access-token");
      expect(params.formData.get("bank_detail[account_title]")).toBe("Ahmed Ali");
      expect(params.formData.get("bank_detail[account_number]")).toBe("PK36SCBL0000001123456702");
      expect(params.formData.get("bank_detail[bank_name]")).toBe("Meezan Bank Limited");

      // The bank account row (with the date it was sent) and the Uploaded summary card.
      expect(await screen.findByText(/^Uploaded • /)).toBeOnTheScreen();
      expect(screen.getByText("Uploaded")).toBeOnTheScreen();
    });

    it("refreshes application progress after saving bank details, so Submit for review can appear", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset("cheque.pdf")] });
      candidateBankDetailsClient.submitBankDetail.mockResolvedValue(bankDetailSummary({ status: "submitted", bankDetail: bankDetail() }));
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Add bank details" }));
      fireEvent.changeText(screen.getByLabelText("Account title"), "Ahmed Ali");
      fireEvent.changeText(screen.getByLabelText("IBAN"), "PK36SCBL0000001123456702");
      fireEvent.press(screen.getByLabelText("Bank name"));
      fireEvent.press(screen.getByRole("button", { name: "Meezan Bank Limited" }));
      fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
      await screen.findByText(/Selected file: cheque\.pdf/);
      await waitFor(() => expect(applicationProgressClient.getProgress).toHaveBeenCalled());
      const progressCallsBefore = applicationProgressClient.getProgress.mock.calls.length;

      await act(async () => {
        fireEvent.press(screen.getByRole("button", { name: "Submit" }));
      });

      await waitFor(() => expect(applicationProgressClient.getProgress.mock.calls.length).toBeGreaterThan(progressCallsBefore));
    });

    it("ends the session and returns to sign-in when the bank-detail submission fails because the session expired", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [pdfAsset("cheque.pdf")] });
      candidateBankDetailsClient.submitBankDetail.mockRejectedValue({ code: "SESSION_EXPIRED" });
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Add bank details" }));
      fireEvent.changeText(screen.getByLabelText("Account title"), "Ahmed Ali");
      fireEvent.changeText(screen.getByLabelText("IBAN"), "PK36SCBL0000001123456702");
      fireEvent.press(screen.getByLabelText("Bank name"));
      fireEvent.press(screen.getByRole("button", { name: "Meezan Bank Limited" }));
      fireEvent.press(await screen.findByRole("button", { name: "Choose file" }));
      await screen.findByText(/Selected file: cheque\.pdf/);
      fireEvent.press(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
    });
  });
  it("shows every common requirement alongside country-specific documents, in backend order", async () => {
    const names = ["Passport", "CNIC", "Photograph", "Next of kin CNIC", "CV", "Educational certificates", "Experience certificates", "Country medical report"];
    const codes = ["passport", "cnic", "photograph", "next_of_kin_cnic", "cv", "educational_certificates", "experience_certificates", "gamca_medical_report"];
    candidateDocumentsClient.getChecklist.mockResolvedValue(names.map((name, index) => item({ name, requirementCode: codes[index], displayPosition: index + 1, required: index !== 5 })));
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDocumentsScreen();

    await screen.findByText("Country medical report");
    names.forEach(name => expect(screen.getByText(name === "Photograph" ? "Photo" : name)).toBeOnTheScreen());
    expect(screen.getAllByRole("button", { name: "Upload" })).toHaveLength(8);
    fireEvent.press(screen.getAllByRole("button", { name: "Upload" })[5]);
    expect(screen.getByRole("button", { name: "Choose file" })).toBeOnTheScreen();
  });

  describe("passport upload modes", () => {
    const passport = () => item({ instructions: "Upload the first two pages of your passport as one PDF, or as two photos labelled page 1 and page 2.", uploadRules: { ...SINGLE_FILE_RULES, maximumFiles: 2, combinedPdfAllowed: true, allowedSideCodes: ["combined", "page_1", "page_2"] } });

    it("switches from a single PDF to two separate page files and uploads both labels", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([passport()]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      candidateDocumentsClient.uploadDocument.mockResolvedValue(item({ status: "uploaded", document: uploadedDocument() }));
      renderDocumentsScreen();
      fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
      expect(screen.getByText("Combined PDF")).toBeOnTheScreen();
      expect(screen.getByText("PDF, up to 5 MB per file.")).toBeOnTheScreen();
      expect(screen.queryByText(/as one PDF, or as two photos/)).toBeNull();
      // Only the panel's Upload button reads "Upload" -- no generic "Upload" heading.
      expect(screen.getAllByText("Upload")).toHaveLength(1);
      expect(screen.getByText("Upload one PDF containing scanned images or clear photos of the first two pages of your passport. Both pages must be clear and readable.")).toBeOnTheScreen();
      fireEvent.press(screen.getByRole("button", { name: "Separate photos" }));
      expect(screen.getByText("PDF, JPEG, PNG, up to 5 MB per file.")).toBeOnTheScreen();
      expect(screen.queryByText("PDF, up to 5 MB per file.")).toBeNull();
      expect(screen.getByText("Page 1")).toBeOnTheScreen();
      expect(screen.getByText("Page 2")).toBeOnTheScreen();
      expect(screen.getByText("Upload separate scans or clear photos of the first two pages of your passport in the Page 1 and Page 2 slots below. Both pages must be clear and readable.")).toBeOnTheScreen();
      expect(screen.queryByText("Upload one PDF containing scanned images or clear photos of the first two pages of your passport. Both pages must be clear and readable.")).toBeNull();
      expect(screen.queryByText("Combined PDF")).toBeNull();
      DocumentPicker.getDocumentAsync.mockResolvedValueOnce({ canceled: false, assets: [pdfAsset("page1.pdf")] });
      fireEvent.press(screen.getAllByRole("button", { name: "Choose file" })[0]);
      await screen.findByText(/Selected file: page1\.pdf/);
      // Tapping the selected mode must not discard a selected page.
      fireEvent.press(screen.getByRole("button", { name: "Separate photos" }));
      expect(screen.getByText(/Selected file: page1\.pdf/)).toBeOnTheScreen();
      DocumentPicker.getDocumentAsync.mockResolvedValueOnce({ canceled: false, assets: [imagePickerAsset({ name: "page2.jpg", uri: "file:///tmp/page2.jpg", size: 2048, mimeType: "image/jpeg" })] });
      fireEvent.press(screen.getAllByRole("button", { name: "Choose file" })[0]);
      await screen.findByText(/Selected file: page2\.jpg/);
      const appendSpy = jest.spyOn(FormData.prototype, "append");
      await act(async () => { fireEvent.press(panelUploadButton()); });
      await waitFor(() => expect(candidateDocumentsClient.uploadDocument).toHaveBeenCalledTimes(1));
      expect(appendSpy.mock.calls.filter(([key]) => key === "candidate_document[files][][side_code]").map(([, value]) => value)).toEqual(["page_1", "page_2"]);
      appendSpy.mockRestore();
    });

    it("switches back to one scanned PDF and submits it as combined", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([passport()]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      candidateDocumentsClient.uploadDocument.mockResolvedValue(item({ status: "uploaded", document: uploadedDocument() }));
      renderDocumentsScreen();
      fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
      fireEvent.press(screen.getByRole("button", { name: "Separate photos" }));
      fireEvent.press(screen.getByRole("button", { name: "One PDF with every page" }));
      expect(screen.queryByText("Page 1")).toBeNull();
      expect(screen.getAllByRole("button", { name: "Choose file" })).toHaveLength(1);
      DocumentPicker.getDocumentAsync.mockResolvedValueOnce({ canceled: false, assets: [pdfAsset("passport-scan.pdf")] });
      fireEvent.press(screen.getByRole("button", { name: "Choose file" }));
      await screen.findByText(/Selected file: passport-scan\.pdf/);
      const appendSpy = jest.spyOn(FormData.prototype, "append");
      await act(async () => { fireEvent.press(panelUploadButton()); });
      await waitFor(() => expect(candidateDocumentsClient.uploadDocument).toHaveBeenCalledTimes(1));
      expect(appendSpy.mock.calls.filter(([key]) => key === "candidate_document[files][][side_code]").map(([, value]) => value)).toEqual(["combined"]);
      appendSpy.mockRestore();
    });
  });

  describe("backend-driven multi-file documents", () => {
    const CNIC_RULES = {
      ...SINGLE_FILE_RULES,
      maximumFiles: 2,
      combinedPdfAllowed: true,
      allowedSideCodes: ["combined", "front", "back"],
    };

    function cnicItem(overrides = {}) {
      return item({
        requirementCode: "cnic",
        name: "CNIC",
        instructions: "Upload the front and back of your CNIC.",
        uploadRules: CNIC_RULES,
        ...overrides,
      });
    }

    function imageAsset(name) {
      return { uri: `file:///tmp/${name}`, name, size: 2048, mimeType: "image/jpeg", lastModified: 1_700_000_000_000 };
    }

    async function chooseFileForNextEmptySlot(asset) {
      DocumentPicker.getDocumentAsync.mockResolvedValueOnce({ canceled: false, assets: [asset] });
      fireEvent.press(screen.getAllByRole("button", { name: "Choose file" })[0]);
      await screen.findByText(new RegExp(`Selected file: ${asset.name.replace(".", "\\.")}`));
    }

    it("uploads a CNIC that must be one scanned PDF, labelling the file as combined", async () => {
      const combinedOnly = cnicItem({ uploadRules: { ...CNIC_RULES, maximumFiles: 1, allowedSideCodes: ["combined"] } });
      candidateDocumentsClient.getChecklist.mockResolvedValue([combinedOnly]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      candidateDocumentsClient.uploadDocument.mockResolvedValue(cnicItem({ status: "uploaded", document: uploadedDocument() }));
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
      await chooseFileForNextEmptySlot(pdfAsset());
      expect(screen.queryByText("Choose which part of the document each file is.")).toBeNull();
      await act(async () => {
        fireEvent.press(panelUploadButton());
      });

      await waitFor(() => expect(candidateDocumentsClient.uploadDocument).toHaveBeenCalledTimes(1));
      const [call] = candidateDocumentsClient.uploadDocument.mock.calls[0];
      expect(call.formData.get("candidate_document[files][][side_code]")).toBe("combined");
    });

    it("shows mode-specific CNIC guidance and labelled front/back slots, sending both parts with their labels", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([cnicItem()]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      candidateDocumentsClient.uploadDocument.mockResolvedValue(cnicItem({ status: "uploaded", document: uploadedDocument() }));
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
      expect(screen.getByText("Upload separate scans or clear photos of the front and back of the CNIC. Both sides must be clear and readable.")).toBeOnTheScreen();
      expect(screen.queryByText("Upload the front and back of your CNIC.")).toBeNull();
      // Only the panel's Upload button reads "Upload" -- no generic "Upload" heading.
      expect(screen.getAllByText("Upload")).toHaveLength(1);
      expect(screen.getByText("Front side")).toBeOnTheScreen();
      expect(screen.getByText("Back side")).toBeOnTheScreen();

      await chooseFileForNextEmptySlot(imageAsset("front.jpg"));
      await chooseFileForNextEmptySlot(imageAsset("back.jpg"));
      const appendSpy = jest.spyOn(FormData.prototype, "append");
      await act(async () => {
        fireEvent.press(panelUploadButton());
      });

      await waitFor(() => expect(candidateDocumentsClient.uploadDocument).toHaveBeenCalledTimes(1));
      const labels = appendSpy.mock.calls.filter(([key]) => key === "candidate_document[files][][side_code]").map(([, value]) => value);
      const names = appendSpy.mock.calls.filter(([key]) => key === "candidate_document[files][][file]").map(([, part]) => part.name);
      appendSpy.mockRestore();
      expect(labels).toEqual(["front", "back"]);
      expect(names).toEqual(["front.jpg", "back.jpg"]);
    });

    it("blocks a CNIC upload with only the front side, explaining both parts are needed", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([cnicItem()]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
      await chooseFileForNextEmptySlot(imageAsset("front.jpg"));
      fireEvent.press(panelUploadButton());

      expect(
        await screen.findByText("Upload both the front and back sides of the CNIC.")
      ).toBeOnTheScreen();
      expect(candidateDocumentsClient.uploadDocument).not.toHaveBeenCalled();
    });

    it("offers one combined PDF instead, without photo capture for it", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([cnicItem()]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Upload" }));
      fireEvent.press(screen.getByRole("button", { name: "Scan PDF" }));

      expect(screen.getByText("Combined PDF")).toBeOnTheScreen();
      expect(screen.getByText("Upload one PDF containing scanned images or clear photos of both the front and back of the CNIC. Both sides must be clear and readable.")).toBeOnTheScreen();
      expect(screen.queryByText("Upload separate scans or clear photos of the front and back of the CNIC. Both sides must be clear and readable.")).toBeNull();
      expect(screen.queryByRole("button", { name: "Take photo" })).toBeNull();
      expect(screen.getAllByRole("button", { name: "Choose file" })).toHaveLength(1);
    });

    it("lists each file of an uploaded multi-file document with its own View action", async () => {
      const files = [
        { id: "file-front", sideCode: "front", position: 1, fileName: "front.jpg", contentType: "image/jpeg", fileSize: 10 },
        { id: "file-back", sideCode: "back", position: 2, fileName: "back.jpg", contentType: "image/jpeg", fileSize: 10 },
      ];
      candidateDocumentsClient.getChecklist.mockResolvedValue([
        cnicItem({ status: "pending_review", replacementAllowed: false, document: uploadedDocument({ files }) }),
      ]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      candidateDocumentsClient.requestDocumentAccess.mockResolvedValue({
        documentId: "30fcedd6-7fe6-4d12-a5ae-f6b5ef3d91dd",
        fileId: "file-back",
        url: "/rails/active_storage/blobs/proxy/abc/back.jpg",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      });
      const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
      process.env.EXPO_PUBLIC_API_BASE_URL = "http://localhost:3000/api/v1";
      const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "CNIC" }));
      expect(screen.getByText(/Front • front\.jpg/)).toBeOnTheScreen();
      fireEvent.press(screen.getByRole("button", { name: "View" }));
      const fileActions = await screen.findAllByRole("button", { name: "View" });
      const backAction = fileActions[2];
      expect(screen.queryByText("View Back • back.jpg")).toBeNull();
      await act(async () => {
        fireEvent.press(backAction);
      });

      await waitFor(() => expect(openURL).toHaveBeenCalledTimes(1));
      expect(candidateDocumentsClient.requestDocumentAccess).toHaveBeenCalledWith(
        "candidate-access-token",
        "30fcedd6-7fe6-4d12-a5ae-f6b5ef3d91dd",
        "inline",
        "file-back"
      );
      openURL.mockRestore();
      process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
    });
  });

  describe("PDF-only uploads (when the photo options are switched off)", () => {
    const PAIR_RULES = {
      minimumFiles: 1,
      maximumFiles: 2,
      combinedPdfAllowed: true,
      allowedSideCodes: ["front", "back", "combined"],
      acceptedContentTypes: ["application/pdf", "image/jpeg", "image/png"],
      maximumFileSize: 5 * 1024 * 1024,
    };

    beforeEach(() => {
      mockPdfOnlyUploads = true;
    });

    afterEach(() => {
      mockPdfOnlyUploads = false;
    });

    it("offers only a PDF file, with no camera or gallery option, even where the backend still accepts images", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([item({ requirementCode: "cv", name: "CV" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: true, assets: null });
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Upload" }));

      expect(screen.queryByRole("button", { name: "Take photo" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Choose from gallery" })).toBeNull();
      expect(screen.getByText(/^PDF, up to/)).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(screen.getByRole("button", { name: "Choose file" }));
      });
      expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledWith(expect.objectContaining({ type: ["application/pdf"] }));
    });

    it("gives a two-sided document only the Scan PDF option, already selected, with no separate-photos choice", async () => {
      candidateDocumentsClient.getChecklist.mockResolvedValue([
        item({ requirementCode: "cnic", name: "CNIC", uploadRules: PAIR_RULES }),
      ]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDocumentsScreen();

      fireEvent.press(await screen.findByRole("button", { name: "Upload" }));

      expect(screen.getByRole("button", { name: "Scan PDF", selected: true })).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: "Separate photos" })).toBeNull();
      expect(screen.getByText("Combined PDF")).toBeOnTheScreen();
      expect(screen.getAllByRole("button", { name: "Choose file" })).toHaveLength(1);
      expect(screen.queryByRole("button", { name: "Take photo" })).toBeNull();
    });
  });
});

describe("header bell", () => {
  it("shows the unread count and opens the notifications when developers show the bell", async () => {
    candidateNotificationsClient.list.mockResolvedValueOnce({ enabled: true, showBell: true, showTab: false, items: [], unreadCount: 3 });
    renderDocumentsScreen();

    fireEvent.press(await screen.findByLabelText("Notifications, 3 unread"));

    expect(mockPush).toHaveBeenCalledWith("/notifications");
  });
});
