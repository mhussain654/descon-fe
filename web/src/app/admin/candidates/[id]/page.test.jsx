import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockStaffAuthClient, MOCK_STAFF_ACCOUNTS, MOCK_STAFF_PASSWORD } from "../../../../../../shared/auth/staffAuthClient";
import { LanguageProvider } from "../../../../contexts/LanguageContext";
import { StaffAuthProvider } from "../../../../contexts/StaffAuthContext";
import { adminCandidateClient } from "../../../../lib/admin-candidates-client";
import { adminWorkflowClient } from "../../../../lib/admin-workflow-client";
import { adminDocumentReviewsClient } from "../../../../lib/admin-document-reviews-client";
import { adminCandidateAiCallsClient } from "../../../../lib/admin-candidate-ai-calls-client";
import { adminBulkCallsClient } from "../../../../lib/admin-bulk-calls-client";
import { adminAuthenticationLogsClient } from "../../../../lib/admin-authentication-logs-client";
import { adminCandidateOtpsClient } from "../../../../lib/admin-candidate-otps-client";
import { adminUploadedDocumentsClient } from "../../../../lib/admin-uploaded-documents-client";
import CandidateDetailsPage from "./page";

// Document verification's own role-gating (previously tested against this
// page's mock "Documents" card) now lives entirely at its real feature --
// /admin/document-reviews/[id] -- which already has its own dedicated
// coverage. This page composes the real CandidateProfileCard,
// CandidatePaymentStatusCard, CandidateDocumentsSummaryCard and
// WorkflowPanel (each with its own dedicated test file); this file only
// proves the composition itself works end to end.
vi.mock("../../../../lib/admin-candidates-client", () => ({
  adminCandidateClient: {
    getCandidate: vi.fn(),
    createCandidate: vi.fn(),
    updateCandidate: vi.fn(),
    getCountries: vi.fn(),
    getProjects: vi.fn(),
    getCrafts: vi.fn(),
  },
}));

vi.mock("../../../../lib/admin-workflow-client", () => ({
  adminWorkflowClient: {
    getWorkflowState: vi.fn(),
    getAllowedTransitions: vi.fn(),
    getWorkflowHistory: vi.fn(),
    submitTransition: vi.fn(),
    getQvcAttempts: vi.fn(),
    scheduleQvcAppointment: vi.fn(),
    recordQvcOutcome: vi.fn(),
  },
}));

vi.mock("../../../../lib/admin-document-reviews-client", () => ({
  adminDocumentReviewsClient: { getQueue: vi.fn(), getSubmission: vi.fn(), requestDocumentAccess: vi.fn(), verifyDocument: vi.fn(), rejectDocument: vi.fn() },
}));

vi.mock("../../../../lib/admin-candidate-ai-calls-client", () => ({
  adminCandidateAiCallsClient: { listCandidateAiCalls: vi.fn(), triggerCandidateAiCall: vi.fn() },
}));

vi.mock("../../../../lib/admin-uploaded-documents-client", () => ({
  adminUploadedDocumentsClient: { listUploadedDocuments: vi.fn(() => Promise.resolve([])), openFile: vi.fn() },
}));
vi.mock("../../../../lib/admin-bulk-calls-client", () => ({
  adminBulkCallsClient: { listVoices: vi.fn() },
}));
vi.mock("../../../../lib/admin-candidate-otps-client", () => ({
  adminCandidateOtpsClient: { getOverview: vi.fn(), send: vi.fn() },
}));
vi.mock("../../../../lib/admin-authentication-logs-client", () => ({
  adminAuthenticationLogsClient: { getCandidate: vi.fn() },
}));

const HR = MOCK_STAFF_ACCOUNTS.find((account) => account.email === "hr@descon.com");
const FINANCE = MOCK_STAFF_ACCOUNTS.find((account) => account.email === "finance@descon.com");
const DEVELOPER = MOCK_STAFF_ACCOUNTS.find((account) => account.role === "developer");

