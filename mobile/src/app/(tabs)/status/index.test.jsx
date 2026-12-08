import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Linking, RefreshControl } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "../../../contexts/AuthContext";
import { LanguageProvider } from "../../../contexts/LanguageContext";
import { applicationProgressClient } from "../../../lib/application-progress-client";
import { candidateWorkflowClient } from "../../../lib/candidate-workflow-client";
import { candidateProfileClient } from "../../../lib/candidate-profile-client";
import { candidateFlightDetailClient } from "../../../lib/candidate-flight-detail-client";
import { candidateVisaDecisionsClient } from "../../../lib/candidate-visa-decisions-client";
import { candidateDocumentsClient } from "../../../lib/candidate-documents-client";
import { createQueryClientTestLifecycle } from "../../../testSupport/queryClientTestLifecycle";
import StatusScreen from "./index";
import { candidateNotificationsClient } from "../../../lib/candidate-notifications-client";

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

jest.mock("../../../lib/application-progress-client", () => ({
  applicationProgressClient: { getProgress: jest.fn(), submitDocuments: jest.fn() },
}));
jest.mock("../../../lib/candidate-profile-client", () => ({
  candidateProfileClient: { getProfile: jest.fn() },
}));
jest.mock("../../../lib/candidate-workflow-client", () => ({
  candidateWorkflowClient: { getWorkflowHistory: jest.fn() },
}));
jest.mock("../../../lib/candidate-flight-detail-client", () => ({
  candidateFlightDetailClient: { getFlightDetail: jest.fn(), requestTicketAccess: jest.fn() },
}));
jest.mock("../../../lib/candidate-visa-decisions-client", () => ({
  candidateVisaDecisionsClient: { listVisaDecisions: jest.fn(), requestVisaCopyAccess: jest.fn() },
}));
jest.mock("../../../lib/candidate-documents-client", () => ({
  candidateDocumentsClient: { getChecklist: jest.fn(), uploadDocument: jest.fn(), requestDocumentAccess: jest.fn() },
}));

function flightDetail(overrides = {}) {
  return {
    id: "3fa1d41e-d4aa-4bf3-9838-c0af7080f363",
    airline: "Qatar Airways",
    flightNumber: "QR-123",
    sector: "LHE-DOH",
    flightDepartureAt: "2026-09-20T14:30:00Z",
    ticketAttached: true,
    mobilizedOn: null,
    mobilized: false,
    ...overrides,
  };
}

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

function timelineThrough(currentPosition, { startedAt = "2026-08-01", completedAt = "2026-08-01" } = {}) {
  return CANONICAL_STAGES.map((stage) => {
    if (stage.position < currentPosition) return { ...stage, status: "completed", startedAt: null, completedAt };
    if (stage.position === currentPosition) return { ...stage, status: "current", startedAt, completedAt: null };
    return { ...stage, status: "pending", startedAt: null, completedAt: null };
  });
}

function workflowPayload(overrides = {}) {
  return {
    mobilizationProcess: { code: "qatar_mobilization", version: 1, provisional: false, countryCode: "qatar" },
    outcomes: { medical: null, visa: null },
    timeline: timelineThrough(2),
    completedCount: 1,
    totalCount: 15,
    progressPercentage: 6,
    updatedAt: "2026-08-01T00:00:00Z",
    ...overrides,
  };
}

function progressPayload(overrides = {}) {
  return {
    candidateStatus: "documents_pending",
    currentWorkflowStage: { code: "documents_pending", name: "Documents pending" },
    workflow: workflowPayload(),
    documents: {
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
    },
    ...overrides,
  };
}

function visaDecision(overrides = {}) {
  return {
    id: "9b8a5883-70d5-4040-8823-424f4b4b669b",
    outcomeCode: "issued",
    decisionDate: "2026-09-05",
    rejectionReasonCode: null,
    visaCopyAttached: true,
    createdAt: "2026-09-05T10:00:00Z",
    ...overrides,
  };
}

function historyPayload(overrides = {}) {
  return {
    items: [{ fromStage: null, toStage: CANONICAL_STAGES[0], occurredAt: "2026-08-01T00:00:00Z", reasonCode: null, details: null }],
    updatedAt: "2026-08-01T00:00:00Z",
    ...overrides,
  };
}

const { createTestQueryClient, trackRender, cleanup } = createQueryClientTestLifecycle();

