import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../../../contexts/LanguageContext";
import { adminAccessControlClient, type AccessControlSnapshot } from "../../../../lib/admin-access-control-client";
import { AccessControlPage } from "./AccessControlPage";

vi.mock("../../../../lib/admin-access-control-client", () => ({
  adminAccessControlClient: {
    getSnapshot: vi.fn(),
    createTier: vi.fn(),
    updateTier: vi.fn(),
    updateTierDefaults: vi.fn(),
    updateModule: vi.fn(),
    updateRules: vi.fn(),
  },
}));

const client = vi.mocked(adminAccessControlClient);

function snapshot(overrides: Partial<AccessControlSnapshot> = {}): AccessControlSnapshot {
  return {
    tiers: [
      { code: "developer", name: "Developer", nameEn: null, nameUr: null, rank: 100, scopeKind: "all", active: true, systemDefined: true, locked: true, activeStaffCount: 2 },
      { code: "executive", name: "Executive", nameEn: null, nameUr: null, rank: 40, scopeKind: "campaigns", active: true, systemDefined: true, locked: false, activeStaffCount: 14 },
      { code: "hr", name: "HR", nameEn: null, nameUr: null, rank: 0, scopeKind: "all", active: false, systemDefined: true, locked: false, activeStaffCount: 0 },
    ],
    modules: [
      { code: "documents", name: "Documents", position: 10, allowedLevels: ["read", "write", "manage"], active: true, locked: false },
      { code: "developer_tools", name: "Developer tools", position: 23, allowedLevels: ["manage"], active: true, locked: true },
    ],
    defaults: { developer: { documents: "manage", developer_tools: "manage" }, executive: { documents: "write" }, hr: {} },
    rules: { cascadeRemoval: true, minActiveSuperUsers: 2, activeSuperUsers: 3 },
    ...overrides,
  };
}

