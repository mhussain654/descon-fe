import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockStaffAuthClient, MOCK_STAFF_ACCOUNTS, MOCK_STAFF_PASSWORD } from "../../../../../shared/auth/staffAuthClient";
import { LanguageProvider } from "../../../contexts/LanguageContext";
import { StaffAuthProvider } from "../../../contexts/StaffAuthContext";
import StaffUsersPage from "./page";
import { staffDirectoryClient } from "../../../lib/staff-directory-client";

vi.mock("../../../lib/staff-directory-client", () => ({
  staffDirectoryClient: {
    listStaff: vi.fn(),
    inviteStaff: vi.fn(),
    updateStaffName: vi.fn(),
    updateStaffRole: vi.fn(),
    updateStaffStatus: vi.fn(),
    changeStaffPassword: vi.fn(),
    listAssignableRoles: vi.fn(),
  },
}));

const ADMIN = MOCK_STAFF_ACCOUNTS.find((account) => account.email === "admin@descon.com");
const DEVELOPER = MOCK_STAFF_ACCOUNTS.find((account) => account.role === "developer");
const HR = MOCK_STAFF_ACCOUNTS.find((account) => account.email === "hr@descon.com" && !account.locked && !account.suspended);

/** Real-backend-shaped fixtures (Users::SummarySerializer): id/email/role/staff_state/active/created_at, no name -- matches shared/staffAdmin/types.ts exactly. */
function seedStaff() {
  return [
    { id: "staff_admin_1", email: "admin@descon.com", role: "super_user", status: "active", createdAt: "2026-06-01T00:00:00Z" },
    { id: "staff_hr_1", name: "Bilal Ahmed", email: "hr@descon.com", role: "executive", status: "active", createdAt: "2026-06-05T00:00:00Z" },
    { id: "staff_finance_1", email: "finance@descon.com", role: "executive", status: "active", createdAt: "2026-06-10T00:00:00Z" },
    { id: "staff_invited_1", email: "hamza.haroon@descon.com", role: "executive", status: "invited", createdAt: "2026-08-30T00:00:00Z" },
    { id: "staff_suspended_1", email: "zara.zaidi@descon.com", role: "executive", status: "suspended", createdAt: "2026-05-01T00:00:00Z" },
  ];
}

async function signInAs(account) {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  await client.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });
  return client;
}

async function renderUsersPage(client) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <MemoryRouter initialEntries={["/admin/users"]}>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <StaffAuthProvider client={client}>
            <StaffUsersPage />
          </StaffAuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  await screen.findByRole("table");
  return result;
}

function tableRowFor(email) {
  return within(screen.getByRole("table")).getByText(email).closest("tr");
}