// useCandidateFlightDetail unconditionally queries flight-detail state as
// soon as the screen mounts -- default it to "not recorded yet" here so
// the pre-existing tests below (none of which are about the flight ticket)
// don't each need their own mock, mirroring documents/index.test.jsx's
// identical established convention.
beforeEach(() => {
  candidateProfileClient.getProfile.mockResolvedValue({ country: null });
  candidateFlightDetailClient.getFlightDetail.mockResolvedValue(null);
  candidateVisaDecisionsClient.listVisaDecisions.mockResolvedValue([]);
  candidateDocumentsClient.getChecklist.mockResolvedValue([]);
});

afterEach(async () => {
  await cleanup();
  jest.mocked(applicationProgressClient.getProgress).mockReset();
  jest.mocked(candidateWorkflowClient.getWorkflowHistory).mockReset();
  jest.mocked(candidateFlightDetailClient.getFlightDetail).mockReset();
  jest.mocked(candidateFlightDetailClient.requestTicketAccess).mockReset();
  jest.mocked(candidateVisaDecisionsClient.listVisaDecisions).mockReset();
  jest.mocked(candidateVisaDecisionsClient.requestVisaCopyAccess).mockReset();
  jest.mocked(candidateDocumentsClient.getChecklist).mockReset();
  mockReplace.mockReset();
  // One test below persists "ur" via AsyncStorage -- without removing it
  // here, every test running after it in file order would silently render
  // in Urdu instead of the English strings it actually asserts on (same
  // gap documents/index.test.jsx's afterEach was already fixed for).
  const AsyncStorage = require("@react-native-async-storage/async-storage");
  await AsyncStorage.removeItem("descon.language");
});

jest.mock("../../../lib/candidate-notifications-client", () => ({
  candidateNotificationsClient: { list: jest.fn(() => Promise.resolve({ enabled: false, showBell: false, showTab: false, items: [], unreadCount: 0 })) },
}));

function renderStatusScreen() {
  const queryClient = createTestQueryClient();
  return trackRender(
    render(
      <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
        <QueryClientProvider client={queryClient}>
          <LanguageProvider>
            <AuthProvider>
              <StatusScreen />
            </AuthProvider>
          </LanguageProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    )
  );
}

/** The list's own card for a step name -- the first match inside a step card, since the same name can also appear in the summary above the list. */
function stageRow(labelText) {
  // Step name sits inside the heading row; its parent card also holds dates and downloads.
  for (const match of screen.getAllByText(labelText)) {
    let node = match;
    while (node && !node.props.testID?.startsWith("status-step-")) node = node.parent;
    if (node) return node;
  }
  throw new Error(`Missing step card: ${labelText}`);
}

const QATAR_STEPS = [
  "enrolled", "document_submission", "medical", "mobilization_fee", "qvc_appointment", "qvc_status",
  "visa", "protection", "pre_flight_brief", "ready_to_fly",
];

