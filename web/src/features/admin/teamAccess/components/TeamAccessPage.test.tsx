import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../../../contexts/LanguageContext";
import { adminTeamAccessClient, type TeamMemberAccess } from "../../../../lib/admin-team-access-client";
import { TeamAccessPage } from "./TeamAccessPage";

vi.mock("../../../../lib/admin-team-access-client", () => ({
  adminTeamAccessClient: { listMembers: vi.fn(), getAccess: vi.fn(), updateAccess: vi.fn() },
}));

const member = {
  id: "member-1",
  name: "Hina Rauf",
  email: "hina@descon.local",
  role: "executive",
  staffState: "active",
  active: true,
  scopeKind: "campaigns" as const,
  countries: [],
  campaigns: [{ id: "campaign-old", code: "OM-1", name: "Oman October" }],
};

function access(overrides: Partial<TeamMemberAccess> = {}): TeamMemberAccess {
  return {
    member,
    editable: true,
    scopeKind: { own: null, tier: "campaigns", editable: false },
    modules: [
      { code: "documents", name: "Documents", allowedLevels: ["read", "write", "manage"], tierLevel: "write", level: "write", source: "tier", editable: true },
      {
        code: "payments",
        name: "Payments",
        allowedLevels: ["read", "write", "manage"],
        tierLevel: "none",
        level: "read",
        source: "personal",
        setBy: { id: "super-1", role: "super_user", name: "Sara" },
        setAt: "2026-12-10T09:30:00Z",
        editable: true,
      },
      { code: "audit_log", name: "Audit log", allowedLevels: ["read"], tierLevel: "none", level: "none", source: "tier", editable: false },
    ],
    countryOptions: [],
    campaignOptions: [{ id: "campaign-qa", code: "QA-1", name: "Qatar November" }],
    ...overrides,
  };
}