function renderPage(tab?: string) {
  client.getSnapshot.mockResolvedValue(snapshot());
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <MemoryRouter initialEntries={[tab ? `/admin/access-control?tab=${tab}` : "/admin/access-control"]}>
          <AccessControlPage />
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

describe("AccessControlPage", () => {
  afterEach(() => {
    Object.values(client).forEach((fn) => fn.mockReset());
    localStorage.clear();
  });

  it("lists the roles, keeping the developer role locked, and explains rank and scope type", async () => {
    renderPage();

    const executiveRow = (await screen.findAllByText("Executive"))[0].closest("tr")!;
    expect(within(executiveRow).getByText("14")).toBeInTheDocument();
    expect(within(executiveRow).getByText("Chosen campaigns")).toBeInTheDocument();
    expect(within(screen.getByText("Developer").closest("tr")!).getByText("Locked")).toBeInTheDocument();
    expect(within(screen.getByText("HR").closest("tr")!).getByText("Retired")).toBeInTheDocument();
    const help = screen.getByRole("region", { name: "How roles work" });
    expect(within(help).getByText(/sees candidates in the countries \(business units\)/)).toBeInTheDocument();
  });

  it("adds a role", async () => {
    client.createTier.mockResolvedValue(snapshot());
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Add role" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Code"), { target: { value: "team_lead" } });
    fireEvent.change(within(dialog).getByLabelText("Name in English"), { target: { value: "Team lead" } });
    fireEvent.change(within(dialog).getByLabelText("Rank"), { target: { value: "50" } });
    fireEvent.change(within(dialog).getByLabelText("Scope type"), { target: { value: "countries" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(client.createTier).toHaveBeenCalledWith({ code: "team_lead", nameEn: "Team lead", nameUr: null, rank: 50, scopeKind: "countries" })
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows the server's reason next to the rank", async () => {
    client.updateTier.mockRejectedValue({ code: "VALIDATION", field: "tier.rank", message: "Another active tier already has this rank." });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Edit role: Executive" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Rank"), { target: { value: "60" } });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Active (can be given to staff)" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await within(dialog).findByText("Another active tier already has this rank.")).toBeInTheDocument();
    expect(client.updateTier).toHaveBeenCalledWith("executive", { nameEn: null, nameUr: null, rank: 60, scopeKind: "campaigns", active: false });
  });

  it("saves only the default levels that changed, tier by tier", async () => {
    client.updateTierDefaults.mockResolvedValue(snapshot());
    renderPage("defaults");

    const cell = await screen.findByRole("combobox", { name: "Executive: Documents" });
    expect(cell).toHaveValue("write");
    expect(screen.getByRole("combobox", { name: "Developer: Documents" })).toBeDisabled();
    expect(screen.queryByRole("combobox", { name: "HR: Documents" })).not.toBeInTheDocument();

    fireEvent.change(cell, { target: { value: "none" } });
    fireEvent.click(screen.getByRole("button", { name: "Save default levels" }));

    await waitFor(() => expect(client.updateTierDefaults).toHaveBeenCalledWith("executive", { documents: null }));
    expect(client.updateTierDefaults).toHaveBeenCalledTimes(1);
  });

  it("changes the levels a part of the app offers, and keeps developer tools on", async () => {
    client.updateModule.mockResolvedValue(snapshot());
    renderPage("modules");

    const saveDocuments = await screen.findByRole("button", { name: "Save: Documents" });
    expect(saveDocuments).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save: Developer tools" })).not.toBeInTheDocument();

    const documentsLevels = screen.getByRole("group", { name: "Levels that can be given: Documents" });
    fireEvent.click(within(documentsLevels).getByRole("checkbox", { name: "Edit" }));
    expect(screen.getByRole("switch", { name: "Enabled: Documents" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "Enabled: Developer tools" })).toBeDisabled();
    fireEvent.click(within(documentsLevels).getByRole("checkbox", { name: "Edit and archive" }));
    fireEvent.click(saveDocuments);

    await waitFor(() => expect(client.updateModule).toHaveBeenCalledWith("documents", { allowedLevels: ["read", "delete", "manage"] }));
  });

  it("switches a part of the app off with its own switch", async () => {
    client.updateModule.mockResolvedValue(snapshot());
    renderPage("modules");

    fireEvent.click(await screen.findByRole("switch", { name: "Enabled: Documents" }));
    fireEvent.click(screen.getByRole("button", { name: "Save: Documents" }));

    await waitFor(() => expect(client.updateModule).toHaveBeenCalledWith("documents", { active: false }));
  });

  it("changes the rules, refusing a minimum outside 1 to 20", async () => {
    client.updateRules.mockResolvedValue(snapshot());
    renderPage("rules");

    const minimum = await screen.findByLabelText("Minimum active Super Users");
    expect(screen.getByText("Active Super Users now: 3")).toBeInTheDocument();
    fireEvent.change(minimum, { target: { value: "0" } });
    expect(screen.getByText("Enter a whole number from 1 to 20.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.change(minimum, { target: { value: "3" } });
    fireEvent.click(screen.getByRole("switch", { name: "Cascade removal" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(client.updateRules).toHaveBeenCalledWith({ cascadeRemoval: false, minActiveSuperUsers: 3 }));
  });

  it("explains a refusal for anyone but a developer", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.getSnapshot.mockRejectedValue({ code: "FORBIDDEN", message: "You are not allowed to do that." });
    render(
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <MemoryRouter initialEntries={["/admin/access-control"]}>
            <AccessControlPage />
          </MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>
    );

    expect(await screen.findByText("You are not allowed to do that.")).toBeInTheDocument();
  });

  it("shows Urdu labels", async () => {
    localStorage.setItem("descon.language", "ur");
    renderPage();

    expect(await screen.findByRole("heading", { name: "رسائی کا نظام" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "طے شدہ رسائی" })).toBeInTheDocument();
  });
});
