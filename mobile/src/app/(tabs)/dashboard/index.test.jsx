import { QueryClientProvider } from "@tanstack/react-query";
import { Linking, RefreshControl, StyleSheet } from "react-native";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as SecureStore from "expo-secure-store";
import { AuthProvider } from "../../../contexts/AuthContext";
import { LanguageProvider } from "../../../contexts/LanguageContext";
import { candidateProfileClient } from "../../../lib/candidate-profile-client";
import { candidateDocumentsClient } from "../../../lib/candidate-documents-client";
import { applicationProgressClient } from "../../../lib/application-progress-client";
import { supportSettingClient } from "../../../lib/support-setting-client";
import { candidateWorkflowClient } from "../../../lib/candidate-workflow-client";
import { candidateFlightDetailClient } from "../../../lib/candidate-flight-detail-client";
import { candidateNotificationsClient } from "../../../lib/candidate-notifications-client";
import { createQueryClientTestLifecycle } from "../../../testSupport/queryClientTestLifecycle";
import { toast } from "../../../design-system";
import DashboardScreen from "./index";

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

jest.mock("@expo-google-fonts/inter", () => ({
  useFonts: () => [true],
  Inter_400Regular: "Inter_400Regular",
  Inter_500Medium: "Inter_500Medium",
  Inter_600SemiBold: "Inter_600SemiBold",
}));

jest.mock("../../../lib/candidate-profile-client", () => ({
  candidateProfileClient: { getProfile: jest.fn() },
}));
jest.mock("../../../lib/candidate-documents-client", () => ({
  candidateDocumentsClient: { getChecklist: jest.fn(), uploadDocument: jest.fn() },
}));
jest.mock("../../../lib/application-progress-client", () => ({
  applicationProgressClient: { getProgress: jest.fn(), submitDocuments: jest.fn() },
}));
jest.mock("../../../lib/support-setting-client", () => ({
  supportSettingClient: { getSupportSetting: jest.fn() },
}));
jest.mock("../../../lib/candidate-workflow-client", () => ({
  candidateWorkflowClient: { getWorkflowHistory: jest.fn() },
}));
jest.mock("../../../lib/candidate-flight-detail-client", () => ({
  candidateFlightDetailClient: { getFlightDetail: jest.fn(), requestTicketAccess: jest.fn() },
}));

jest.mock("../../../lib/candidate-notifications-client", () => ({
  candidateNotificationsClient: { list: jest.fn(), markRead: jest.fn(), markAllRead: jest.fn() },
}));

const CANONICAL_STAGES = [
  { code: "registered", name: "Registered", position: 1 },
  { code: "documents_pending", name: "Documents Pending", position: 2 },
  { code: "documents_uploaded", name: "Documents Uploaded", position: 3 },
  { code: "under_verification", name: "Under Verification", position: 4 },
  { code: "verified", name: "Verified", position: 5 },
  { code: "fee_pending", name: "Fee Pending", position: 6 },
  { code: "fee_paid", name: "Fee Paid", position: 7 },
  { code: "documents_shared_with_qatar_bu", name: "Documents Shared with Qatar BU", position: 8 },
  { code: "qvc_appointment_booked", name: "QVC Appointment Booked", position: 9 },
  { code: "qvc_completed_outcome_received", name: "QVC Completed / Outcome Received", position: 10 },
  { code: "visa_issued_or_rejected", name: "Visa Issued / Visa Rejected", position: 11 },
  { code: "appeared_for_protection", name: "Appeared for Protection", position: 12 },
  { code: "protected_ready_to_fly", name: "Protected — Ready to Fly", position: 13 },
  { code: "flight_details_uploaded", name: "Flight Details Uploaded", position: 14 },
  { code: "mobilized", name: "Mobilized", position: 15 },
];

/** Every stage up to `currentPosition` is completed, `currentPosition` itself is current, the rest pending. */
function timelineThrough(currentPosition) {
  return CANONICAL_STAGES.map((stage) => {
    if (stage.position < currentPosition) return { ...stage, status: "completed", startedAt: null, completedAt: "2026-08-01" };
    if (stage.position === currentPosition) return { ...stage, status: "current", startedAt: "2026-08-01", completedAt: null };
    return { ...stage, status: "pending", startedAt: null, completedAt: null };
  });
}

