import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createMockStaffAuthClient,
  MOCK_STAFF_ACCOUNTS,
  MOCK_STAFF_PASSWORD,
} from "../../../../../shared/auth/staffAuthClient";
import { LanguageProvider } from "../../../contexts/LanguageContext";
import { StaffAuthProvider } from "../../../contexts/StaffAuthContext";
import AdminAuditLogPage from "./page";
import { adminAuditEventsClient } from "../../../lib/admin-audit-events-client";

vi.mock("../../../lib/admin-audit-events-client", () => ({
  adminAuditEventsClient: {
    listAuditEvents: vi.fn(),
  },
}));

// The audit log is developer-only: only the `developer` mock account carries
// view_audit_events (see shared/auth/staffAuthClient.ts).
const DEVELOPER = MOCK_STAFF_ACCOUNTS.find((account) => account.role === "developer");
const HR = MOCK_STAFF_ACCOUNTS.find((account) => account.email === "hr@descon.com" && !account.locked && !account.suspended);

async function signInAs(account) {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  await client.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });
  return client;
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
              <Route path="/admin/audit-log" element={<AdminAuditLogPage />} />
            </Routes>
          </StaffAuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe("AdminAuditLogPage", () => {
  afterEach(() => {
    vi.mocked(adminAuditEventsClient.listAuditEvents).mockReset();
    sessionStorage.clear();
  });

  it("allows a developer (view_audit_events) to reach the audit log", async () => {
    adminAuditEventsClient.listAuditEvents.mockResolvedValue({
      items: [],
      pagination: { page: 1, perPage: 20, totalCount: 0, totalPages: 0 },
      appliedFilters: {},
      summary: [],
    });
    const client = await signInAs(DEVELOPER);
    renderAt("/admin/audit-log", client);

    expect(await screen.findByRole("heading", { name: "Audit log" })).toBeInTheDocument();
  });

  it("shows who did it by name and role, the candidate, and each changed field's old and new value", async () => {
    adminAuditEventsClient.listAuditEvents.mockResolvedValue({
      items: [
        {
          id: 7,
          actor: { id: "staff-1", role: "super_user", name: "Asad Khan" },
          actionCode: "candidate_updated",
          entityType: "Candidate",
          entityId: 3,
          candidateId: "cand-1",
          candidateName: "Muhammad Ali",
          occurredAt: "2026-12-01T09:00:00Z",
          metadata: {
            changed_fields: ["full_name", "cnic"],
            changes: { full_name: ["Ali", "Muhammad Ali"], cnic: ["*********5671", "*********5679"] },
          },
        },
      ],
      pagination: { page: 1, perPage: 20, totalCount: 1, totalPages: 1 },
      appliedFilters: {},
      summary: [],
    });
    const client = await signInAs(DEVELOPER);
    renderAt("/admin/audit-log", client);

    expect((await screen.findAllByText("Asad Khan (Super User)")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Muhammad Ali").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Changed (old → new)").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Ali").length).toBeGreaterThan(0);
    expect(screen.getAllByText("*********5679").length).toBeGreaterThan(0);
  });

  it("shows the real, backend-computed top entity types, not a page-scoped approximation", async () => {
    adminAuditEventsClient.listAuditEvents.mockResolvedValue({
      items: [],
      pagination: { page: 1, perPage: 20, totalCount: 45, totalPages: 3 },
      appliedFilters: {},
      summary: [
        { code: "CandidateDocument", count: 22 },
        { code: "Payment", count: 8 },
      ],
    });
    const client = await signInAs(DEVELOPER);
    renderAt("/admin/audit-log", client);

    expect(await screen.findByText("Top entity types")).toBeInTheDocument();
    expect(screen.getByText("45")).toBeInTheDocument();
    expect(screen.getByText("22")).toBeInTheDocument();
    expect(screen.getByText("CandidateDocument")).toBeInTheDocument();
  });

  it("omits the top-entity-types card when the backend returns no summary", async () => {
    adminAuditEventsClient.listAuditEvents.mockResolvedValue({
      items: [],
      pagination: { page: 1, perPage: 20, totalCount: 0, totalPages: 0 },
      appliedFilters: {},
      summary: [],
    });
    const client = await signInAs(DEVELOPER);
    renderAt("/admin/audit-log", client);

    await screen.findByRole("heading", { name: "Audit log" });
    expect(screen.queryByText("Top entity types")).not.toBeInTheDocument();
  });

  it("shows the audit log's own forbidden state for a staff member lacking view_audit_events -- no route guard", async () => {
    adminAuditEventsClient.listAuditEvents.mockRejectedValue({ code: "FORBIDDEN" });
    const client = await signInAs(HR);
    renderAt("/admin/audit-log", client);

    expect(await screen.findByText("Access restricted")).toBeInTheDocument();
  });

  it("sends an unauthenticated visitor to staff login", async () => {
    const client = createMockStaffAuthClient({ delayMs: 0 });
    renderAt("/admin/audit-log", client);

    await waitFor(() => expect(screen.getByText("Login stub")).toBeInTheDocument());
  });
});