function renderPage(initialEntry = "/admin/team-access?member=member-1") {
  vi.mocked(adminTeamAccessClient.listMembers).mockResolvedValue({
    items: [member],
    pagination: { page: 1, perPage: 20, totalCount: 1, totalPages: 1 },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <TeamAccessPage />
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

describe("TeamAccessPage", () => {
  afterEach(() => {
    vi.mocked(adminTeamAccessClient.listMembers).mockReset();
    vi.mocked(adminTeamAccessClient.getAccess).mockReset();
    vi.mocked(adminTeamAccessClient.updateAccess).mockReset();
    localStorage.clear();
  });

  it("lists the team and asks to pick someone", async () => {
    renderPage("/admin/team-access");

    expect(await screen.findByText("Hina Rauf")).toBeInTheDocument();
    expect(screen.getByText("Oman October")).toBeInTheDocument();
    expect(screen.getByText("Pick someone from the list to see and change their access.")).toBeInTheDocument();
  });

  it("shows where each level comes from, and locks modules the viewer cannot give", async () => {
    vi.mocked(adminTeamAccessClient.getAccess).mockResolvedValue(access());
    renderPage();

    const payments = await screen.findByRole("combobox", { name: "Payments" });
    expect(payments).toHaveValue("read");
    expect(screen.getByText(/Set by Sara/)).toBeInTheDocument();
    expect(within(payments.closest("li")!).getByText("Custom")).toBeInTheDocument();
    expect(within(screen.getByRole("combobox", { name: "Documents" }).closest("li")!).queryByText("Custom")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Documents" })).toHaveValue("");
    const documentsOptions = within(screen.getByRole("combobox", { name: "Documents" })).getAllByRole("option").map((option) => option.textContent);
    expect(documentsOptions).toEqual(["Edit", "No access", "View", "Manage (can give to others)"]);
    expect(screen.getByText("Sees only candidates in the campaigns ticked below.")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Audit log" })).toBeDisabled();
    expect(screen.getByText(/Also covers \(given by someone else\):/)).toHaveTextContent("Oman October");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("saves only what changed", async () => {
    vi.mocked(adminTeamAccessClient.getAccess).mockResolvedValue(access());
    vi.mocked(adminTeamAccessClient.updateAccess).mockResolvedValue(access());
    renderPage();

    fireEvent.change(await screen.findByRole("combobox", { name: "Documents" }), { target: { value: "none" } });
    fireEvent.click(screen.getByRole("button", { name: "Campaigns" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Qatar November (QA-1)" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminTeamAccessClient.updateAccess).toHaveBeenCalledWith("member-1", {
        levels: { documents: "none" },
        campaignIds: ["campaign-qa"],
      })
    );
  });

  it("lists campaigns in a searchable dropdown, in the order given (newest first)", async () => {
    vi.mocked(adminTeamAccessClient.getAccess).mockResolvedValue(
      access({
        campaignOptions: [
          { id: "campaign-new", code: "SA-2", name: "Saudi December" },
          { id: "campaign-qa", code: "QA-1", name: "Qatar November" },
        ],
      }),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Campaigns" }));
    const list = screen.getByRole("group", { name: "Campaigns" });
    expect(within(list).getAllByRole("checkbox").map((box) => box.closest("label")?.textContent)).toEqual([
      "Saudi December (SA-2)",
      "Qatar November (QA-1)",
    ]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search campaigns" }), { target: { value: "qatar" } });
    expect(within(list).getAllByRole("checkbox")).toHaveLength(1);
  });

  it("puts every level set for the person back to the role default", async () => {
    vi.mocked(adminTeamAccessClient.getAccess).mockResolvedValue(access());
    vi.mocked(adminTeamAccessClient.updateAccess).mockResolvedValue(access());
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Reset to role defaults" }));
    expect(screen.getByRole("combobox", { name: "Payments" })).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(adminTeamAccessClient.updateAccess).toHaveBeenCalledWith("member-1", { levels: { payments: null } }));
  });

  it("shows the server's reason when a change is refused", async () => {
    vi.mocked(adminTeamAccessClient.getAccess).mockResolvedValue(access());
    vi.mocked(adminTeamAccessClient.updateAccess).mockRejectedValue({
      code: "FORBIDDEN",
      message: "You can only change a module you manage yourself.",
    });
    renderPage();

    fireEvent.change(await screen.findByRole("combobox", { name: "Payments" }), { target: { value: "write" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("You can only change a module you manage yourself.")).toBeInTheDocument();
  });

  it("is view only when the viewer may not change anything", async () => {
    vi.mocked(adminTeamAccessClient.getAccess).mockResolvedValue(access({ editable: false }));
    renderPage();

    expect(await screen.findByText("View only")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Campaigns" })).toBeDisabled();
  });

  it("shows the new scope type's choices at once and saves them with it", async () => {
    vi.mocked(adminTeamAccessClient.getAccess).mockResolvedValue(
      access({
        scopeKind: { own: null, tier: "campaigns", editable: true },
        countryOptions: [{ code: "sa", name: "Saudi Arabia" }, { code: "qa", name: "Qatar" }],
      }),
    );
    vi.mocked(adminTeamAccessClient.updateAccess).mockResolvedValue(access());
    renderPage();

    const picker = await screen.findByRole("combobox", { name: "Scope type" });
    expect(picker).toHaveValue("");
    expect(within(picker).getAllByRole("option").map((option) => option.textContent)).toEqual(["Chosen campaigns", "All countries", "Chosen countries"]);
    fireEvent.click(screen.getByRole("button", { name: "Campaigns" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Qatar November (QA-1)" }));
    fireEvent.change(picker, { target: { value: "countries" } });

    expect(screen.getByText("Sees only candidates in the countries ticked below.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Campaigns" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Countries" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Saudi Arabia" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminTeamAccessClient.updateAccess).toHaveBeenCalledWith("member-1", { scopeKind: "countries", countryCodes: ["sa"] }),
    );
  });

  it("hides the choices when the scope type is set to all countries", async () => {
    vi.mocked(adminTeamAccessClient.getAccess).mockResolvedValue(access({ scopeKind: { own: null, tier: "campaigns", editable: true } }));
    vi.mocked(adminTeamAccessClient.updateAccess).mockResolvedValue(access());
    renderPage();

    const picker = await screen.findByRole("combobox", { name: "Scope type" });
    expect(screen.getByRole("button", { name: "Campaigns" })).toBeInTheDocument();
    fireEvent.change(picker, { target: { value: "all" } });

    expect(screen.queryByRole("button", { name: "Campaigns" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(adminTeamAccessClient.updateAccess).toHaveBeenCalledWith("member-1", { scopeKind: "all" }));
  });

  it("offers the scope type only to a developer", async () => {
    vi.mocked(adminTeamAccessClient.getAccess).mockResolvedValue(access());
    renderPage();

    await screen.findByRole("combobox", { name: "Payments" });
    expect(screen.queryByRole("combobox", { name: "Scope type" })).not.toBeInTheDocument();
  });

  it("explains a member outside the team", async () => {
    vi.mocked(adminTeamAccessClient.getAccess).mockRejectedValue({ code: "NOT_FOUND" });
    renderPage();

    expect(await screen.findByText("This person is not in your team.")).toBeInTheDocument();
  });

  it("shows Urdu labels", async () => {
    localStorage.setItem("descon.language", "ur");
    vi.mocked(adminTeamAccessClient.getAccess).mockResolvedValue(access());
    renderPage();

    expect(await screen.findByRole("heading", { name: "ٹیم کی رسائی" })).toBeInTheDocument();
    expect(within(await screen.findByRole("combobox", { name: "Payments" })).getByRole("option", { name: "دیکھیں" })).toBeInTheDocument();
  });
});
