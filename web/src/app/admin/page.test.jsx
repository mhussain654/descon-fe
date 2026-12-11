import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockStaffAuthClient, MOCK_STAFF_ACCOUNTS, MOCK_STAFF_PASSWORD } from "../../../../shared/auth/staffAuthClient";
import { LanguageProvider } from "../../contexts/LanguageContext";
import { StaffAuthProvider } from "../../contexts/StaffAuthContext";
import { StaffShell } from "../components/staff-shell";
import AdminCandidateListPage from "./page";
import { adminCandidateClient } from "../../lib/admin-candidates-client";
import { triggerBlobDownload } from "../../features/admin/reports/triggerBlobDownload";

vi.mock("../../features/admin/reports/triggerBlobDownload", () => ({ triggerBlobDownload: vi.fn() }));

vi.mock("../../lib/admin-candidates-client", () => ({
  adminCandidateClient: {
    getCandidate: vi.fn(),
    listCandidates: vi.fn(),
    exportCandidates: vi.fn(),
    createCandidate: vi.fn(),
    updateCandidate: vi.fn(),
    getCountries: vi.fn(() => Promise.resolve([])),
    getProjects: vi.fn(() => Promise.resolve([])),
    getCrafts: vi.fn(() => Promise.resolve([])),
  },
}));

const HR = MOCK_STAFF_ACCOUNTS.find((a) => a.email === "hr@descon.com" && !a.locked && !a.suspended);
const FINANCE = MOCK_STAFF_ACCOUNTS.find((a) => a.email === "finance@descon.com");
const ADMIN = MOCK_STAFF_ACCOUNTS.find((a) => a.email === "admin@descon.com");

async function signInAs(account) {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  await client.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });
  return client;
}

function candidate(overrides = {}) {
  return {
    id: "candidate-1",
    fullName: "Ahmed Ali",
    cnic: "42101-1234567-1",
    mobileNumber: "+923001234567",
    passportNumber: null,
    nextOfKin: { name: null, relationship: null, mobileNumber: null, cnic: null },
    preferredLocale: "en",
    candidateStatus: "documents_pending",
    active: true,
    createdAt: "2026-08-20T10:00:00Z",
    updatedAt: "2026-08-20T10:00:00Z",
    assignment: {
      id: "assignment-1",
      registrationNumber: "DES-000123",
      country: { code: "qatar", name: "Qatar" },
      project: { code: "qatar_infrastructure", name: "Qatar Infrastructure" },
      craft: { code: "electrician", name: "Electrician" },
      currentWorkflowStage: { code: "documents_pending", name: "Documents Pending" },
      createdAt: "2026-08-20T10:00:00Z",
      campaign: { id: "campaign-1", code: "2026-11-26-QATAR", name: "2026-11-26 Qatar", kind: "regular" },
    },
    ...overrides,
  };
}