async function renderPage(account = HR) {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  await client.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter initialEntries={["/admin/candidates/candidate-1"]}>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <StaffAuthProvider client={client}>
            <CandidateDetailsPage params={{ id: "candidate-1" }} />
          </StaffAuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe("CandidateDetailsPage", () => {
  beforeEach(() => {
    adminCandidateClient.getCandidate.mockResolvedValue({
      id: "candidate-1",
      fullName: "Jane Applicant",
      cnic: "42101-1234567-1",
      mobileNumber: "+923001234567",
      passportNumber: null,
      nextOfKin: { name: null, relationship: null, mobileNumber: null, cnic: null },
      preferredLocale: "en",
      candidateStatus: "documents_pending",
      active: true,
      createdAt: "2026-08-30T09:00:00Z",
      updatedAt: "2026-08-30T09:00:00Z",
      assignment: null,
    });
    adminWorkflowClient.getWorkflowState.mockResolvedValue({
      candidateId: "candidate-1",
      assignmentId: null,
      candidateStatus: "documents_pending",
      currentStage: { code: "documents_pending", name: "Documents Pending", position: 2, status: "current" },
      timeline: [],
      completedCount: 1,
      totalCount: 15,
      progressPercentage: 6,
      protection: null,
      updatedAt: "2026-08-30T09:00:00Z",
    });
    adminWorkflowClient.getAllowedTransitions.mockResolvedValue({
      candidateId: "candidate-1",
      updatedAt: "2026-08-30T09:00:00Z",
      allowedNextTransitions: [],
    });
    adminWorkflowClient.getWorkflowHistory.mockResolvedValue({
      candidateId: "candidate-1",
      assignmentId: null,
      history: [],
      updatedAt: "2026-08-30T09:00:00Z",
    });
    adminWorkflowClient.getQvcAttempts.mockResolvedValue({
      candidateId: "candidate-1",
      assignmentId: null,
      qvcAttempts: [],
      updatedAt: "2026-08-30T09:00:00Z",
    });
    adminDocumentReviewsClient.getQueue.mockResolvedValue({
      items: [],
      pagination: { page: 1, perPage: 5, totalCount: 0, totalPages: 0 },
      summary: undefined,
    });
    adminCandidateAiCallsClient.listCandidateAiCalls.mockResolvedValue([]);
    adminBulkCallsClient.listVoices.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.mocked(adminBulkCallsClient.listVoices).mockReset();
    vi.mocked(adminCandidateClient.getCandidate).mockReset();
    vi.mocked(adminWorkflowClient.getWorkflowState).mockReset();
    vi.mocked(adminWorkflowClient.getAllowedTransitions).mockReset();
    vi.mocked(adminWorkflowClient.getWorkflowHistory).mockReset();
    vi.mocked(adminWorkflowClient.getQvcAttempts).mockReset();
    vi.mocked(adminDocumentReviewsClient.getQueue).mockReset();
    vi.mocked(adminCandidateAiCallsClient.listCandidateAiCalls).mockReset();
    sessionStorage.clear();
  });

  it("renders the real candidate profile, payment status, documents summary and workflow panel for the same candidate id", async () => {
    await renderPage();

    expect(await screen.findByText("Jane Applicant")).toBeInTheDocument();
    expect(await screen.findByText("Workflow")).toBeInTheDocument();
    expect(screen.getAllByText("Documents Pending").length).toBeGreaterThan(0);
    expect(screen.getByText("Payment")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Documents" })).toBeInTheDocument();
    expect(screen.getByText("No document submissions yet.")).toBeInTheDocument();
    expect(screen.queryByText("Personal Information")).not.toBeInTheDocument();
    expect(screen.queryByText("No calls yet.")).not.toBeInTheDocument();
    const overview = screen.getByRole("tab", { name: "Overview" });
    fireEvent.keyDown(overview, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Profile" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Profile" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText("Personal Information")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Records" }));
    expect(screen.queryByText("Call history")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "AI calls" }));
    expect(await screen.findByText("Call history")).toBeInTheDocument();
    expect(screen.getByText("No calls yet.")).toBeInTheDocument();
    expect(adminDocumentReviewsClient.getQueue).toHaveBeenCalledWith(
      { candidatePublicId: "candidate-1", status: ["pending_review", "partially_reviewed", "changes_required", "verified"], sort: "-submitted_at" },
      { number: 1, size: 5 }
    );
  });

  it("warns staff when the candidate has no registration / file number, and not once they have one", async () => {
    const base = await adminCandidateClient.getCandidate();
    const assignment = {
      id: "assignment-1",
      registrationNumber: null,
      country: { code: "qatar", name: "Qatar" },
      project: { code: "qatar_infrastructure", name: "Qatar Infrastructure" },
      craft: { code: "electrician", name: "Electrician" },
      currentWorkflowStage: { code: "fee_pending", name: "Fee Pending" },
      createdAt: "2026-08-30T09:00:00Z",
      campaign: null,
      fieldsEditable: false,
    };
    adminCandidateClient.getCandidate.mockResolvedValue({ ...base, assignment });
    await renderPage();

    expect(await screen.findByText("Registration / file number missing")).toBeInTheDocument();
    cleanup();

    adminCandidateClient.getCandidate.mockResolvedValue({ ...base, assignment: { ...assignment, registrationNumber: 500002 } });
    await renderPage();
    expect(await screen.findByText(/500002/)).toBeInTheDocument();
    expect(screen.queryByText("Registration / file number missing")).not.toBeInTheDocument();
  });

  it("does not show the AI calls tab to staff who cannot place calls", async () => {
    await renderPage(FINANCE);

    expect(await screen.findByText("Jane Applicant")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Records" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "AI calls" })).not.toBeInTheDocument();
  });

  it("shows a developer what the candidate uploaded but has not submitted yet, on the Documents tab", async () => {
    vi.mocked(adminUploadedDocumentsClient.listUploadedDocuments).mockResolvedValueOnce([
      { id: "doc-1", documentType: { code: "passport", name: "Passport" }, status: "uploaded", submitted: false, uploadedAt: null, files: [] },
    ]);
    await renderPage(DEVELOPER);
    fireEvent.click(await screen.findByRole("tab", { name: "Documents" }));

    expect(await screen.findByText("Uploaded, not submitted yet")).toBeInTheDocument();
  });

  it("keeps uploaded documents from staff who are not developers", async () => {
    await renderPage(HR);
    fireEvent.click(await screen.findByRole("tab", { name: "Documents" }));

    expect(await screen.findByText("No document submissions yet.")).toBeInTheDocument();
    expect(screen.queryByText("Uploaded, not submitted yet")).not.toBeInTheDocument();
  });

  it("shows a developer the candidate's sign-ins and OTPs on the Sign-ins tab", async () => {
    vi.mocked(adminAuthenticationLogsClient.getCandidate).mockResolvedValue({
      id: "candidate-1",
      fullName: "Jane Applicant",
      cnic: "35202-*******-1",
      active: true,
      storeReviewAccount: false,
      otpCount: 2,
      loginCount: 1,
      lastLoginAt: "2026-11-27T08:02:00Z",
      lastSeenAt: "2026-11-28T06:40:00Z",
      signIns: [{ signedInAt: "2026-11-27T08:02:00Z", lastSeenAt: "2026-11-28T06:40:00Z", userAgent: "okhttp/4" }],
      otps: [
        { sentAt: "2026-11-27T08:01:00Z", status: "used", wrongAttempts: 0 },
        { sentAt: "2026-11-26T08:01:00Z", status: "expired", wrongAttempts: 0 },
      ],
    });
    await renderPage(DEVELOPER);
    fireEvent.click(await screen.findByRole("tab", { name: "Sign-ins" }));

    expect(await screen.findByText("Sign-ins and OTPs")).toBeInTheDocument();
    expect(await screen.findByText("okhttp/4")).toBeInTheDocument();
    expect(screen.getByText("Used")).toBeInTheDocument();
    expect(screen.getByText("Expired")).toBeInTheDocument();
    expect(adminAuthenticationLogsClient.getCandidate).toHaveBeenCalledWith("candidate-1");
  });

  it("does not show the Sign-ins or OTP tab to staff who are not developers", async () => {
    await renderPage(HR);

    expect(await screen.findByText("Jane Applicant")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Sign-ins" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "OTP" })).not.toBeInTheDocument();
  });

  it("shows a developer the OTP tab", async () => {
    vi.mocked(adminCandidateOtpsClient.getOverview).mockResolvedValue({ defaultLocale: "en", senderName: "DESCON MPS", otps: [] });
    await renderPage(DEVELOPER);
    fireEvent.click(await screen.findByRole("tab", { name: "OTP" }));

    expect(await screen.findByRole("button", { name: "Send new OTP" })).toBeInTheDocument();
    expect(adminCandidateOtpsClient.getOverview).toHaveBeenCalledWith("candidate-1");
  });

  it("shows the Notifications tab to a developer", async () => {
    await renderPage(DEVELOPER);

    expect(await screen.findByRole("tab", { name: "Notifications" })).toBeInTheDocument();
  });

  it("does not show the Notifications tab to staff without the permission", async () => {
    await renderPage();

    await screen.findByRole("tab", { name: "Profile" });
    expect(screen.queryByRole("tab", { name: "Notifications" })).not.toBeInTheDocument();
  });

  it("opens the Documents tab from the overview's documents card instead of leaving the page", async () => {
    await renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "View all submissions" }));

    expect(screen.getByRole("tab", { name: "Documents" })).toHaveAttribute("aria-selected", "true");
  });
});