describe("StatusScreen", () => {
  it("names the country only in the steps heading, not in the header", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ mobilizationProcess: { code: 'qatar-v1', version: 1, provisional: false, countryCode: 'qatar' } }) }));
    renderStatusScreen();
    expect(await screen.findByText('Mobilization process for Qatar')).toBeOnTheScreen();
    expect(screen.queryByText(/In process for/)).toBeNull();
  });

  it("counts progress over the client's mobilization steps for the Business Unit", async () => {
    // At "Documents Shared with Qatar BU": Enrolled, Document Submission, Medical and Mobilization Fee are approved.
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(8), completedCount: 7, totalCount: 15, progressPercentage: 47 }) }));
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();
    expect(await screen.findByText("40%")).toBeOnTheScreen();
    expect(screen.getByText("4 of 10 steps completed")).toBeOnTheScreen();
    expect(screen.getByRole("progressbar")).toHaveAccessibilityValue({ min: 0, max: 100, now: 40 });
    expect(screen.getByText("Mobilization process for Qatar")).toBeOnTheScreen();
  });

  it("shows an assignment empty state without invented stages or downloads", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: [], completedCount: 0, totalCount: 0, progressPercentage: 0 }) }));
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();
    expect(await screen.findByText("Your mobilization timeline will appear here once your assignment is ready.")).toBeOnTheScreen();
    expect(screen.queryByText(/^Mobilization process/)).toBeNull();
    expect(screen.queryByText("Download Ticket")).toBeNull();
    expect(screen.queryByText("Download Visa Copy")).toBeNull();
  });
  it("shows a loading state before progress resolves", async () => {
    applicationProgressClient.getProgress.mockReturnValue(new Promise(() => {}));
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    expect(await screen.findByText("Loading…")).toBeOnTheScreen();
  });

  it("lists the client's Qatar mobilization steps, numbered 1 to 10, instead of every internal stage", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(1) }) }));
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    await screen.findAllByText("Enrolled");
    for (const code of QATAR_STEPS) {
      expect(screen.getByTestId(`status-step-${code}`)).toBeOnTheScreen();
    }
    expect(screen.queryByText("Under Verification")).toBeNull();
    expect(screen.getByText("10")).toBeOnTheScreen();
    expect(screen.queryByText("15")).toBeNull();
  });

  it("marks the current step in the list itself, without repeating the current status and next step above it", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(4) }) }));
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    await screen.findByTestId("status-step-document_submission");
    expect(screen.queryByText("Current status")).toBeNull();
    expect(screen.queryByText("Document Submission in process")).toBeNull();
    expect(screen.queryByText("Next step")).toBeNull();
    expect(within(stageRow("Document Submission")).getByText("In process")).toBeOnTheScreen();
    expect(within(stageRow("Enrolled")).getByText("Completed")).toBeOnTheScreen();
  });

  it("approves a step once it is done and leaves later steps without a status tag", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(7) }) }));
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    await screen.findByTestId("status-step-mobilization_fee");
    expect(within(stageRow("Mobilization Fee")).getByText("Completed")).toBeOnTheScreen();
    expect(within(stageRow("QVC Appointment")).queryByText("In process")).toBeNull();
    expect(within(stageRow("QVC Appointment")).queryByText("Completed")).toBeNull();
    expect(screen.queryByText("Upcoming")).toBeNull();
  });

  it("shows a refused visa as Rejected", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(
      progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(11), outcomes: { medical: "fit", visa: "rejected" } }) })
    );
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    await screen.findByTestId("status-step-visa");
    expect(within(stageRow("Visa")).getByText("Rejected")).toBeOnTheScreen();
  });

  it("shows the started/completed date the backend reports for each stage", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(
      progressPayload({
        workflow: workflowPayload({
          timeline: timelineThrough(3, { startedAt: "2026-08-05T00:00:00Z", completedAt: "2026-08-01T00:00:00Z" }),
        }),
      })
    );
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    await screen.findAllByText("Document Submission");
    expect(within(stageRow("Enrolled")).getByText(/Completed 01\/08\/2026/)).toBeOnTheScreen();
    expect(within(stageRow("Document Submission")).getByText(/Started 05\/08\/2026/)).toBeOnTheScreen();
  });

  it("shows no in-progress stage once fully mobilized, and never fabricates downstream progress", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(
      progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(16), completedCount: 15, progressPercentage: 100 }) })
    );
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    await screen.findByTestId("status-step-ready_to_fly");
    expect(within(stageRow("Mobilize Status")).getByText("Completed")).toBeOnTheScreen();
    expect(screen.getByText("100%")).toBeOnTheScreen();
    expect(screen.queryByText("In process")).toBeNull();
  });

  it("shows the QVC outcome on the QVC stage once the backend has recorded one, sourced from workflow history", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(11) }) }));
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(
      historyPayload({
        items: [
          {
            fromStage: CANONICAL_STAGES[8],
            toStage: CANONICAL_STAGES[9],
            occurredAt: "2026-08-09T00:00:00Z",
            reasonCode: null,
            details: { qvcOutcomeCode: "approved", qvcOutcomeDate: "2026-08-09" },
          },
        ],
      })
    );
    renderStatusScreen();

    await screen.findAllByText("QVC Status");
    expect(within(stageRow("QVC Status")).getByText(/QVC Outcome/).children.join("")).toContain("Approved");
  });

  describe("the QVC appointment", () => {
    it("shows where and when to go under the QVC appointment step while it is still to happen", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(
        progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(9), qvcAppointment: { date: "2026-12-03", time: "08:30", centerName: "QVC Islamabad", centerAddress: "Blue Area", scheduled: true } }) })
      );
      renderStatusScreen();

      await screen.findAllByText("QVC Appointment");
      const row = within(stageRow("QVC Appointment"));
      expect(await row.findByText("Your QVC appointment")).toBeOnTheScreen();
      expect(row.getByText("QVC Islamabad")).toBeOnTheScreen();
      expect(row.getByText("Blue Area")).toBeOnTheScreen();
      expect(row.getByText("03/12/2026 • 08:30")).toBeOnTheScreen();
    });

    it("keeps showing it once the QVC result is recorded, like the medical appointment", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(
        progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(12), qvcAppointment: { date: "2026-12-03", time: "08:30", centerName: "QVC Islamabad", centerAddress: "Blue Area", scheduled: false } }) })
      );
      renderStatusScreen();

      await screen.findAllByText("QVC Appointment");
      const row = within(stageRow("QVC Appointment"));
      expect(await row.findByText("Your QVC appointment")).toBeOnTheScreen();
      expect(row.getByText("QVC Islamabad")).toBeOnTheScreen();
      expect(row.getByText("03/12/2026 • 08:30")).toBeOnTheScreen();
    });

    it("does not show it while the QVC appointment step is still ahead", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(
        progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(3), qvcAppointment: { date: "2026-12-03", time: "08:30", centerName: "QVC Islamabad", centerAddress: "Blue Area", scheduled: true } }) })
      );
      renderStatusScreen();

      await screen.findAllByText("QVC Appointment");
      expect(screen.queryByText("Your QVC appointment")).toBeNull();
    });
  });

  describe("the medical appointment", () => {
    const MEDICAL_APPOINTMENT_STAGE = { code: "medical_appointment", name: "Medical Appointment", position: 6 };
    // Documents done, now at the medical appointment stage.
    const atMedicalAppointment = () => [
      ...CANONICAL_STAGES.slice(0, 5).map((stage) => ({ ...stage, status: "completed", startedAt: null, completedAt: "2026-11-10" })),
      { ...MEDICAL_APPOINTMENT_STAGE, status: "current", startedAt: "2026-11-13", completedAt: null },
      ...CANONICAL_STAGES.slice(5).map((stage) => ({ ...stage, position: stage.position + 1, status: "pending", startedAt: null, completedAt: null })),
    ];
    const moveToMedical = (details) =>
      historyPayload({
        items: [{ fromStage: CANONICAL_STAGES[4], toStage: MEDICAL_APPOINTMENT_STAGE, occurredAt: "2026-11-13T09:00:00Z", reasonCode: null, details }],
      });

    it("shows the centre, address, date and time staff saved when moving the candidate there", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: atMedicalAppointment() }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(
        moveToMedical({
          medicalCenterName: "Al Shifa Medical Centre",
          medicalCenterAddress: "12 Mall Road, Lahore",
          medicalAppointmentDate: "2026-11-20",
          medicalAppointmentTime: "09:30",
        })
      );
      renderStatusScreen();

      await screen.findAllByText("Medical");
      const medicalRow = within(stageRow("Medical"));
      expect(await medicalRow.findByText("Your medical appointment")).toBeOnTheScreen();
      expect(medicalRow.getByText("Al Shifa Medical Centre")).toBeOnTheScreen();
      expect(medicalRow.getByText("12 Mall Road, Lahore")).toBeOnTheScreen();
      expect(medicalRow.getByText("20/11/2026 • 09:30")).toBeOnTheScreen();
    });

    it("shows nothing extra when the move recorded no appointment details", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: atMedicalAppointment() }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(moveToMedical(null));
      renderStatusScreen();

      await screen.findAllByText("Medical");
      expect(screen.queryByText("Your medical appointment")).toBeNull();
    });
  });

  describe("the GAMCA / Wafid medical report", () => {
    const KSA_STAGES = [
      ...CANONICAL_STAGES.slice(0, 5),
      { code: "gamca_medical_pending", name: "GAMCA/Wafid Medical Pending", position: 6 },
      { code: "gamca_medical_completed", name: "GAMCA/Wafid Medical Completed", position: 7 },
      { code: "fee_pending", name: "Fee Pending", position: 8 },
    ];
    const ksaTimeline = (currentCode) => {
      const current = KSA_STAGES.findIndex((stage) => stage.code === currentCode);
      return KSA_STAGES.map((stage, index) => ({
        ...stage,
        status: index < current ? "completed" : index === current ? "current" : "pending",
        startedAt: index === current ? "2026-12-01" : null,
        completedAt: index < current ? "2026-11-30" : null,
      }));
    };
    const ksaProgress = (currentCode) =>
      progressPayload({
        workflow: workflowPayload({
          mobilizationProcess: { code: "ksa_mobilization", version: 2, provisional: false, countryCode: "saudi_arabia" },
          timeline: ksaTimeline(currentCode),
        }),
      });
    const report = {
      requirementCode: "gamca_medical_report",
      name: "GAMCA / Wafid Medical Report",
      required: false,
      displayPosition: 9,
      instructions: null,
      uploadRules: { minimumFiles: 1, maximumFiles: 1, combinedPdfAllowed: false, allowedSideCodes: [], acceptedContentTypes: ["application/pdf"], maximumFileSize: 5242880 },
      status: "missing",
      replacementAllowed: true,
      document: null,
    };

    it("offers the upload under the Medical step at GAMCA/Wafid Medical Pending", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(ksaProgress("gamca_medical_pending"));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateDocumentsClient.getChecklist.mockResolvedValue([report]);
      renderStatusScreen();

      await screen.findAllByText("Medical");
      const medicalRow = within(stageRow("Medical"));
      expect(await medicalRow.findByText("GAMCA / Wafid medical report")).toBeOnTheScreen();
      expect(medicalRow.getByRole("button", { name: "Upload" })).toBeOnTheScreen();
    });

    it("does not offer it at any other stage", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(ksaProgress("verified"));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateDocumentsClient.getChecklist.mockResolvedValue([report]);
      renderStatusScreen();

      await screen.findAllByText("Medical");
      await waitFor(() => expect(candidateDocumentsClient.getChecklist).toHaveBeenCalled());
      expect(screen.queryByText("GAMCA / Wafid medical report")).toBeNull();
    });
  });

  it("no longer lists every internal stage change under Recent Updates", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload());
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    await screen.findAllByText("Enrolled");
    expect(screen.queryByText("Recent Updates")).toBeNull();
  });

  it("shows a session-expired state and returns to sign-in on the confirming action", async () => {
    applicationProgressClient.getProgress.mockRejectedValue({ code: "SESSION_EXPIRED" });
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    expect(await screen.findByText("Session expired")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Sign in again" }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
  });

  it("shows a distinct inactive-account state and returns to sign-in on the confirming action", async () => {
    applicationProgressClient.getProgress.mockRejectedValue({ code: "INACTIVE_ACCOUNT" });
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    expect(await screen.findByText("Account inactive")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Return to sign in" }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
  });

  it("shows an offline state with a retry action for a network failure", async () => {
    applicationProgressClient.getProgress.mockRejectedValueOnce({ code: "OFFLINE" }).mockResolvedValueOnce(progressPayload());
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    expect(await screen.findByText("You are offline")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Retry" }));

    await screen.findAllByText("Enrolled");
  });

  it("retries the query when the retry action is used after a server error", async () => {
    applicationProgressClient.getProgress.mockRejectedValueOnce({ code: "SERVER_ERROR" }).mockResolvedValueOnce(progressPayload());
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    expect(await screen.findByText("Something went wrong.")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Retry" }));

    await screen.findAllByText("Enrolled");
  });

  it("renders the mobilization steps in Urdu when that is the persisted language", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload());
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    const AsyncStorage = require("@react-native-async-storage/async-storage");
    await AsyncStorage.setItem("descon.language", "ur");
    renderStatusScreen();

    expect(await screen.findByText("اندراج")).toBeOnTheScreen();
    expect(screen.getByText("قطر کے لیے روانگی کا عمل")).toBeOnTheScreen();
  });

  it("names the candidate's own country in the mobilization process heading", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ mobilizationProcess: { code: "uae_mobilization", version: 1, provisional: false, countryCode: "uae" } }) }));
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    expect(await screen.findByText("Mobilization process for United Arab Emirates")).toBeOnTheScreen();
  });

  it("falls back to the candidate's assignment country when they are on the common process", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ mobilizationProcess: { code: "common_mobilization", version: 2, provisional: true, countryCode: null } }) }));
    candidateProfileClient.getProfile.mockResolvedValue({ country: { code: "kuwait", name: "Kuwait" } });
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    expect(await screen.findByText("Mobilization process for Kuwait")).toBeOnTheScreen();
  });

  it("keeps the plain mobilization process heading when the country is unknown", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ mobilizationProcess: { code: "common_mobilization", version: 2, provisional: true, countryCode: null } }) }));
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();

    expect(await screen.findByText("Mobilization process")).toBeOnTheScreen();
  });

  it("refreshes both the workflow timeline and the workflow history on pull-to-refresh, so QVC outcomes cannot go stale", async () => {
    applicationProgressClient.getProgress.mockResolvedValue(progressPayload());
    candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
    renderStatusScreen();
    await screen.findAllByText("Enrolled");
    applicationProgressClient.getProgress.mockClear();
    candidateWorkflowClient.getWorkflowHistory.mockClear();
    candidateFlightDetailClient.getFlightDetail.mockClear();
    candidateVisaDecisionsClient.listVisaDecisions.mockClear();

    screen.UNSAFE_getByType(RefreshControl).props.onRefresh();

    await waitFor(() => expect(applicationProgressClient.getProgress).toHaveBeenCalledTimes(1));
    expect(candidateWorkflowClient.getWorkflowHistory).toHaveBeenCalledTimes(1);
    expect(candidateFlightDetailClient.getFlightDetail).toHaveBeenCalledTimes(1);
    expect(candidateVisaDecisionsClient.listVisaDecisions).toHaveBeenCalledTimes(1);
  });

  describe("boarding pass upload", () => {
    it("offers the boarding pass upload under Mobilize Status once the flight is recorded", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(16) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flightDetail({ boardingPassUploadedAt: null }));
      renderStatusScreen();

      const row = within(await screen.findByTestId("status-step-ready_to_fly"));
      expect(await row.findByText("Boarding pass")).toBeOnTheScreen();
      expect(row.getByRole("button", { name: "Take photo" })).toBeOnTheScreen();
      expect(within(stageRow("Pre Flight Brief")).queryByText("Boarding pass")).toBeNull();
    });

    it("offers no boarding pass upload before Mobilize Status has started", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(3) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flightDetail({ boardingPassUploadedAt: null }));
      renderStatusScreen();

      await screen.findAllByText("Mobilize Status");
      expect(screen.queryByText("Boarding pass")).toBeNull();
    });
  });

  describe("flight ticket download", () => {
    it("shows no download action before the Pre Flight Brief step has started", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(3) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flightDetail());
      renderStatusScreen();

      await screen.findAllByText("Pre Flight Brief");
      expect(within(stageRow("Pre Flight Brief")).queryByRole("button", { name: "Download Ticket" })).toBeNull();
    });

    it("shows the airline, flight number, sector and departure in the Pre Flight Brief step", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(14) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flightDetail({ ticketAttached: false }));
      renderStatusScreen();

      await screen.findAllByText("Pre Flight Brief");
      const row = within(stageRow("Pre Flight Brief"));
      expect(await row.findByText("Your flight")).toBeOnTheScreen();
      expect(row.getByText("Qatar Airways QR-123")).toBeOnTheScreen();
      expect(row.getByText(/^Departure: 20\/09\/2026 • \d{2}:30$/)).toBeOnTheScreen();
      expect(within(stageRow("Mobilize Status")).queryByText("Your flight")).toBeNull();
    });

    it("leaves out a route staff did not record, without an empty line", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(14) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flightDetail({ sector: null, ticketAttached: false }));
      renderStatusScreen();

      await screen.findAllByText("Pre Flight Brief");
      const row = within(stageRow("Pre Flight Brief"));
      expect(await row.findByText("Qatar Airways QR-123")).toBeOnTheScreen();
      expect(row.queryByText("LHE-DOH")).toBeNull();
    });

    it("shows no download action once the stage is reached if no ticket file was actually attached", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(14) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flightDetail({ ticketAttached: false }));
      renderStatusScreen();

      await screen.findAllByText("Pre Flight Brief");
      expect(screen.queryByRole("button", { name: "Download Ticket" })).toBeNull();
    });

    it("shows a Download Ticket action once the stage is reached and a ticket is attached", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(14) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flightDetail());
      renderStatusScreen();

      await screen.findAllByText("Pre Flight Brief");
      expect(within(stageRow("Pre Flight Brief")).getByRole("button", { name: "Download Ticket" })).toBeOnTheScreen();
    });

    it("requests a signed URL on press and hands it to the OS via Linking.openURL", async () => {
      // resolveDocumentAccessUrl (used by useFlightTicketAccess) fails
      // closed when EXPO_PUBLIC_API_BASE_URL isn't configured -- it can't
      // validate the signed URL resolves to our own API origin without it.
      const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
      process.env.EXPO_PUBLIC_API_BASE_URL = "http://localhost:3000/api/v1";
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(14) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flightDetail());
      candidateFlightDetailClient.requestTicketAccess.mockResolvedValue({
        flightDetailId: "3fa1d41e-d4aa-4bf3-9838-c0af7080f363",
        url: "/rails/active_storage/blobs/proxy/abc/ticket.pdf",
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      });
      const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
      renderStatusScreen();

      await screen.findAllByText("Pre Flight Brief");
      expect(candidateFlightDetailClient.requestTicketAccess).not.toHaveBeenCalled();

      await act(async () => {
        fireEvent.press(within(stageRow("Pre Flight Brief")).getByRole("button", { name: "Download Ticket" }));
      });

      await waitFor(() => expect(openURL).toHaveBeenCalledTimes(1));
      expect(candidateFlightDetailClient.requestTicketAccess).toHaveBeenCalledWith("candidate-access-token");
      expect(openURL.mock.calls[0][0]).toContain("/rails/active_storage/blobs/proxy/abc/ticket.pdf");
      openURL.mockRestore();
      process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
    });

    it("shows a generic error and never calls Linking.openURL when the signed URL does not resolve to our own API origin (fails closed)", async () => {
      const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
      process.env.EXPO_PUBLIC_API_BASE_URL = "http://localhost:3000/api/v1";
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(14) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flightDetail());
      candidateFlightDetailClient.requestTicketAccess.mockResolvedValue({
        flightDetailId: "3fa1d41e-d4aa-4bf3-9838-c0af7080f363",
        url: "https://evil.example/ticket.pdf",
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      });
      const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
      renderStatusScreen();

      await screen.findAllByText("Pre Flight Brief");
      await act(async () => {
        fireEvent.press(within(stageRow("Pre Flight Brief")).getByRole("button", { name: "Download Ticket" }));
      });

      expect(await screen.findByText("Something went wrong.")).toBeOnTheScreen();
      expect(openURL).not.toHaveBeenCalled();
      openURL.mockRestore();
      process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
    });

    it("shows a field error when the backend reports the ticket isn't attached after all", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(14) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateFlightDetailClient.getFlightDetail.mockResolvedValue(flightDetail());
      candidateFlightDetailClient.requestTicketAccess.mockRejectedValue({
        code: "TICKET_NOT_ATTACHED",
        message: "Your flight ticket has not been uploaded yet.",
      });
      renderStatusScreen();

      await screen.findAllByText("Pre Flight Brief");
      await act(async () => {
        fireEvent.press(within(stageRow("Pre Flight Brief")).getByRole("button", { name: "Download Ticket" }));
      });

      expect(await screen.findByText("Your flight ticket has not been uploaded yet.")).toBeOnTheScreen();
    });
  });

  describe("visa copy download", () => {
    it("shows the visa outcome on the visa stage once the backend has recorded one, sourced from the visa decisions list", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(11) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateVisaDecisionsClient.listVisaDecisions.mockResolvedValue([visaDecision()]);
      renderStatusScreen();

      await screen.findAllByText("Visa");
      // The stage title itself ("Visa Issued / Visa Rejected") also contains the word
      // "Issued", so match on the outcome badge specifically ("Visa Outcome: ..."),
      // not a bare /Issued/ regex against the whole row.
      expect(within(stageRow("Visa")).getByText(/Visa Outcome/).children.join("")).toContain("Issued");
    });

    it("shows no download action for a rejected decision, which never has a visa copy attached", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(11) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateVisaDecisionsClient.listVisaDecisions.mockResolvedValue([
        visaDecision({ outcomeCode: "rejected", rejectionReasonCode: "document_discrepancy", visaCopyAttached: false }),
      ]);
      renderStatusScreen();

      await screen.findAllByText("Visa");
      expect(within(stageRow("Visa")).queryByRole("button", { name: "Download Visa Copy" })).toBeNull();
    });

    it("shows a Download Visa Copy action once an issued decision has an attached copy", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(11) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateVisaDecisionsClient.listVisaDecisions.mockResolvedValue([visaDecision()]);
      renderStatusScreen();

      await screen.findAllByText("Visa");
      expect(within(stageRow("Visa")).getByRole("button", { name: "Download Visa Copy" })).toBeOnTheScreen();
    });

    it("requests a signed URL on press, for the correct decision id, and hands it to the OS via Linking.openURL", async () => {
      const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
      process.env.EXPO_PUBLIC_API_BASE_URL = "http://localhost:3000/api/v1";
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(11) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateVisaDecisionsClient.listVisaDecisions.mockResolvedValue([visaDecision()]);
      candidateVisaDecisionsClient.requestVisaCopyAccess.mockResolvedValue({
        visaDecisionId: "9b8a5883-70d5-4040-8823-424f4b4b669b",
        url: "/rails/active_storage/blobs/proxy/abc/visa.pdf",
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      });
      const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
      renderStatusScreen();

      await screen.findAllByText("Visa");
      expect(candidateVisaDecisionsClient.requestVisaCopyAccess).not.toHaveBeenCalled();

      await act(async () => {
        fireEvent.press(within(stageRow("Visa")).getByRole("button", { name: "Download Visa Copy" }));
      });

      await waitFor(() => expect(openURL).toHaveBeenCalledTimes(1));
      expect(candidateVisaDecisionsClient.requestVisaCopyAccess).toHaveBeenCalledWith(
        "candidate-access-token",
        "9b8a5883-70d5-4040-8823-424f4b4b669b"
      );
      expect(openURL.mock.calls[0][0]).toContain("/rails/active_storage/blobs/proxy/abc/visa.pdf");
      openURL.mockRestore();
      process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
    });

    it("shows a generic error and never calls Linking.openURL when the signed URL does not resolve to our own API origin (fails closed)", async () => {
      const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
      process.env.EXPO_PUBLIC_API_BASE_URL = "http://localhost:3000/api/v1";
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(11) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateVisaDecisionsClient.listVisaDecisions.mockResolvedValue([visaDecision()]);
      candidateVisaDecisionsClient.requestVisaCopyAccess.mockResolvedValue({
        visaDecisionId: "9b8a5883-70d5-4040-8823-424f4b4b669b",
        url: "https://evil.example/visa.pdf",
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      });
      const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
      renderStatusScreen();

      await screen.findAllByText("Visa");
      await act(async () => {
        fireEvent.press(within(stageRow("Visa")).getByRole("button", { name: "Download Visa Copy" }));
      });

      expect(await screen.findByText("Something went wrong.")).toBeOnTheScreen();
      expect(openURL).not.toHaveBeenCalled();
      openURL.mockRestore();
      process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
    });

    it("shows a field error when the backend reports the visa copy isn't attached after all", async () => {
      applicationProgressClient.getProgress.mockResolvedValue(progressPayload({ workflow: workflowPayload({ timeline: timelineThrough(11) }) }));
      candidateWorkflowClient.getWorkflowHistory.mockResolvedValue(historyPayload());
      candidateVisaDecisionsClient.listVisaDecisions.mockResolvedValue([visaDecision()]);
      candidateVisaDecisionsClient.requestVisaCopyAccess.mockRejectedValue({
        code: "VISA_COPY_NOT_ATTACHED",
        message: "Your visa copy has not been uploaded yet.",
      });
      renderStatusScreen();

      await screen.findAllByText("Visa");
      await act(async () => {
        fireEvent.press(within(stageRow("Visa")).getByRole("button", { name: "Download Visa Copy" }));
      });

      expect(await screen.findByText("Your visa copy has not been uploaded yet.")).toBeOnTheScreen();
    });
  });
});

describe("header bell", () => {
  it("shows the unread count and opens the notifications when developers show the bell", async () => {
    candidateNotificationsClient.list.mockResolvedValueOnce({ enabled: true, showBell: true, showTab: false, items: [], unreadCount: 3 });
    renderStatusScreen();

    fireEvent.press(await screen.findByLabelText("Notifications, 3 unread"));

    expect(mockPush).toHaveBeenCalledWith("/notifications");
  });
});