/** Every stage up to and including `lastCompletedPosition` is completed and nothing beyond it has started yet -- no `current` stage at all, matching a workflow that hasn't been advanced further by HR yet. */
function timelineCompletedThrough(lastCompletedPosition) {
  return CANONICAL_STAGES.map((stage) => {
    if (stage.position <= lastCompletedPosition) return { ...stage, status: "completed", startedAt: null, completedAt: "2026-08-01" };
    return { ...stage, status: "pending", startedAt: null, completedAt: null };
  });
}

function workflowPayload(overrides = {}) {
  return {
    mobilizationProcess: { code: "qatar_mobilization", version: 1, provisional: false, countryCode: "qatar" },
    outcomes: { medical: null, visa: null },
    timeline: timelineThrough(3),
    completedCount: 2,
    totalCount: 15,
    progressPercentage: 13,
    updatedAt: "2026-08-01T00:00:00Z",
    ...overrides,
  };
}

function profilePayload(overrides = {}) {
  return {
    id: "candidate-public-id-1",
    fullName: "Ahmed Ali",
    maskedCnic: "42101-*******-1",
    email: "candidate@example.com",
    registrationNumber: "DES-001001",
    preferredLocale: "en",
    candidateStatus: "documents_pending",
    currentWorkflowStage: { code: "documents_pending", name: "Documents pending" },
    active: true,
    ...overrides,
  };
}

function documentsSummary(overrides = {}) {
  return {
    requiredTotal: 2,
    missing: 1,
    uploaded: 1,
    pendingReview: 0,
    verified: 0,
    rejected: 0,
    submittedTotal: 1,
    completionPercentage: 50,
    canSubmit: false,
    submissionState: "incomplete",
    blockingRequirements: [],
    ...overrides,
  };
}

function progress(overrides = {}) {
  return {
    candidateStatus: "documents_pending",
    currentWorkflowStage: { code: "documents_pending", name: "Documents pending" },
    workflow: workflowPayload(),
    documents: documentsSummary(),
    ...overrides,
  };
}

function checklistItem(overrides = {}) {
  return {
    requirementCode: "passport",
    name: "Passport",
    required: true,
    status: "missing",
    replacementAllowed: true,
    document: null,
    ...overrides,
  };
}

const { createTestQueryClient, trackRender, cleanup } = createQueryClientTestLifecycle();

// queries the training-link setting as soon as it mounts -- default it to a
// resolved link here so the pre-existing tests below (none of which are
// about the Training quick action) don't each need their own mock, mirroring
// candidateFlightDetailClient.getFlightDetail's identical established
// convention in this same describe block's sibling screens.
beforeEach(() => {
  supportSettingClient.getSupportSetting.mockResolvedValue({ phoneNumber: "+923001234567" });
  candidateWorkflowClient.getWorkflowHistory.mockResolvedValue({ items: [], updatedAt: null });
  candidateFlightDetailClient.getFlightDetail.mockResolvedValue(null);
});

afterEach(async () => {
  await cleanup();
  jest.mocked(candidateProfileClient.getProfile).mockReset();
  jest.mocked(candidateDocumentsClient.getChecklist).mockReset();
  jest.mocked(applicationProgressClient.getProgress).mockReset();
  jest.mocked(supportSettingClient.getSupportSetting).mockReset();
  jest.mocked(candidateWorkflowClient.getWorkflowHistory).mockReset();
  jest.mocked(candidateFlightDetailClient.getFlightDetail).mockReset();
  jest.mocked(candidateFlightDetailClient.requestTicketAccess).mockReset();
  jest.mocked(candidateNotificationsClient.list).mockReset();
  mockReplace.mockReset();
  mockPush.mockReset();
});

function renderDashboardScreen(authClient) {
  const queryClient = createTestQueryClient();
  return trackRender(
    render(
      <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
        <QueryClientProvider client={queryClient}>
          <LanguageProvider>
            <AuthProvider client={authClient}>
              <DashboardScreen />
            </AuthProvider>
          </LanguageProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    )
  );
}

