import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createMockStaffAuthClient,
  MOCK_STAFF_ACCOUNTS,
  MOCK_STAFF_PASSWORD,
} from "../../../../../shared/auth/staffAuthClient";
import { LanguageProvider } from "../../../contexts/LanguageContext";
import { StaffAuthProvider } from "../../../contexts/StaffAuthContext";
import AdminAuthenticationPage from "./page";
import { triggerBlobDownload } from "../../../features/admin/reports/triggerBlobDownload";
import { adminAuthenticationLogsClient } from "../../../lib/admin-authentication-logs-client";

vi.mock("../../../lib/admin-authentication-logs-client", () => ({
  adminAuthenticationLogsClient: {
    listCandidates: vi.fn(),
    getCandidate: vi.fn(),
    exportCandidates: vi.fn(),
    listStaff: vi.fn(),
    getStaff: vi.fn(),
  },
}));

vi.mock("../../../features/admin/reports/triggerBlobDownload", () => ({ triggerBlobDownload: vi.fn() }));

// Only the developer mock account carries view_authentication_logs (shared/auth/staffAuthClient.ts).
const DEVELOPER = MOCK_STAFF_ACCOUNTS.find((account) => account.role === "developer");
const ADMIN = MOCK_STAFF_ACCOUNTS.find((account) => account.email === "admin@descon.com");

const frequent = {
  id: "cand-1",
  fullName: "Ali Raza",
  registrationNumber: 900002,
  cnic: "35202-1234567-1",
  active: true,
  storeReviewAccount: false,
  otpCount: 5,
  lastOtpAt: "2026-11-27T08:01:00Z",
  loginCount: 3,
  lastLoginAt: "2026-11-27T08:02:00Z",
  lastSeenAt: "2026-11-28T06:40:00Z",
};

const reviewer = {
  id: "cand-2",
  fullName: "Store Reviewer",
  cnic: "12345-1234567-1",
  active: true,
  storeReviewAccount: true,
  otpCount: 1,
  loginCount: 0,
};

const hrStaff = {
  id: "user-1",
  email: "hr.officer@example.com",
  role: "executive",
  staffState: "active",
  locked: true,
  failedAttempts: 4,
  loginCount: 42,
  lastLoginAt: "2026-11-28T05:15:00Z",
  lastSeenAt: "2026-11-28T08:50:00Z",
};

function result(items, totalPages = 1) {
  return { items, pagination: { page: 1, perPage: 25, totalCount: items.length, totalPages } };
}

async function signInAs(account) {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  await client.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });
  return client;
}

function LocationProbe() {
  const location = useLocation();
  return <p data-testid="location">{location.search}</p>;
}