describe("StaffUsersPage", () => {
  afterEach(() => {
    vi.mocked(staffDirectoryClient.listStaff).mockReset();
    vi.mocked(staffDirectoryClient.inviteStaff).mockReset();
    vi.mocked(staffDirectoryClient.updateStaffRole).mockReset();
    vi.mocked(staffDirectoryClient.updateStaffStatus).mockReset();
    vi.mocked(staffDirectoryClient.listAssignableRoles).mockReset();
    vi.mocked(staffDirectoryClient.listAssignableRoles).mockResolvedValue([]);
    sessionStorage.clear();
  });

  beforeEach(() => {
    vi.mocked(staffDirectoryClient.listAssignableRoles).mockResolvedValue([]);
  });

  it("offers a tier a developer added, by its own name, and moves someone into it", async () => {
    staffDirectoryClient.listAssignableRoles.mockResolvedValue([
      { code: "super_user", name: "Super User", rank: 80 },
      { code: "business_unit_admin", name: "Business Unit Admin", rank: 60 },
      { code: "team_lead", name: "Team lead", rank: 50 },
      { code: "executive", name: "Executive", rank: 40 },
    ]);
    staffDirectoryClient.listStaff.mockResolvedValue([
      ...seedStaff(),
      { id: "staff_lead_1", email: "lead@descon.com", role: "team_lead", status: "active", createdAt: "2026-07-01T00:00:00Z" },
    ]);
    staffDirectoryClient.updateStaffRole.mockResolvedValue({ ...seedStaff()[2], role: "team_lead" });
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    expect(await within(tableRowFor("lead@descon.com")).findByText("Team lead")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Team lead" })).toBeInTheDocument();

    fireEvent.click(within(tableRowFor("finance@descon.com")).getByRole("button", { name: "Change role" }));
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "team_lead" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.queryByText("Confirm role downgrade")).not.toBeInTheDocument();
    await waitFor(() => expect(staffDirectoryClient.updateStaffRole).toHaveBeenCalledWith("staff_finance_1", "team_lead"));
  });

  it("lists the seeded staff with role and status", async () => {
    staffDirectoryClient.listStaff.mockResolvedValue(seedStaff());
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    const table = screen.getByRole("table");
    expect(within(table).getByText("admin@descon.com")).toBeInTheDocument();
    expect(within(table).getByText("hr@descon.com")).toBeInTheDocument();
    expect(within(table).getByText("zara.zaidi@descon.com")).toBeInTheDocument();
  });

  it("sorts the staff list by name when asked", async () => {
    staffDirectoryClient.listStaff.mockResolvedValue(seedStaff());
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "name" } });
    await waitFor(() => expect(staffDirectoryClient.listStaff.mock.calls.at(-1)[0].sort).toBe("name"));
  });

  it("redirects a non-admin (lacking the admin-only role) to the forbidden route, never rendering the table", async () => {
    staffDirectoryClient.listStaff.mockResolvedValue(seedStaff());
    const client = await signInAs(HR);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <QueryClientProvider client={queryClient}>
          <LanguageProvider>
            <StaffAuthProvider client={client}>
              <Routes>
                <Route path="/admin/forbidden" element={<p>Forbidden stub</p>} />
                <Route path="/admin/users" element={<StaffUsersPage />} />
              </Routes>
            </StaffAuthProvider>
          </LanguageProvider>
        </QueryClientProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Forbidden stub")).toBeInTheDocument());
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText("hr@descon.com")).not.toBeInTheDocument();
  });

  it("redirects an admin-*role* staff member who lacks the manage_staff_users *permission* -- role alone never grants access", async () => {
    // A hand-rolled fake, not the mock (which always pairs role:'super_user'
    // with manage_staff_users) -- this is the only way to prove the guard
    // checks the backend-issued permission, not the role string.
    const adminWithoutPermission = {
      signIn: async () => ({
        staffId: "staff-odd",
        email: "admin-without-permission@descon.com",
        role: "super_user",
        permissions: [],
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
      restoreSession: async () => null,
      signOut: async () => {},
      authenticatedRequest: async () => undefined,
    };
    const session = await adminWithoutPermission.signIn();
    const client = { ...adminWithoutPermission, restoreSession: async () => session };

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <QueryClientProvider client={queryClient}>
          <LanguageProvider>
            <StaffAuthProvider client={client}>
              <Routes>
                <Route path="/admin/forbidden" element={<p>Forbidden stub</p>} />
                <Route path="/admin/users" element={<StaffUsersPage />} />
              </Routes>
            </StaffAuthProvider>
          </LanguageProvider>
        </QueryClientProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Forbidden stub")).toBeInTheDocument());
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("filters the list by search query", async () => {
    staffDirectoryClient.listStaff.mockImplementation(async (params = {}) => {
      const all = seedStaff();
      if (!params.query) return all;
      return all.filter((member) => member.email.includes(params.query));
    });
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "hr@descon" } });

    await waitFor(() => expect(within(screen.getByRole("table")).queryByText("admin@descon.com")).not.toBeInTheDocument());
    expect(within(screen.getByRole("table")).getByText("hr@descon.com")).toBeInTheDocument();
  });

  it("invites a new staff member and refreshes the list without a page reload", async () => {
    const invited = {
      id: "staff_new_1",
      name: "New Person",
      email: "new.person@descon.com",
      role: "executive",
      status: "invited",
      createdAt: new Date().toISOString(),
    };
    // First resolution is the page's initial load; the second is the
    // refetch `invalidateStaffList()` triggers after a successful invite --
    // matching production, where the real backend's second GET reflects
    // the just-created row.
    staffDirectoryClient.listStaff.mockResolvedValueOnce(seedStaff()).mockResolvedValue([...seedStaff(), invited]);
    staffDirectoryClient.inviteStaff.mockResolvedValue(invited);
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    fireEvent.click(screen.getByRole("button", { name: "+ Invite staff" }));
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "New Person" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new.person@descon.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send invite" }));

    await waitFor(() => expect(screen.getByText("new.person@descon.com")).toBeInTheDocument());
    expect(staffDirectoryClient.inviteStaff).toHaveBeenCalledWith({ name: "New Person", email: "new.person@descon.com", role: "executive" });
    expect(screen.getByText("New Person")).toBeInTheDocument();
    // The invite dialog itself closed on success.
    expect(screen.queryByText("Invite staff member")).not.toBeInTheDocument();
  });

  it("lets a developer create an account directly with a password, and never offers it to an admin", async () => {
    const created = { id: "staff_new_2", name: "Direct Person", email: "direct@descon.com", role: "executive", status: "active", createdAt: new Date().toISOString() };
    staffDirectoryClient.listStaff.mockResolvedValue(seedStaff());
    staffDirectoryClient.inviteStaff.mockResolvedValue(created);

    const adminClient = await signInAs(ADMIN);
    const { unmount } = await renderUsersPage(adminClient);
    fireEvent.click(screen.getByRole("button", { name: "+ Invite staff" }));
    expect(screen.queryByLabelText(/Create the account now with a password/)).not.toBeInTheDocument();
    unmount();
    sessionStorage.clear();

    const developerClient = await signInAs(DEVELOPER);
    await renderUsersPage(developerClient);
    fireEvent.click(screen.getByRole("button", { name: "+ Invite staff" }));
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Direct Person" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "direct@descon.com" } });
    fireEvent.click(screen.getByLabelText(/Create the account now with a password/));
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Short-pass1" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "Short-pass1" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("The password must be at least 12 characters.")).toBeInTheDocument();
    expect(staffDirectoryClient.inviteStaff).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Direct-Account-9" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "Direct-Account-9" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() =>
      expect(staffDirectoryClient.inviteStaff).toHaveBeenCalledWith({
        name: "Direct Person",
        email: "direct@descon.com",
        role: "executive",
        password: "Direct-Account-9",
        passwordConfirmation: "Direct-Account-9",
      })
    );
  });

  it("shows a field-addressable error for a duplicate email invite, without closing the dialog", async () => {
    staffDirectoryClient.listStaff.mockResolvedValue(seedStaff());
    staffDirectoryClient.inviteStaff.mockRejectedValue({
      status: 422,
      code: "HTTP_4XX",
      serverCode: "validation_failed",
      field: "email",
      errors: [{ code: "validation_failed", field: "email", message: "Email has already been taken" }],
    });
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    fireEvent.click(screen.getByRole("button", { name: "+ Invite staff" }));
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Someone" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: ADMIN.email } });
    fireEvent.click(screen.getByRole("button", { name: "Send invite" }));

    const emailField = await screen.findByLabelText("Email");
    await waitFor(() => expect(emailField).toHaveAttribute("aria-invalid", "true"));
    expect(screen.getByText("Email has already been taken")).toBeInTheDocument();
    // The dialog stays open so the staff member can correct the field.
    expect(screen.getByText("Invite staff member")).toBeInTheDocument();
  });

  it("shows a developer account without any action, and never offers the developer role", async () => {
    staffDirectoryClient.listStaff.mockResolvedValue([
      ...seedStaff(),
      { id: "staff_developer_1", email: "developer@descon.com", role: "developer", status: "active", createdAt: "2026-06-01T00:00:00Z" },
    ]);
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    const developerRow = tableRowFor("developer@descon.com");
    expect(within(developerRow).getByText("Developer")).toBeInTheDocument();
    expect(within(developerRow).queryByRole("button")).not.toBeInTheDocument();

    fireEvent.click(within(tableRowFor("hr@descon.com")).getByRole("button", { name: "Change role" }));
    expect(screen.queryByRole("option", { name: "Developer" })).not.toBeInTheDocument();
  });

  describe("changing a password", () => {
    const changeButton = (email) => within(tableRowFor(email)).queryByRole("button", { name: "Change password" });

    function fill(password, confirmation = password) {
      fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: password } });
      fireEvent.change(screen.getByLabelText(/^Confirm password/), { target: { value: confirmation } });
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Change password" }));
    }

    beforeEach(() => {
      staffDirectoryClient.changeStaffPassword.mockReset();
      staffDirectoryClient.listStaff.mockResolvedValue(seedStaff());
    });

    it("is offered only with the permission, and not for someone still invited", async () => {
      const { unmount } = await renderUsersPage(await signInAs(DEVELOPER));
      expect(changeButton("hr@descon.com")).toBeInTheDocument();
      expect(changeButton("zara.zaidi@descon.com")).toBeInTheDocument();
      expect(changeButton("hamza.haroon@descon.com")).not.toBeInTheDocument();
      unmount();

      await renderUsersPage(await signInAs(ADMIN));
      expect(changeButton("hr@descon.com")).not.toBeInTheDocument();
    });

    it("checks the password before sending it, then closes", async () => {
      staffDirectoryClient.changeStaffPassword.mockResolvedValue(seedStaff()[1]);
      await renderUsersPage(await signInAs(DEVELOPER));
      fireEvent.click(changeButton("hr@descon.com"));

      fill("short");
      expect(screen.getByText("The password must be at least 12 characters.")).toBeInTheDocument();
      fill("BrandNewPass456!", "Different456!");
      expect(screen.getByText("The passwords do not match.")).toBeInTheDocument();
      expect(staffDirectoryClient.changeStaffPassword).not.toHaveBeenCalled();

      fill("BrandNewPass456!");
      await waitFor(() =>
        expect(staffDirectoryClient.changeStaffPassword).toHaveBeenCalledWith("staff_hr_1", "BrandNewPass456!", "BrandNewPass456!")
      );
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });

    it("shows and hides the typed password, each field on its own", async () => {
      await renderUsersPage(await signInAs(DEVELOPER));
      fireEvent.click(changeButton("hr@descon.com"));
      const [first, second] = [screen.getByLabelText(/^New password/), screen.getByLabelText(/^Confirm password/)];
      expect(first).toHaveAttribute("type", "password");

      fireEvent.click(screen.getAllByRole("button", { name: "Show password" })[0]);
      expect(first).toHaveAttribute("type", "text");
      expect(second).toHaveAttribute("type", "password");

      fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
      expect(first).toHaveAttribute("type", "password");
    });

    it("keeps the dialog open with the server's reason when it is refused", async () => {
      staffDirectoryClient.changeStaffPassword.mockRejectedValue({
        status: 422,
        code: "HTTP_4XX",
        errors: [{ code: "validation_failed", field: "user", message: "A developer account cannot be changed here." }],
      });
      await renderUsersPage(await signInAs(DEVELOPER));
      fireEvent.click(changeButton("hr@descon.com"));
      fill("BrandNewPass456!");

      expect(await screen.findByText("A developer account cannot be changed here.")).toBeInTheDocument();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
  });

  it("shows each member's name, and lets staff rename a member", async () => {
    staffDirectoryClient.listStaff.mockResolvedValue(seedStaff());
    staffDirectoryClient.updateStaffName.mockResolvedValue({ ...seedStaff()[1], name: "Bilal Khan" });
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    expect(screen.getAllByText("Bilal Ahmed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("No name yet").length).toBeGreaterThan(0);

    const row = screen.getAllByText("hr@descon.com")[0].closest("tr") ?? screen.getAllByText("hr@descon.com")[0].parentElement.parentElement.parentElement;
    fireEvent.click(within(row).getByRole("button", { name: "Edit name" }));
    const input = await screen.findByLabelText("Full name");
    expect(input).toHaveValue("Bilal Ahmed");

    fireEvent.change(input, { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Enter the staff member's name.")).toBeInTheDocument();
    expect(staffDirectoryClient.updateStaffName).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "Bilal Khan" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(staffDirectoryClient.updateStaffName).toHaveBeenCalledWith("staff_hr_1", "Bilal Khan"));
  });

  it("suspends a staff member after explicit confirmation", async () => {
    staffDirectoryClient.listStaff.mockResolvedValue(seedStaff());
    staffDirectoryClient.updateStaffStatus.mockResolvedValue({
      id: "staff_invited_1",
      email: "hamza.haroon@descon.com",
      role: "executive",
      status: "suspended",
      createdAt: "2026-08-30T00:00:00Z",
    });
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    // A distinct target from the other mutating tests below -- each
    // mutating test asserts only against its own mocked resolution, so
    // they stay independent of each other's side effects.
    const targetRow = tableRowFor("hamza.haroon@descon.com");
    fireEvent.click(within(targetRow).getByRole("button", { name: "Suspend" }));

    expect(screen.getByText("Suspend staff member")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Suspend" }));

    await waitFor(() => {
      expect(staffDirectoryClient.updateStaffStatus).toHaveBeenCalledWith("staff_invited_1", "suspended");
    });
  });

  it("treats selecting a member's current role as a no-op -- no mutation call, dialog just closes", async () => {
    staffDirectoryClient.listStaff.mockResolvedValue(seedStaff());
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    fireEvent.click(within(tableRowFor("hr@descon.com")).getByRole("button", { name: "Change role" }));
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "executive" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(staffDirectoryClient.updateStaffRole).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Role")).not.toBeInTheDocument();
  });

  it("does not require confirmation for a role upgrade", async () => {
    staffDirectoryClient.listStaff.mockResolvedValue(seedStaff());
    staffDirectoryClient.updateStaffRole.mockResolvedValue({
      id: "staff_finance_1",
      email: "finance@descon.com",
      role: "super_user",
      status: "active",
      createdAt: "2026-06-10T00:00:00Z",
    });
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    fireEvent.click(within(tableRowFor("finance@descon.com")).getByRole("button", { name: "Change role" }));
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "super_user" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.queryByText("Confirm role downgrade")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(staffDirectoryClient.updateStaffRole).toHaveBeenCalledWith("staff_finance_1", "super_user");
    });
  });

  it("requires confirmation for a role downgrade and applies it only after confirming", async () => {
    // Only `admin` outranks the other four (peer) roles (STAFF_ROLE_RANK),
    // so demonstrating a downgrade needs a second admin first -- promote
    // finance to admin (an upgrade, immediate, no confirmation), then demote
    // them back, which *is* a genuine downgrade. The signed-in admin's own
    // row hides actions entirely, so it can't be used for either step.
    const financeAsAdmin = { id: "staff_finance_1", email: "finance@descon.com", role: "super_user", status: "active", createdAt: "2026-06-10T00:00:00Z" };
    staffDirectoryClient.listStaff
      .mockResolvedValueOnce(seedStaff())
      .mockResolvedValue(seedStaff().map((member) => (member.id === "staff_finance_1" ? financeAsAdmin : member)));
    staffDirectoryClient.updateStaffRole.mockImplementation(async (staffId, role) => ({ ...financeAsAdmin, id: staffId, role }));

    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    fireEvent.click(within(tableRowFor("finance@descon.com")).getByRole("button", { name: "Change role" }));
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "super_user" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(staffDirectoryClient.updateStaffRole).toHaveBeenCalledWith("staff_finance_1", "super_user"));
    await waitFor(() => expect(within(tableRowFor("finance@descon.com")).getByText("Super User")).toBeInTheDocument());

    fireEvent.click(within(tableRowFor("finance@descon.com")).getByRole("button", { name: "Change role" }));
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "executive" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Confirm role downgrade")).toBeInTheDocument();
    expect(staffDirectoryClient.updateStaffRole).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(staffDirectoryClient.updateStaffRole).toHaveBeenCalledWith("staff_finance_1", "executive");
    });
    expect(screen.queryByText("Confirm role downgrade")).not.toBeInTheDocument();
  });

  it("does not render role/status actions on the current staff member's own row", async () => {
    staffDirectoryClient.listStaff.mockResolvedValue(seedStaff());
    const client = await signInAs(ADMIN);
    await renderUsersPage(client);

    const ownRow = tableRowFor("admin@descon.com");
    expect(within(ownRow).queryByRole("button", { name: "Change role" })).not.toBeInTheDocument();
    expect(within(ownRow).queryByRole("button", { name: "Suspend" })).not.toBeInTheDocument();
    expect(within(ownRow).getByText("You")).toBeInTheDocument();
  });
});