describe("DashboardScreen", () => {
  it("renews a token that expired while the app was in the background before loading, instead of showing Session expired", async () => {
    jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(
      JSON.stringify({
        accessToken: "stale-access-token",
        refreshToken: "refresh",
        candidateId: "candidate-public-id-1",
        candidateName: "Ahmed Ali",
        preferredLocale: "en",
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
        consent: { currentPolicyVersion: "v1", accepted: true, acceptedAt: "2026-09-06T12:00:00Z" },
      })
    );
    const refreshSession = jest.fn().mockResolvedValue({
      accessToken: "renewed-access-token",
      refreshToken: "refresh-2",
      candidateId: "candidate-public-id-1",
      candidateName: "Ahmed Ali",
      preferredLocale: "en",
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      consent: { currentPolicyVersion: "v1", accepted: true, acceptedAt: "2026-09-06T12:00:00Z" },
    });
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem()]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen({ requestOtp: jest.fn(), resendOtp: jest.fn(), verifyOtp: jest.fn(), refreshSession });

    expect(await screen.findByText("Registration / File No. DES-001001")).toBeOnTheScreen();
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(candidateProfileClient.getProfile).toHaveBeenCalledWith("renewed-access-token");
    expect(candidateProfileClient.getProfile).not.toHaveBeenCalledWith("stale-access-token");
    expect(screen.queryByText("Session expired")).toBeNull();
  });
  it("shows the candidate's real name, reference number, real workflow stage and real workflow progress percentage", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem()]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    expect(await screen.findByText("Ahmed Ali")).toBeOnTheScreen();
    expect(screen.getByText("Registration / File No. DES-001001")).toBeOnTheScreen();
    // The current step of the client's Qatar mobilization process, with its status, is the badge on "My Journey".
    expect(screen.getByText("Document Submission in process")).toBeOnTheScreen();
    // Enrolled is approved among the 10 Qatar steps.
    expect(screen.getByText("1 of 10 steps completed")).toBeOnTheScreen();
    expect(screen.getByText("10% complete")).toBeOnTheScreen();
  });

  it("keeps a long candidate name on one line and truncates its end", async () => {
    const longName = "Muhammad Abdul Rehman Khan";
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload({ fullName: longName }));
    candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem()]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    const name = await screen.findByText(longName);
    expect(name).toHaveProp("numberOfLines", 1);
    expect(name).toHaveProp("ellipsizeMode", "tail");
  });

  it("opens the candidate profile when the dashboard profile image is pressed", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload({ photoUrl: null }));
    candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem()]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Profile photo" }));
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/profile");
  });

  it.each([
    [8, "Good morning", "morning"],
    [14, "Good afternoon", "afternoon"],
    [20, "Good evening", "evening"],
  ])("at %i:00 greets with %s and its matching icon", async (hour, greeting, timeOfDay) => {
    const hours = jest.spyOn(Date.prototype, "getHours").mockReturnValue(hour);
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem()]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    expect(await screen.findByText(greeting)).toBeOnTheScreen();
    // Decorative, so hidden from screen readers -- the greeting text says it all.
    expect(screen.getByTestId(`home-greeting-icon-${timeOfDay}`, { includeHiddenElements: true })).toBeOnTheScreen();
    hours.mockRestore();
  });

  it("shows the candidate's craft below the file number, and leaves it out when none is known", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload({ craft: { code: "welder", name: "Welder" } }));
    candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem()]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    const { unmount } = renderDashboardScreen();

    expect(await screen.findByText("Craft: Welder")).toBeOnTheScreen();
    // The values stand out from their labels: semibold, while the labels stay regular.
    expect(StyleSheet.flatten(screen.getByText("Welder").props.style).fontFamily).toBe("Inter_600SemiBold");
    expect(StyleSheet.flatten(screen.getByText("DES-001001").props.style).fontFamily).toBe("Inter_600SemiBold");
    expect(StyleSheet.flatten(screen.getByText("Craft: Welder").props.style).fontFamily).toBe("Inter_400Regular");
    unmount();

    candidateProfileClient.getProfile.mockResolvedValue(profilePayload({ craft: null }));
    renderDashboardScreen();
    expect(await screen.findByText("Registration / File No. DES-001001")).toBeOnTheScreen();
    expect(screen.queryByText(/^Craft:/)).toBeNull();
  });

  it("says which country the application is in process for, and falls back to initials when there is no photo", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload({ country: { code: "qatar", name: "Qatar" }, photoUrl: null }));
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    expect(await screen.findByText("Application in Process for Qatar")).toBeOnTheScreen();
    expect(screen.getByText("AA")).toBeOnTheScreen();
    expect(screen.getByLabelText("Profile photo")).toBeOnTheScreen();
  });

  it("keeps the country line on one line, with the country name in bold", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload({ country: { code: "saudi_arabia", name: "Saudi Arabia" }, photoUrl: null }));
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    const line = await screen.findByText("Application in Process for Saudi Arabia");
    expect(line).toHaveProp("numberOfLines", 1);
    expect(line).toHaveStyle({ fontFamily: "Inter_600SemiBold" });
    expect(screen.getByText("Saudi Arabia")).toHaveStyle({ fontFamily: "Inter_700Bold" });
  });

  it("counts approved steps out of the client's mobilization process for the candidate's Business Unit", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(
      progress({
        documents: documentsSummary({ submissionState: "verified" }),
        workflow: workflowPayload({ timeline: timelineCompletedThrough(5), completedCount: 5, progressPercentage: 33 }),
      })
    );
    renderDashboardScreen();

    // Enrolled and Document Submission (verified) are approved.
    expect(await screen.findByText("2 of 10 steps completed")).toBeOnTheScreen();
    expect(screen.getByText("20% complete")).toBeOnTheScreen();
  });

  it("shows a simple Upload Documents box under a Next step label, with a Proceed button, while documents are needed", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      checklistItem({ status: "uploaded" }),
      checklistItem({ requirementCode: "cnic", name: "CNIC", status: "missing" }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    expect(await screen.findByText("Upload Documents")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Proceed" })).toBeOnTheScreen();
    expect(screen.getByText("NEXT STEP")).toBeOnTheScreen();
    expect(screen.queryByText(/Upload your missing document/)).toBeNull();
  });

  it("shows the Upload Documents box for a rejected, replaceable document too", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([
      checklistItem({ requirementCode: "passport", status: "rejected", replacementAllowed: true }),
    ]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    expect(await screen.findByText("Upload Documents")).toBeOnTheScreen();
  });

  it("shows no next-step box while the next move is on staff's side, so only My Journey and Quick Access lead to Status", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem({ status: "verified" })]);
    applicationProgressClient.getProgress.mockResolvedValue(
      progress({
        currentWorkflowStage: { code: "fee_paid", name: "Fee Paid" },
        documents: documentsSummary({ submissionState: "verified", missing: 0, verified: 1 }),
        workflow: workflowPayload({ timeline: timelineThrough(7), completedCount: 6, progressPercentage: 40 }),
      })
    );
    renderDashboardScreen();

    expect(await screen.findByText("Mobilization Fee completed")).toBeOnTheScreen();
    expect(screen.queryByText("Upload Documents")).toBeNull();
    expect(screen.queryByRole("button", { name: "Proceed" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pay now" })).toBeNull();
    expect(screen.queryByText("Wait for an update")).toBeNull();
  });

  it("shows no next-step box once every stage is complete", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem({ status: "verified" })]);
    applicationProgressClient.getProgress.mockResolvedValue(
      progress({
        currentWorkflowStage: { code: "mobilized", name: "Mobilized" },
        documents: documentsSummary({ submissionState: "verified", missing: 0, verified: 1 }),
        workflow: workflowPayload({ timeline: timelineCompletedThrough(15), completedCount: 15, progressPercentage: 100 }),
      })
    );
    renderDashboardScreen();

    expect(await screen.findByText("Quick Access")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Proceed" })).toBeNull();
  });

  // Regression: documents.submissionState stays "verified" forever once
  // verification happens, even long after the candidate moved on to a later
  // stage. Without gating on the *current* workflow stage too, this kept
  // announcing "Verification complete" as the next action while the
  // candidate's real next step (paying the fee) went unmentioned.
  it("does not re-announce verification once the candidate has moved past the verified stage", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem({ status: "verified" })]);
    applicationProgressClient.getProgress.mockResolvedValue(
      progress({
        currentWorkflowStage: { code: "fee_pending", name: "Fee Pending" },
        documents: documentsSummary({ submissionState: "verified", missing: 0, verified: 1 }),
      })
    );
    renderDashboardScreen();

    expect(await screen.findByText("Pay Mobilization Fee")).toBeOnTheScreen();
    expect(screen.queryByText("Verification complete")).toBeNull();
  });

  describe("the add-email reminder", () => {
    const underReview = () =>
      progress({
        currentWorkflowStage: { code: "under_verification", name: "Under Verification" },
        documents: documentsSummary({ submissionState: "submitted", missing: 0 }),
        workflow: workflowPayload({ timeline: timelineThrough(4) }),
      });

    it("asks a candidate without an email to add one while there is no next step, and opens Profile", async () => {
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload({ email: null }));
      candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem({ status: "pending_review" })]);
      applicationProgressClient.getProgress.mockResolvedValue(underReview());
      renderDashboardScreen();

      expect(await screen.findByText("Add your email address")).toBeOnTheScreen();
      expect(screen.queryByText("INFO")).toBeNull();
      expect(screen.getByText("Add your email address in Profile so Descon can contact you by email.")).toBeOnTheScreen();
      expect(screen.queryByText("Upload Documents")).toBeNull();
      fireEvent.press(screen.getByRole("link", { name: "Profile" }));
      expect(mockPush).toHaveBeenCalledWith("/(tabs)/profile");
      fireEvent.press(screen.getByRole("button", { name: "Go to Profile" }));
      expect(mockPush).toHaveBeenCalledTimes(2);
    });

    it("stays hidden once the candidate has an email", async () => {
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
      candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem({ status: "pending_review" })]);
      applicationProgressClient.getProgress.mockResolvedValue(underReview());
      renderDashboardScreen();

      expect(await screen.findByText("Quick Access")).toBeOnTheScreen();
      expect(screen.queryByText("Add your email address")).toBeNull();
    });

    it("gives way to a real next step", async () => {
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload({ email: null }));
      candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem({ status: "missing" })]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDashboardScreen();

      expect(await screen.findByText("Upload Documents")).toBeOnTheScreen();
      expect(screen.queryByText("Add your email address")).toBeNull();
    });

    it("is shown in Urdu", async () => {
      const AsyncStorage = require("@react-native-async-storage/async-storage");
      await AsyncStorage.setItem("descon.language", "ur");
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload({ email: null }));
      candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem({ status: "pending_review" })]);
      applicationProgressClient.getProgress.mockResolvedValue(underReview());
      renderDashboardScreen();

      expect(await screen.findByText("اپنا ای میل ایڈریس شامل کریں")).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "پروفائل پر جائیں" })).toBeOnTheScreen();
      await AsyncStorage.removeItem("descon.language");
    });
  });

  it("shows the configured onboarding fee and goes to payment from Pay now", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(
      profilePayload({ payment: { amount: "10500.00", currencyCode: "PKR" } })
    );
    candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem({ status: "verified" })]);
    applicationProgressClient.getProgress.mockResolvedValue(
      progress({
        currentWorkflowStage: { code: "fee_pending", name: "Fee Pending" },
        documents: documentsSummary({ submissionState: "verified", missing: 0, verified: 1 }),
      })
    );
    renderDashboardScreen();

    expect(await screen.findByText(/10,500/)).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Pay now" }));
    expect(mockPush).toHaveBeenCalledWith("/payment");
  });

  it("sends a documents problem to Documents from the next-step card", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([checklistItem({ status: "missing" })]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    fireEvent.press(await screen.findByRole("button", { name: "Proceed" }));
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/documents");
  });

  it("navigates to Documents and My Journey from the quick-action tiles", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    await screen.findByText("Ahmed Ali");
    fireEvent.press(screen.getByRole("button", { name: /^Documents,/ }));
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/documents");
    fireEvent.press(screen.getByRole("button", { name: /^My Journey, Track your steps/ }));
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/status");
  });

  describe("Help & Support quick action", () => {
    it("dials the admin-configured support number", async () => {
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
      candidateDocumentsClient.getChecklist.mockResolvedValue([]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
      renderDashboardScreen();

      await screen.findByText("Ahmed Ali");
      const supportTile = await screen.findByRole("button", { name: /^Help & Support,/ });
      await waitFor(() => expect(supportTile.props.accessibilityState).toMatchObject({ disabled: false }));

      fireEvent.press(supportTile);
      expect(openURL).toHaveBeenCalledWith("tel:+923001234567");
      openURL.mockRestore();
    });

    it("stays fully usable before a number is configured, explaining instead of dialing", async () => {
      supportSettingClient.getSupportSetting.mockResolvedValue({ phoneNumber: null });
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
      candidateDocumentsClient.getChecklist.mockResolvedValue([]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
      const info = jest.spyOn(toast, "info").mockImplementation(() => "toast-id");
      renderDashboardScreen();

      await screen.findByText("Ahmed Ali");
      const supportTile = screen.getByRole("button", { name: /^Help & Support,/ });
      expect(supportTile.props.accessibilityState).toMatchObject({ disabled: false });

      fireEvent.press(supportTile);
      expect(openURL).not.toHaveBeenCalled();
      expect(info).toHaveBeenCalledWith("Our support line isn’t available yet. Please try again later.");
      openURL.mockRestore();
      info.mockRestore();
    });
  });

  describe("the current medical appointment and flight", () => {
    const MEDICAL_APPOINTMENT_STAGE = { code: "medical_appointment", name: "Medical Appointment", position: 6 };
    const atMedicalAppointment = () => [
      ...CANONICAL_STAGES.slice(0, 5).map((stage) => ({ ...stage, status: "completed", startedAt: null, completedAt: "2026-11-10" })),
      { ...MEDICAL_APPOINTMENT_STAGE, status: "current", startedAt: "2026-11-13", completedAt: null },
      ...CANONICAL_STAGES.slice(5).map((stage) => ({ ...stage, position: stage.position + 1, status: "pending", startedAt: null, completedAt: null })),
    ];
    const flight = (overrides = {}) => ({
      id: "flight-1",
      airline: "Qatar Airways",
      flightNumber: "QR-615",
      sector: "LHE-DOH",
      flightDepartureAt: "2026-11-20T09:30:00Z",
      ticketAttached: true,
      mobilizedOn: null,
      mobilized: false,
      ...overrides,
    });

    beforeEach(() => {
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
      candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    });

    it("shows where and when the medical is while it is the current step", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progress({ workflow: workflowPayload({ timeline: atMedicalAppointment() }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue({
        items: [{
          fromStage: CANONICAL_STAGES[4], toStage: MEDICAL_APPOINTMENT_STAGE, occurredAt: "2026-11-13T09:00:00Z", reasonCode: null,
          details: { medicalCenterName: "Al Shifa Medical Centre", medicalAppointmentDate: "2026-11-20", medicalAppointmentTime: "09:30" },
        }],
        updatedAt: "2026-11-13T09:00:00Z",
      });
      renderDashboardScreen();

      expect(await screen.findByText("Your medical appointment")).toBeOnTheScreen();
      expect(screen.getByText("Al Shifa Medical Centre")).toBeOnTheScreen();
      expect(screen.getByText("20/11/2026 • 09:30")).toBeOnTheScreen();
      expect(screen.queryByText("Your flight")).toBeNull();
    });

    it("shows the QVC appointment while it is still to happen", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(
        progress({ workflow: workflowPayload({ timeline: timelineThrough(9), qvcAppointment: { date: "2026-12-03", time: "08:30", centerName: "QVC Islamabad", centerAddress: "Blue Area", scheduled: true } }) })
      );
      renderDashboardScreen();

      expect(await screen.findByText("Your QVC appointment")).toBeOnTheScreen();
      expect(screen.getByText("QVC Islamabad")).toBeOnTheScreen();
      expect(screen.getByText("03/12/2026 • 08:30")).toBeOnTheScreen();
    });

    it("shows the flight and the ticket download once staff added the flight", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progress({ workflow: workflowPayload({ timeline: timelineThrough(14) }) }));
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flight());
      renderDashboardScreen();

      expect(await screen.findByText("Your flight")).toBeOnTheScreen();
      expect(screen.getByText("Qatar Airways QR-615")).toBeOnTheScreen();
      expect(screen.getByText("LHE-DOH")).toBeOnTheScreen();
      expect(screen.getByText(/^Departure: 20\/11\/2026 • \d{2}:30$/)).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "Download Ticket" })).toBeOnTheScreen();
      expect(screen.queryByText("Your medical appointment")).toBeNull();
    });

    it("shows neither once the candidate has flown", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progress({ workflow: workflowPayload({ timeline: timelineThrough(15) }) }));
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flight({ mobilized: true, mobilizedOn: "2026-11-20" }));
      renderDashboardScreen();

      // The journey card and its Quick Access tile share the name.
      expect(await screen.findAllByText(/My Journey/)).not.toHaveLength(0);
      expect(screen.queryByText("Your flight")).toBeNull();
    });
  });

  describe("the My Journey badge", () => {
    it("shows the current step in the in-progress colour while steps remain", async () => {
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
      candidateDocumentsClient.getChecklist.mockResolvedValue([]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDashboardScreen();

      expect(await screen.findByText("Document Submission in process")).toBeOnTheScreen();
      expect(screen.getByTestId("journey-badge")).toBeOnTheScreen();
    });

    it("turns into a short green Completed once every step is done", async () => {
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
      candidateDocumentsClient.getChecklist.mockResolvedValue([]);
      applicationProgressClient.getProgress.mockResolvedValue(progress({ workflow: workflowPayload({ timeline: timelineCompletedThrough(99) }) }));
      renderDashboardScreen();

      expect(await screen.findByText("10 of 10 steps completed")).toBeOnTheScreen();
      expect(within(screen.getByTestId("journey-badge-complete")).getByText("Completed")).toBeOnTheScreen();
      expect(screen.queryByText(/Mobilize Status completed/)).toBeNull();
    });
  });

  describe("Latest update", () => {
    it("shows the most recent completed step with its explanation, and links to the full history", async () => {
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue({
        items: [
          { fromStage: null, toStage: { code: "documents_uploaded", name: "Documents Uploaded", position: 3 }, occurredAt: "2026-09-01T10:00:00Z", reasonCode: null, details: null },
          { fromStage: null, toStage: { code: "verified", name: "Verified", position: 5 }, occurredAt: "2026-09-05T10:00:00Z", reasonCode: null, details: null },
        ],
        updatedAt: "2026-09-05T10:00:00Z",
      });
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
      candidateDocumentsClient.getChecklist.mockResolvedValue([]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDashboardScreen();

      expect(await screen.findByText("Your required documents have been approved.")).toBeOnTheScreen();
      fireEvent.press(screen.getByRole("link", { name: "See all" }));
      expect(mockPush).toHaveBeenCalledWith("/(tabs)/status");
    });

    it("names the update after its journey step, with its date and received time", async () => {
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue({
        items: [{ fromStage: null, toStage: { code: "mobilized", name: "Mobilized", position: 30 }, occurredAt: "2026-11-14T10:00:00Z", reasonCode: null, details: null }],
        updatedAt: "2026-11-14T10:00:00Z",
      });
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
      candidateDocumentsClient.getChecklist.mockResolvedValue([]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDashboardScreen();

      expect(await screen.findByText("You have been mobilized. Best of luck!")).toBeOnTheScreen();
      // "Mobilize Status", as on My Journey, not the stage's own name "Mobilized".
      expect(screen.getAllByText("Mobilize Status").length).toBeGreaterThan(0);
      expect(screen.queryByText("Mobilized")).toBeNull();
      expect(screen.getByText("14 Nov 2026, 10:00 AM")).toBeOnTheScreen();
    });

    it("shows a friendly empty message before any step has completed", async () => {
      candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
      candidateDocumentsClient.getChecklist.mockResolvedValue([]);
      applicationProgressClient.getProgress.mockResolvedValue(progress());
      renderDashboardScreen();

      expect(await screen.findByText(/No updates yet/)).toBeOnTheScreen();
    });
  });

  it("opens the training video library", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();
    const tile = await screen.findByRole("button", { name: /^Training,/ });
    fireEvent.press(tile);
    expect(mockPush).toHaveBeenCalledWith('/training');
  });

  it("shows a dedicated session-expired state (not a silent redirect) and returns to sign-in only once confirmed", async () => {
    candidateProfileClient.getProfile.mockRejectedValue({ code: "SESSION_EXPIRED" });
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    expect(await screen.findByText("Session expired")).toBeOnTheScreen();
    expect(mockReplace).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole("button", { name: "Sign in again" }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
  });

  it("shows the session-expired state even when a different, lower-priority source query fails first with a non-session error", async () => {
    // profileQuery is checked first in source-priority order, but its error
    // here is merely transient (NETWORK_ERROR) -- the SESSION_EXPIRED from
    // progressQuery must still win and show the dedicated screen, not a
    // generic Retry button that would leave an invalid session unprotected.
    candidateProfileClient.getProfile.mockRejectedValue({ code: "NETWORK_ERROR" });
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockRejectedValue({ code: "SESSION_EXPIRED" });
    renderDashboardScreen();

    expect(await screen.findByText("Session expired")).toBeOnTheScreen();
    expect(screen.queryByText("Retry")).toBeNull();
  });

  it("shows a distinct inactive-account state", async () => {
    candidateProfileClient.getProfile.mockRejectedValue({ code: "INACTIVE_ACCOUNT" });
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    expect(await screen.findByText("Account inactive")).toBeOnTheScreen();
  });

  it("shows an offline state with a retry action", async () => {
    candidateProfileClient.getProfile.mockRejectedValueOnce({ code: "OFFLINE" }).mockResolvedValueOnce(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    expect(await screen.findByText("You are offline")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Retry" }));

    await screen.findByText("Ahmed Ali");
  });

  it("refreshes profile, checklist and progress together on pull-to-refresh, keeping one indicator active until all requests settle and ignoring a duplicate trigger while in flight", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    renderDashboardScreen();

    await screen.findByText("Ahmed Ali");
    jest.mocked(candidateProfileClient.getProfile).mockClear();
    jest.mocked(candidateDocumentsClient.getChecklist).mockClear();
    jest.mocked(applicationProgressClient.getProgress).mockClear();

    let resolveProfile;
    candidateProfileClient.getProfile.mockReturnValue(
      new Promise((resolve) => {
        resolveProfile = resolve;
      })
    );

    // Both calls fire synchronously inside the same `act()`, before React
    // commits the first call's `setIsRefreshing(true)` -- only a ref-based
    // lock (checked and set synchronously) can catch this; a `useState`
    // guard alone would let both calls read the same stale `false` and both
    // proceed.
    const refreshControl = screen.UNSAFE_getByType(RefreshControl);
    act(() => {
      refreshControl.props.onRefresh();
      refreshControl.props.onRefresh();
    });

    await waitFor(() => expect(screen.UNSAFE_getByType(RefreshControl).props.refreshing).toBe(true));
    expect(candidateProfileClient.getProfile).toHaveBeenCalledTimes(1);
    expect(candidateDocumentsClient.getChecklist).toHaveBeenCalledTimes(1);
    expect(applicationProgressClient.getProgress).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveProfile(profilePayload());
    });

    await waitFor(() => expect(screen.UNSAFE_getByType(RefreshControl).props.refreshing).toBe(false));
  });

  it("shows the unread count on the bell, which opens the notifications", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    candidateNotificationsClient.list.mockResolvedValue({ enabled: true, showBell: true, showTab: false, items: [], unreadCount: 12 });
    renderDashboardScreen();

    fireEvent.press(await screen.findByLabelText("Notifications, 12 unread"));

    expect(screen.getByText("9+")).toBeTruthy();
    expect(mockPush).toHaveBeenCalledWith("/notifications");
  });

  it("shows no bell while notifications are switched off", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    candidateNotificationsClient.list.mockResolvedValue({ enabled: false, showBell: false, showTab: false, items: [], unreadCount: 0 });
    renderDashboardScreen();

    expect((await screen.findAllByText("My Journey")).length).toBeGreaterThan(0);
    await waitFor(() => expect(candidateNotificationsClient.list).toHaveBeenCalled());

    expect(screen.queryByLabelText("Notifications")).toBeNull();
  });

  it("shows no bell when developers have taken it off the Home screen", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    candidateNotificationsClient.list.mockResolvedValue({ enabled: true, showBell: false, showTab: true, items: [], unreadCount: 2 });
    renderDashboardScreen();

    expect((await screen.findAllByText("My Journey")).length).toBeGreaterThan(0);
    await waitFor(() => expect(candidateNotificationsClient.list).toHaveBeenCalled());

    expect(screen.queryByLabelText("Notifications, 2 unread")).toBeNull();
  });

  it("shows no bell when it cannot tell whether notifications are on", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    candidateNotificationsClient.list.mockRejectedValue({ code: "HTTP_4XX", status: 404 });
    renderDashboardScreen();

    expect((await screen.findAllByText("My Journey")).length).toBeGreaterThan(0);
    await waitFor(() => expect(candidateNotificationsClient.list).toHaveBeenCalled());

    expect(screen.queryByLabelText("Notifications")).toBeNull();
  });

  it("renders the dashboard in Urdu when that is the persisted language", async () => {
    candidateProfileClient.getProfile.mockResolvedValue(profilePayload());
    candidateDocumentsClient.getChecklist.mockResolvedValue([]);
    applicationProgressClient.getProgress.mockResolvedValue(progress());
    const AsyncStorage = require("@react-native-async-storage/async-storage");
    await AsyncStorage.setItem("descon.language", "ur");
    renderDashboardScreen();

    expect(await screen.findAllByText("میرا سفر")).not.toHaveLength(0);
  });
});