function renderAt(path, client) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <StaffAuthProvider client={client}>
            <Routes>
              <Route path="/admin/login" element={<p>Login stub</p>} />
              <Route path="/admin/forbidden" element={<p>Forbidden stub</p>} />
              <Route
                path="/admin/authentication"
                element={
                  <>
                    <AdminAuthenticationPage />
                    <LocationProbe />
                  </>
                }
              />
            </Routes>
          </StaffAuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe("AdminAuthenticationPage", () => {
  afterEach(() => {
    Object.values(adminAuthenticationLogsClient).forEach((fn) => vi.mocked(fn).mockReset());
    sessionStorage.clear();
  });

  it("shows each candidate's OTPs sent, sign-ins and last app use, and flags the store review account", async () => {
    adminAuthenticationLogsClient.listCandidates.mockResolvedValue(result([frequent, reviewer]));
    renderAt("/admin/authentication", await signInAs(DEVELOPER));

    expect(await screen.findByRole("heading", { name: "Authentication" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Candidates" })).toHaveAttribute("aria-selected", "true");
    const row = (await screen.findByText("Ali Raza")).closest("tr");
    expect(within(row).getByText("900002 · 35202-1234567-1")).toBeInTheDocument();
    // 06:40 UTC is 11:40 in Pakistan, whatever time zone the browser is in.
    expect(within(row).getByText(/28.*11:40/)).toBeInTheDocument();
    expect(within(row).getByText("5")).toBeInTheDocument();
    expect(within(row).getByText("3")).toBeInTheDocument();
    const reviewerRow = screen.getByText("Store Reviewer").closest("tr");
    expect(within(reviewerRow).getByText("Store review account")).toBeInTheDocument();
    expect(within(reviewerRow).getAllByText("Never")).toHaveLength(2);
    expect(adminAuthenticationLogsClient.listCandidates).toHaveBeenCalledWith({});
  });

  it("filters candidates who never signed in and sorts by most OTPs, keeping both in the URL", async () => {
    adminAuthenticationLogsClient.listCandidates.mockResolvedValue(result([frequent]));
    renderAt("/admin/authentication", await signInAs(DEVELOPER));

    fireEvent.change(await screen.findByLabelText("Sign-in status"), { target: { value: "never_signed_in" } });
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "-otp_count" } });

    await waitFor(() =>
      expect(adminAuthenticationLogsClient.listCandidates).toHaveBeenLastCalledWith({ activity: "never_signed_in", sort: "-otp_count" })
    );
    expect(screen.getByTestId("location")).toHaveTextContent("?activity=never_signed_in&sort=-otp_count");
  });

  it("filters signed-out candidates by the days they last used the app, and exports what is filtered", async () => {
    adminAuthenticationLogsClient.listCandidates.mockResolvedValue(result([frequent]));
    const file = { blob: new Blob(["csv"]), filename: "candidate-sign-ins.csv" };
    adminAuthenticationLogsClient.exportCandidates.mockResolvedValue(file);
    renderAt("/admin/authentication", await signInAs(DEVELOPER));

    fireEvent.change(await screen.findByLabelText("Sign-in status"), { target: { value: "signed_out" } });
    expect(screen.getByRole("option", { name: "Signed in currently" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Last used app from"), { target: { value: "2026-11-27" } });
    fireEvent.change(screen.getByLabelText("Last used app to"), { target: { value: "2026-11-28" } });

    const filters = { activity: "signed_out", lastSeenFrom: "2026-11-27", lastSeenTo: "2026-11-28" };
    await waitFor(() => expect(adminAuthenticationLogsClient.listCandidates).toHaveBeenLastCalledWith(filters));
    expect(screen.getByTestId("location")).toHaveTextContent("?activity=signed_out&used_from=2026-11-27&used_to=2026-11-28");

    await waitFor(() => expect(screen.getByRole("button", { name: "Export CSV" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(triggerBlobDownload).toHaveBeenCalledWith(file.blob, file.filename));
    expect(adminAuthenticationLogsClient.exportCandidates).toHaveBeenCalledWith(filters);

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(screen.getByTestId("location")).toBeEmptyDOMElement());
  });

  it("opens a candidate's sign-ins and OTPs", async () => {
    adminAuthenticationLogsClient.listCandidates.mockResolvedValue(result([frequent]));
    adminAuthenticationLogsClient.getCandidate.mockResolvedValue({
      ...frequent,
      signIns: [{ signedInAt: "2026-11-27T08:02:00Z", lastSeenAt: "2026-11-28T06:40:00Z", ipAddress: "198.51.100.4", userAgent: "okhttp/4" }],
      otps: [
        { sentAt: "2026-11-27T08:01:00Z", status: "used", usedAt: "2026-11-27T08:02:00Z", wrongAttempts: 0 },
        { sentAt: "2026-11-26T08:01:00Z", status: "locked", wrongAttempts: 5 },
      ],
    });
    renderAt("/admin/authentication", await signInAs(DEVELOPER));

    fireEvent.click(await screen.findByRole("button", { name: "View history: Ali Raza" }));

    const dialog = await screen.findByRole("dialog", { name: "Ali Raza" });
    expect(await within(dialog).findByText("198.51.100.4 · okhttp/4")).toBeInTheDocument();
    expect(within(dialog).getByText("Used")).toBeInTheDocument();
    expect(within(dialog).getByText("Locked")).toBeInTheDocument();
    expect(within(dialog).getByText(/Wrong codes entered/)).toHaveTextContent("Wrong codes entered: 5");
    expect(adminAuthenticationLogsClient.getCandidate).toHaveBeenCalledWith("cand-1");
  });

  it("switches to the Staff tab and shows sign-ins, wrong passwords and the account's activity", async () => {
    adminAuthenticationLogsClient.listCandidates.mockResolvedValue(result([frequent]));
    adminAuthenticationLogsClient.listStaff.mockResolvedValue(result([hrStaff]));
    adminAuthenticationLogsClient.getStaff.mockResolvedValue({
      ...hrStaff,
      events: [
        { eventCode: "account_locked_login_rejected", occurredAt: "2026-11-28T06:00:00Z" },
        { eventCode: "login_succeeded", occurredAt: "2026-11-28T05:15:00Z" },
      ],
    });
    renderAt("/admin/authentication", await signInAs(DEVELOPER));

    fireEvent.click(await screen.findByRole("tab", { name: "Staff" }));

    const row = (await screen.findByText("hr.officer@example.com")).closest("tr");
    expect(screen.getByTestId("location")).toHaveTextContent("?tab=staff");
    expect(within(row).getByText("Executive")).toBeInTheDocument();
    expect(within(row).getByText("Locked")).toBeInTheDocument();
    expect(within(row).getByText("42")).toBeInTheDocument();
    expect(within(row).getByText("4")).toBeInTheDocument();

    fireEvent.click(within(row).getByRole("button", { name: "View history: hr.officer@example.com" }));

    const dialog = await screen.findByRole("dialog", { name: "hr.officer@example.com" });
    expect(await within(dialog).findByText("Blocked: account locked")).toBeInTheDocument();
    expect(within(dialog).getByText("Signed in")).toBeInTheDocument();
  });

  it("shows a retryable error when the list fails to load", async () => {
    adminAuthenticationLogsClient.listCandidates.mockRejectedValue({ code: "SERVER_ERROR" });
    renderAt("/admin/authentication", await signInAs(DEVELOPER));

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    adminAuthenticationLogsClient.listCandidates.mockResolvedValue(result([frequent]));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Ali Raza")).toBeInTheDocument();
  });

  it("shows an empty state when nothing matches", async () => {
    adminAuthenticationLogsClient.listCandidates.mockResolvedValue(result([]));
    renderAt("/admin/authentication?q=nobody", await signInAs(DEVELOPER));

    expect(await screen.findByText("No matches")).toBeInTheDocument();
    expect(adminAuthenticationLogsClient.listCandidates).toHaveBeenCalledWith({ search: "nobody" });
  });

  it("sends everyone without view_authentication_logs to the forbidden page", async () => {
    renderAt("/admin/authentication", await signInAs(ADMIN));

    expect(await screen.findByText("Forbidden stub")).toBeInTheDocument();
    expect(adminAuthenticationLogsClient.listCandidates).not.toHaveBeenCalled();
  });

  it("shows the Urdu labels", async () => {
    localStorage.setItem("descon.language", "ur");
    adminAuthenticationLogsClient.listCandidates.mockResolvedValue(result([frequent]));
    renderAt("/admin/authentication", await signInAs(DEVELOPER));

    expect(await screen.findByRole("heading", { name: "لاگ ان ریکارڈ" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "عملہ" })).toBeInTheDocument();
    localStorage.removeItem("descon.language");
  });

  it("links each candidate's name to their page", async () => {
    vi.mocked(adminAuthenticationLogsClient.listCandidates).mockResolvedValue(result([frequent, reviewer]));
    renderAt("/admin/authentication", await signInAs(DEVELOPER));

    expect(await screen.findByRole("link", { name: "Ali Raza" })).toHaveAttribute("href", "/admin/candidates/cand-1");
    expect(screen.getByRole("link", { name: "Store Reviewer" })).toHaveAttribute("href", "/admin/candidates/cand-2");
  });
});
