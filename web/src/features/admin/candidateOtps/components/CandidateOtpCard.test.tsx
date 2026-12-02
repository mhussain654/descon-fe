import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockStaffAuthClient, MOCK_STAFF_ACCOUNTS, MOCK_STAFF_PASSWORD } from "../../../../../../shared/auth/staffAuthClient";
import { LanguageProvider } from "../../../../contexts/LanguageContext";
import { StaffAuthProvider } from "../../../../contexts/StaffAuthContext";
import { adminCandidateOtpsClient } from "../../../../lib/admin-candidate-otps-client";
import { CandidateOtpCard } from "./CandidateOtpCard";

vi.mock("../../../../lib/admin-candidate-otps-client", () => ({
  adminCandidateOtpsClient: { getOverview: vi.fn(), send: vi.fn() },
}));

const DEVELOPER = MOCK_STAFF_ACCOUNTS.find((account) => account.role === "developer" && !account.locked && !account.suspended)!;

function overview(overrides: Record<string, unknown> = {}) {
  return {
    defaultLocale: "ur" as const,
    senderName: "DESCON MPS",
    otps: [
      { sentAt: "2026-11-28T09:00:00Z", expiresAt: "2026-11-28T09:10:00Z", status: "expired" as const, wrongAttempts: 2 },
      { sentAt: "2026-11-27T09:00:00Z", expiresAt: "2026-11-27T09:10:00Z", status: "used" as const, wrongAttempts: 0, usedAt: "2026-11-27T09:02:00Z", sentBy: { id: "s-1", role: "developer", name: "Adil" } },
    ],
    ...overrides,
  };
}

const SENT = {
  code: "482731",
  sentAt: "2026-11-28T09:20:00Z",
  expiresAt: "2026-11-28T09:30:00Z",
  status: "pending" as const,
  wrongAttempts: 0,
  sentBy: { id: "s-1", role: "developer", name: null },
  smsSent: true,
};

async function renderCard() {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  await client.signIn({ email: DEVELOPER.email, password: MOCK_STAFF_PASSWORD });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <StaffAuthProvider client={client}>
          <CandidateOtpCard candidateId="candidate-1" />
        </StaffAuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

describe("CandidateOtpCard", () => {
  afterEach(() => {
    vi.mocked(adminCandidateOtpsClient.getOverview).mockReset();
    vi.mocked(adminCandidateOtpsClient.send).mockReset();
    sessionStorage.clear();
  });

  it("lists the codes sent, who sent them, and never a code", async () => {
    vi.mocked(adminCandidateOtpsClient.getOverview).mockResolvedValue(overview());
    await renderCard();

    expect(await screen.findByText("Expired")).toBeInTheDocument();
    expect(screen.getByText("Used")).toBeInTheDocument();
    expect(screen.getByText(/Requested in the app · Wrong tries: 2/)).toBeInTheDocument();
    expect(screen.getByText(/Sent by: Adil \(Developer\) · Used:/)).toBeInTheDocument();
    expect(screen.getByText("Sent from: DESCON MPS")).toBeInTheDocument();
    expect(screen.queryByText("New code")).not.toBeInTheDocument();
  });

  it("preselects the candidate's language, sends a new code and shows it once", async () => {
    vi.mocked(adminCandidateOtpsClient.getOverview).mockResolvedValue(overview());
    vi.mocked(adminCandidateOtpsClient.send).mockResolvedValue(SENT);
    await renderCard();

    expect(await screen.findByRole("radio", { name: "Urdu" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "English" }));
    fireEvent.click(screen.getByRole("button", { name: "Send new OTP" }));

    await waitFor(() => expect(adminCandidateOtpsClient.send).toHaveBeenCalledWith("candidate-1", "en"));
    expect(await screen.findByText("482731")).toBeInTheDocument();
    expect(screen.getByText("The SMS was sent to the candidate.")).toBeInTheDocument();
    expect(screen.getByText("This code is shown only now. It is not saved and will not be shown again.")).toBeInTheDocument();
    expect(adminCandidateOtpsClient.send).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(adminCandidateOtpsClient.getOverview).toHaveBeenCalledTimes(2));
  });

  it("still shows the code when the SMS failed, telling the developer to read it out", async () => {
    vi.mocked(adminCandidateOtpsClient.getOverview).mockResolvedValue(overview());
    vi.mocked(adminCandidateOtpsClient.send).mockResolvedValue({ ...SENT, smsSent: false, smsErrorCode: "invalid_recipient" });
    await renderCard();

    fireEvent.click(await screen.findByRole("button", { name: "Send new OTP" }));

    expect(await screen.findByText("482731")).toBeInTheDocument();
    expect(screen.getByText("The SMS could not be sent. Read the code out to the candidate.")).toBeInTheDocument();
  });

  it("shows the server's reason when a code cannot be sent", async () => {
    vi.mocked(adminCandidateOtpsClient.getOverview).mockResolvedValue(overview({ otps: [] }));
    vi.mocked(adminCandidateOtpsClient.send).mockRejectedValue({ code: "VALIDATION_FAILED", message: "This candidate is inactive, so they cannot sign in." });
    await renderCard();

    expect(await screen.findByText("No OTP sent to this candidate yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send new OTP" }));

    expect(await screen.findByText("This candidate is inactive, so they cannot sign in.")).toBeInTheDocument();
    expect(screen.queryByText("New code")).not.toBeInTheDocument();
  });

  it("offers a retry when the codes cannot be loaded", async () => {
    vi.mocked(adminCandidateOtpsClient.getOverview).mockRejectedValue({ code: "SERVER_ERROR" });
    await renderCard();

    expect(await screen.findByText("Could not load the OTPs.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