function listResult(items, pagination = { page: 1, perPage: 20, totalCount: items.length, totalPages: 1 }, appliedFilters = {}, summary = []) {
  return { items, pagination, appliedFilters, summary };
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
              <Route path="/admin" element={<AdminCandidateListPage />} />
              <Route
                path="/admin/candidates/new"
                element={
                  <StaffShell>
                    <p>New candidate stub</p>
                  </StaffShell>
                }
              />
              <Route
                path="/admin/candidates/:id"
                element={
                  <StaffShell>
                    <p>Candidate detail stub</p>
                  </StaffShell>
                }
              />
            </Routes>
          </StaffAuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe("AdminCandidateListPage", () => {
  afterEach(() => {
    vi.mocked(adminCandidateClient.listCandidates).mockReset();
    vi.mocked(adminCandidateClient.exportCandidates).mockReset();
    vi.mocked(triggerBlobDownload).mockReset();
    vi.mocked(adminCandidateClient.getCountries).mockReset().mockResolvedValue([]);
    vi.mocked(adminCandidateClient.getProjects).mockReset().mockResolvedValue([]);
    vi.mocked(adminCandidateClient.getCrafts).mockReset().mockResolvedValue([]);
    sessionStorage.clear();
    localStorage.clear();
  });

  it("sends an unauthenticated visitor to staff login", async () => {
    const client = createMockStaffAuthClient({ delayMs: 0 });
    renderAt("/admin", client);

    await waitFor(() => expect(screen.getByText("Login stub")).toBeInTheDocument());
  });

  it("shows the Add Candidate action for a staff member with manage_candidates", async () => {
    adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()]));
    const client = await signInAs(HR);
    renderAt("/admin", client);

    expect(await screen.findByText("Ahmed Ali")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "+ Add Candidate" })).toBeInTheDocument();
  });

  it("omits the Add Candidate action for a staff member with only view_candidates", async () => {
    adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()]));
    const client = await signInAs(FINANCE);
    renderAt("/admin", client);

    expect(await screen.findByText("Ahmed Ali")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "+ Add Candidate" })).not.toBeInTheDocument();
  });

  it("shows a forbidden state for a staff member lacking view_candidates/manage_candidates -- no route guard, the query's own 403 handles it", async () => {
    adminCandidateClient.listCandidates.mockRejectedValue({ code: "FORBIDDEN", message: "You do not have access." });
    const client = await signInAs(ADMIN);
    renderAt("/admin", client);

    expect(await screen.findByText("Access restricted")).toBeInTheDocument();
  });

  describe("list states", () => {
    it("shows a loading state before the list resolves", async () => {
      adminCandidateClient.listCandidates.mockImplementation(() => new Promise(() => {}));
      const client = await signInAs(HR);
      renderAt("/admin", client);

      await waitFor(() => expect(screen.getByText("Loading…")).toBeInTheDocument());
    });

    it("shows the empty state when there are no candidates and no active filters", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      const client = await signInAs(HR);
      renderAt("/admin", client);

      expect(await screen.findByText("No candidates yet")).toBeInTheDocument();
    });

    it("shows the empty-filtered state when filters are active and nothing matches", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      const client = await signInAs(HR);
      renderAt("/admin?search=nonexistent", client);

      expect(await screen.findByText("No candidates match these filters")).toBeInTheDocument();
    });

    it("renders candidate rows with CNIC, mobile, reference, country, project, craft, stage and created date", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()]));
      const client = await signInAs(HR);
      renderAt("/admin", client);

      expect(await screen.findByText("Ahmed Ali")).toBeInTheDocument();
      expect(screen.getByText("42101-1234567-1")).toBeInTheDocument();
      expect(screen.getByText("+923001234567")).toBeInTheDocument();
      expect(screen.getByText("DES-000123")).toBeInTheDocument();
      expect(screen.getByText("2026-11-26-QATAR")).toBeInTheDocument();
      // Craft has its own column; the assignment cell shows the country under the project.
      expect(screen.getByRole("columnheader", { name: "Craft" })).toBeInTheDocument();
      expect(screen.getByRole("cell", { name: "Electrician" })).toBeInTheDocument();
      expect(screen.getByText("Qatar")).toBeInTheDocument();
      // The phone-only summary under the name carries the registration number, country and craft.
      expect(screen.getByText(/^\S+ · Qatar · Electrician$/)).toBeInTheDocument();
      expect(screen.getByText("Qatar Infrastructure")).toBeInTheDocument();
      // "Documents Pending" appears twice: once as the row's own stage
      // badge, once as an option in the status filter select.
      expect(screen.getAllByText("Documents Pending").length).toBeGreaterThan(0);
    });

    it("shows the real, zero-filled per-stage pipeline breakdown from the backend", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(
        listResult([candidate()], undefined, {}, [
          { code: "registered", count: 12 },
          { code: "documents_pending", count: 5 },
          { code: "mobilized", count: 0 },
        ])
      );
      const client = await signInAs(HR);
      renderAt("/admin", client);

      expect(await screen.findByText("Pipeline breakdown")).toBeInTheDocument();
      expect(screen.getByText("12")).toBeInTheDocument();
    });

    it("filters from a stage shortcut and resets pagination", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()], undefined, {}, [
        { code: "registered", count: 12 }, { code: "medical_pending", count: 3 },
      ]));
      renderAt("/admin?page=2", await signInAs(HR));
      const shortcut = await screen.findByRole("button", { name: /Medical pending.*3/ });
      fireEvent.click(shortcut);
      await waitFor(() => expect(adminCandidateClient.listCandidates).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: "medical_pending" }), undefined, expect.objectContaining({ number: 1 }),
      ));
      expect(shortcut).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(shortcut);
      await waitFor(() => expect(adminCandidateClient.listCandidates).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: undefined }), undefined, expect.objectContaining({ number: 1 }),
      ));
    });

    it("switches views by keyboard and opens a stage's candidates from the graph", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()], undefined, {}, [
        { code: "registered", count: 12 }, { code: "medical_pending", count: 3 },
      ]));
      renderAt("/admin?search=Ahmed", await signInAs(HR));
      await screen.findByText("Ahmed Ali");
      const listTab = screen.getByRole("tab", { name: "List view" });
      const graphTab = screen.getByRole("tab", { name: "Graphical view" });
      fireEvent.keyDown(listTab, { key: "ArrowRight" });
      expect(graphTab).toHaveFocus();
      expect(graphTab).toHaveAttribute("aria-selected", "true");
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Search" })).toHaveValue("Ahmed");
      fireEvent.click(screen.getByRole("button", { name: /Medical pending.*3/ }));
      await waitFor(() => expect(adminCandidateClient.listCandidates).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "Ahmed", status: "medical_pending" }), undefined, expect.objectContaining({ number: 1 }),
      ));
      expect(listTab).toHaveAttribute("aria-selected", "true");
      expect(screen.getByRole("table")).toBeInTheDocument();
    });

    it("shows the four largest stages in one row and keeps the rest under All stages", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()], undefined, {}, [
        { code: "registered", count: 12 }, { code: "medical_pending", count: 3 }, { code: "fee_pending", count: 5 },
        { code: "visa_pending", count: 4 }, { code: "verified", count: 1 },
      ]));
      renderAt("/admin", await signInAs(HR));
      await screen.findByText("Ahmed Ali");

      const allStages = screen.getByText("All stages").closest("details");
      expect(allStages).not.toHaveAttribute("open");
      expect(allStages).toContainElement(screen.getByRole("button", { name: /Verified.*1/, hidden: true }));
      expect(allStages).not.toContainElement(screen.getByRole("button", { name: /Medical pending.*3/ }));
    });

    it("shows the view toggle with the result count above the table", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()], { page: 1, perPage: 20, totalCount: 45, totalPages: 3 }));
      renderAt("/admin", await signInAs(HR));
      await screen.findByText("Ahmed Ali");

      const toggle = screen.getByRole("tablist", { name: "Candidate views" });
      expect(screen.getByText("45")).toBeInTheDocument();
      expect(toggle.compareDocumentPosition(screen.getByRole("table")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows an empty graphical view when no stage counts are available", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()]));
      renderAt("/admin", await signInAs(HR));
      await screen.findByText("Ahmed Ali");
      fireEvent.click(screen.getByRole("tab", { name: "Graphical view" }));
      expect(screen.getByText("No stage counts available")).toBeInTheDocument();
    });

    it("omits the pipeline breakdown card when the backend returns no summary", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()]));
      const client = await signInAs(HR);
      renderAt("/admin", client);

      await screen.findByText("Ahmed Ali");
      expect(screen.queryByText("Pipeline breakdown")).not.toBeInTheDocument();
    });

    it("links each row to its candidate detail page", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()]));
      const client = await signInAs(HR);
      renderAt("/admin", client);

      const link = await screen.findByRole("link", { name: /Ahmed Ali/ });
      expect(link).toHaveAttribute("href", "/admin/candidates/candidate-1");
    });

    it("shows a null assignment as not-available, never a fabricated placeholder", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate({ assignment: null })]));
      const client = await signInAs(HR);
      renderAt("/admin", client);

      await screen.findByText("Ahmed Ali");
      expect(screen.getAllByText("N/A").length).toBeGreaterThan(0);
    });

    it("shows an offline state with retry", async () => {
      adminCandidateClient.listCandidates.mockRejectedValue({ code: "OFFLINE" });
      const client = await signInAs(HR);
      renderAt("/admin", client);

      expect(await screen.findByText("You are offline")).toBeInTheDocument();
    });

    it("shows a generic error with retry for a server error", async () => {
      adminCandidateClient.listCandidates.mockRejectedValue({ code: "SERVER_ERROR" });
      const client = await signInAs(HR);
      renderAt("/admin", client);

      expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
      const retryButton = screen.getByRole("button", { name: "Retry" });
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()]));
      fireEvent.click(retryButton);
      expect(await screen.findByText("Ahmed Ali")).toBeInTheDocument();
    });

    it("ends the session on a confirmed-expired staff session", async () => {
      adminCandidateClient.listCandidates.mockRejectedValue({ code: "SESSION_EXPIRED" });
      const client = await signInAs(HR);
      renderAt("/admin", client);

      await waitFor(() => expect(screen.getByText("Login stub")).toBeInTheDocument());
    });
  });

  describe("search, filters, sort and URL state", () => {
    it("debounces the search input before requesting", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      const client = await signInAs(HR);
      renderAt("/admin", client);

      const input = await screen.findByLabelText("Search");
      const callsBefore = adminCandidateClient.listCandidates.mock.calls.length;
      fireEvent.change(input, { target: { value: "Jane" } });

      expect(adminCandidateClient.listCandidates.mock.calls.length).toBe(callsBefore);

      await act(() => vi.advanceTimersByTimeAsync(500));
      await waitFor(() => {
        const [filters] = adminCandidateClient.listCandidates.mock.calls.at(-1);
        expect(filters.search).toBe("Jane");
      });
      vi.useRealTimers();
    });

    it("preserves search, status, sort, country, project and craft filters from the URL on load", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      const client = await signInAs(HR);
      renderAt("/admin?search=Jane&status=fee_pending&sort=full_name&country=qatar&project=qatar_infrastructure&craft=electrician", client);

      await waitFor(() => {
        const [filters, sort] = adminCandidateClient.listCandidates.mock.calls.at(-1);
        expect(filters).toEqual({
          search: "Jane",
          status: "fee_pending",
          countryCode: "qatar",
          projectCode: "qatar_infrastructure",
          craftCode: "electrician",
        });
        expect(sort).toBe("full_name");
      });
      expect(screen.getByLabelText("Search")).toHaveValue("Jane");
    });

    it("changing the status filter updates the request and the URL", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      const client = await signInAs(HR);
      renderAt("/admin", client);

      const statusSelect = await screen.findByLabelText("Status");
      fireEvent.change(statusSelect, { target: { value: "verified" } });

      await waitFor(() => {
        const [filters] = adminCandidateClient.listCandidates.mock.calls.at(-1);
        expect(filters.status).toBe("verified");
      });
    });

    it("changing the sort order updates the request", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      const client = await signInAs(HR);
      renderAt("/admin", client);

      const sortSelect = await screen.findByLabelText("Sort by");
      fireEvent.change(sortSelect, { target: { value: "-registration_number" } });

      await waitFor(() => {
        const [, sort] = adminCandidateClient.listCandidates.mock.calls.at(-1);
        expect(sort).toBe("-registration_number");
      });
    });

    it("resets the page to 1 when a filter changes", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([], { page: 2, perPage: 20, totalCount: 45, totalPages: 3 }));
      const client = await signInAs(HR);
      renderAt("/admin?page=2", client);

      const statusSelect = await screen.findByLabelText("Status");
      fireEvent.change(statusSelect, { target: { value: "verified" } });

      await waitFor(() => {
        const [, , page] = adminCandidateClient.listCandidates.mock.calls.at(-1);
        expect(page.number).toBe(1);
      });
    });

    it('shows "Clear filters" only when filters/sort are active, and clears them on click', async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      const client = await signInAs(HR);
      renderAt("/admin?search=Jane", client);

      const clearButton = await screen.findByText("Clear filters");
      fireEvent.click(clearButton);

      await waitFor(() => expect(screen.getByLabelText("Search")).toHaveValue(""));
      expect(screen.queryByText("Clear filters")).not.toBeInTheDocument();
    });

    it("shows Sort by in the header and keeps boarding pass under Advanced filters", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      renderAt("/admin", await signInAs(HR));

      const toggle = await screen.findByRole("button", { name: "Advanced filters" });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByRole("combobox", { name: "Sort by" })).toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "Boarding pass" })).not.toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Status" })).toBeVisible();
      expect(screen.getByRole("group", { name: "Registration date" })).toBeInTheDocument();
      expect(screen.getByLabelText("Registered from")).toBeInTheDocument();

      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("combobox", { name: "Boarding pass" })).toBeVisible();
    });

    it("filters by a file number or range under Advanced filters, and holds back an invalid one", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      renderAt("/admin", await signInAs(HR));

      fireEvent.click(await screen.findByRole("button", { name: "Advanced filters" }));
      const input = screen.getByLabelText("File number");

      fireEvent.change(input, { target: { value: "9000a" } });
      expect(await screen.findByText("Enter a number such as 900005, or a range such as 900001-900050.")).toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(adminCandidateClient.listCandidates.mock.calls.at(-1)[0].registrationNumber).toBeUndefined();

      fireEvent.change(input, { target: { value: "900001-900050" } });
      await waitFor(() => expect(adminCandidateClient.listCandidates.mock.calls.at(-1)[0].registrationNumber).toBe("900001-900050"));
      expect(screen.queryByText("Enter a number such as 900005, or a range such as 900001-900050.")).not.toBeInTheDocument();
    });

    it("keeps a file number from the URL and opens Advanced filters for it", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      renderAt("/admin?file_number=900005", await signInAs(HR));

      expect(await screen.findByRole("button", { name: "Advanced filters" })).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByLabelText("File number")).toHaveValue("900005");
      expect(adminCandidateClient.listCandidates.mock.calls.at(-1)[0].registrationNumber).toBe("900005");
    });

    it("filters by SMS sender under Advanced filters", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      renderAt("/admin", await signInAs(HR));

      fireEvent.click(await screen.findByRole("button", { name: "Advanced filters" }));
      const select = screen.getByRole("combobox", { name: "SMS sender" });
      expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual([
        "All senders",
        "DESCON MPS (brand name)",
        "Short code",
      ]);

      fireEvent.change(select, { target: { value: "short_code" } });
      await waitFor(() => expect(adminCandidateClient.listCandidates.mock.calls.at(-1)[0].smsSender).toBe("short_code"));
    });

    it("filters by craft under Advanced filters, and opens them for a craft in the URL", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      adminCandidateClient.getCrafts.mockResolvedValue([{ code: "mason", name: "Mason" }, { code: "welder", name: "Welder" }]);
      const { unmount } = renderAt("/admin", await signInAs(HR));

      const toggle = await screen.findByRole("button", { name: "Advanced filters" });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(toggle);
      const select = screen.getByRole("combobox", { name: "Craft" });
      await waitFor(() => expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual(["All crafts", "Mason", "Welder"]));
      fireEvent.change(select, { target: { value: "welder" } });
      await waitFor(() => expect(adminCandidateClient.listCandidates.mock.calls.at(-1)[0].craftCode).toBe("welder"));
      unmount();

      renderAt("/admin?craft=mason", await signInAs(HR));
      expect(await screen.findByRole("button", { name: "Advanced filters" })).toHaveAttribute("aria-expanded", "true");
      await waitFor(() => expect(screen.getByRole("combobox", { name: "Craft" })).toHaveValue("mason"));
    });

    it("keeps an SMS sender from the URL, opens Advanced filters for it, and ignores an unknown one", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      const { unmount } = renderAt("/admin?sms_sender=short_code", await signInAs(HR));

      expect(await screen.findByRole("button", { name: "Advanced filters" })).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("combobox", { name: "SMS sender" })).toHaveValue("short_code");
      expect(adminCandidateClient.listCandidates.mock.calls.at(-1)[0].smsSender).toBe("short_code");
      unmount();

      renderAt("/admin?sms_sender=whatsapp", await signInAs(HR));
      expect(await screen.findByRole("button", { name: "Advanced filters" })).toHaveAttribute("aria-expanded", "false");
      expect(adminCandidateClient.listCandidates.mock.calls.at(-1)[0].smsSender).toBeUndefined();
    });

    it("shows a sort from the URL in the header without opening Advanced filters", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      renderAt("/admin?sort=full_name", await signInAs(HR));

      expect(await screen.findByRole("combobox", { name: "Sort by" })).toHaveValue("full_name");
      expect(screen.getByRole("button", { name: "Advanced filters" })).toHaveAttribute("aria-expanded", "false");
    });

    it("does not show Clear filters with no active search/filters/sort", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      const client = await signInAs(HR);
      renderAt("/admin", client);

      await waitFor(() => expect(adminCandidateClient.listCandidates).toHaveBeenCalled());
      expect(screen.queryByText("Clear filters")).not.toBeInTheDocument();
    });
  });

  describe("CSV export", () => {
    const file = { blob: new Blob(["Name"]), filename: "candidates-2026-12-03.csv" };

    it("downloads with the search, filters and sort on screen", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()]));
      adminCandidateClient.exportCandidates.mockResolvedValue(file);
      renderAt("/admin?search=Ahmed&status=verified&sort=full_name&page=2", await signInAs(HR));
      await screen.findByText("Ahmed Ali");

      fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

      await waitFor(() => expect(triggerBlobDownload).toHaveBeenCalledWith(file.blob, file.filename));
      expect(adminCandidateClient.exportCandidates).toHaveBeenCalledWith(
        expect.objectContaining({ search: "Ahmed", status: "verified" }),
        "full_name",
      );
    });

    it("is disabled when nothing matches", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([]));
      renderAt("/admin?search=nobody", await signInAs(HR));
      await screen.findByText("No candidates match these filters");

      expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
    });

    it("says when the download failed and retries it", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()]));
      adminCandidateClient.exportCandidates.mockRejectedValueOnce({ code: "SERVER_ERROR" }).mockResolvedValue(file);
      renderAt("/admin", await signInAs(HR));
      await screen.findByText("Ahmed Ali");

      fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
      expect(await screen.findByText("The CSV file could not be downloaded.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));

      await waitFor(() => expect(triggerBlobDownload).toHaveBeenCalledTimes(1));
      expect(screen.queryByText("The CSV file could not be downloaded.")).not.toBeInTheDocument();
    });
  });

  describe("pagination", () => {
    it("requests the page reflected in the URL and renders Pagination controls", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()], { page: 2, perPage: 20, totalCount: 45, totalPages: 3 }));
      const client = await signInAs(HR);
      renderAt("/admin?page=2", client);

      await waitFor(() => {
        const [, , page] = adminCandidateClient.listCandidates.mock.calls.at(-1);
        expect(page.number).toBe(2);
      });
      expect(await screen.findByRole("navigation")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "2" })).toHaveAttribute("aria-current", "page");
    });

    it("clicking a page number requests that page and updates the URL (round-trippable via back/forward)", async () => {
      adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()], { page: 1, perPage: 20, totalCount: 45, totalPages: 3 }));
      const client = await signInAs(HR);
      renderAt("/admin", client);

      const pageThreeButton = await screen.findByRole("button", { name: "3" });
      fireEvent.click(pageThreeButton);

      await waitFor(() => {
        const [, , page] = adminCandidateClient.listCandidates.mock.calls.at(-1);
        expect(page.number).toBe(3);
      });
    });
  });

  it("renders in Urdu", async () => {
    adminCandidateClient.listCandidates.mockResolvedValue(listResult([candidate()], undefined, {}, [{ code: "medical_pending", count: 3 }]));
    localStorage.setItem("descon.language", "ur");
    const client = await signInAs(HR);
    renderAt("/admin", client);

    expect(await screen.findByRole("heading", { name: "امیدوار" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /میڈیکل زیر التوا.*3/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "گراف" }));
    expect(screen.getByRole("tab", { name: "گراف" })).toHaveAttribute("aria-selected", "true");
  });
});
