import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
import AdminReferenceDataPage from "./page";
import { adminReferenceDataClient } from "../../../lib/admin-reference-data-client";

vi.mock("../../../lib/admin-reference-data-client", () => ({
  adminReferenceDataClient: {
    listLookups: vi.fn(),
    createLookup: vi.fn(),
    updateLookup: vi.fn(),
    retireLookup: vi.fn(),
    restoreLookup: vi.fn(),
    deleteLookup: vi.fn(),
    getRolePermissions: vi.fn(),
    setRolePermissions: vi.fn(),
    getChecklist: vi.fn(),
    createRequirement: vi.fn(),
    updateRequirement: vi.fn(),
    listWorkflowStages: vi.fn(),
    updateWorkflowStage: vi.fn(),
    listMobilizationProcesses: vi.fn(),
    getPushPrompt: vi.fn(),
    updatePushPrompt: vi.fn(),
    listNotificationSettings: vi.fn(),
    updateNotificationSetting: vi.fn(),
  },
}));

vi.mock("../../../lib/admin-candidates-client", () => ({
  adminCandidateClient: { getCountries: vi.fn(async () => [{ code: "qatar", name: "Qatar" }]) },
}));

const client = vi.mocked(adminReferenceDataClient);

// Only the developer mock account carries manage_reference_data (shared/auth/staffAuthClient.ts).
const DEVELOPER = MOCK_STAFF_ACCOUNTS.find((account) => account.role === "developer");
const ADMIN = MOCK_STAFF_ACCOUNTS.find((account) => account.role === "admin");

const qatar = { code: "qatar", name: "Qatar", nameEn: "Qatar", nameUr: "قطر", active: true, updatedAt: "2026-11-26T09:00:00Z", importAliases: [] };
const oman = { code: "oman", name: "Oman", nameEn: "Oman", nameUr: "عمان", active: false, updatedAt: "2026-11-26T09:00:00Z", importAliases: [] };

async function signInAs(account) {
  const auth = createMockStaffAuthClient({ delayMs: 0 });
  await auth.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });
  return auth;
}

function renderAt(path, auth) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <StaffAuthProvider client={auth}>
            <Routes>
              <Route path="/admin/login" element={<p>Login stub</p>} />
              <Route path="/admin/forbidden" element={<p>Forbidden stub</p>} />
              <Route path="/admin/reference-data" element={<AdminReferenceDataPage />} />
            </Routes>
          </StaffAuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe("AdminReferenceDataPage", () => {
  afterEach(() => {
    Object.values(client).forEach((fn) => fn.mockReset());
    sessionStorage.clear();
  });

  it("sends non-developers to the forbidden page", async () => {
    renderAt("/admin/reference-data", await signInAs(ADMIN));

    expect(await screen.findByText("Forbidden stub")).toBeInTheDocument();
    expect(client.listLookups).not.toHaveBeenCalled();
  });

  it("lists countries, retired ones too, and retires one", async () => {
    client.listLookups.mockResolvedValue([qatar, oman]);
    client.retireLookup.mockResolvedValue({ ...qatar, active: false });
    renderAt("/admin/reference-data", await signInAs(DEVELOPER));

    const row = (await screen.findByText("قطر")).closest("tr");
    expect(client.listLookups).toHaveBeenCalledWith("countries");
    expect(within(screen.getByText("عمان").closest("tr")).getByText("Retired")).toBeInTheDocument();

    fireEvent.click(within(row).getByRole("button", { name: "Retire" }));
    await waitFor(() => expect(client.retireLookup).toHaveBeenCalledWith("countries", "qatar"));
  });

  it("adds a craft with both names and the driver flag", async () => {
    client.listLookups.mockResolvedValue([]);
    client.createLookup.mockResolvedValue({ ...qatar, code: "driver_heavy" });
    renderAt("/admin/reference-data?tab=crafts", await signInAs(DEVELOPER));

    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findAllByText("Required")).not.toHaveLength(0);
    expect(client.createLookup).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "Driver_Heavy" } });
    fireEvent.change(screen.getByLabelText("Name (English)"), { target: { value: "Heavy driver" } });
    fireEvent.change(screen.getByLabelText("Name (Urdu)"), { target: { value: "ہیوی ڈرائیور" } });
    fireEvent.click(screen.getByLabelText("Driver craft (needs a driving licence)"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(client.createLookup).toHaveBeenCalledWith("crafts", {
        code: "driver_heavy",
        nameEn: "Heavy driver",
        nameUr: "ہیوی ڈرائیور",
        importAliases: [],
        isDriver: true,
      })
    );
  });

  it("shows a country's other import names and saves new ones, trimmed and lowercased", async () => {
    client.listLookups.mockResolvedValue([{ ...qatar, importAliases: ["qtr"] }]);
    client.updateLookup.mockResolvedValue({ ...qatar, importAliases: ["qtr", "doha"] });
    renderAt("/admin/reference-data", await signInAs(DEVELOPER));

    const row = (await screen.findByText("قطر")).closest("tr");
    expect(within(row).getByText("qtr")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "Edit" }));

    const field = await screen.findByLabelText("Other names for import");
    expect(field).toHaveValue("qtr");
    fireEvent.change(field, { target: { value: " QTR ,  Doha, qtr, " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(client.updateLookup).toHaveBeenCalledWith(
        "countries",
        "qatar",
        expect.objectContaining({ importAliases: ["qtr", "doha"] }),
        qatar.updatedAt
      )
    );
  });

  it("shows why an entry in use cannot be deleted", async () => {
    client.listLookups.mockResolvedValue([qatar]);
    client.deleteLookup.mockRejectedValue({ code: "IN_USE", message: "This is in use, so it cannot be deleted." });
    renderAt("/admin/reference-data", await signInAs(DEVELOPER));

    fireEvent.click(within((await screen.findByText("قطر")).closest("tr")).getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await within(dialog).findByText("This is in use, so it cannot be deleted.")).toBeInTheDocument();
  });

  it("saves a role's permissions, developer-only ones included", async () => {
    client.getRolePermissions.mockResolvedValue({
      roles: [
        { code: "hr", name: "HR", locked: false, ownRole: false },
        { code: "developer", name: "Developer", locked: true, ownRole: true },
      ],
      permissions: [
        { code: "view_candidates", name: "View candidates", developerOnly: false },
        { code: "view_payments", name: "View payments", developerOnly: false },
        { code: "view_job_logs", name: "View job logs", developerOnly: true },
      ],
      grants: { hr: ["view_candidates"], developer: ["view_candidates", "view_payments", "view_job_logs"] },
    });
    client.setRolePermissions.mockImplementation(async () => client.getRolePermissions());
    renderAt("/admin/reference-data?tab=roles", await signInAs(DEVELOPER));

    const jobLogs = await screen.findByLabelText(/View job logs/);
    expect(jobLogs).toBeEnabled();
    expect(screen.getByText("Developer by default")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/View payments/));
    fireEvent.click(jobLogs);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(client.setRolePermissions).toHaveBeenCalledWith("hr", ["view_candidates", "view_payments", "view_job_logs"])
    );
  });

  it("keeps the developer role and the signed-in staff member's own role read-only", async () => {
    client.getRolePermissions.mockResolvedValue({
      roles: [
        { code: "admin", name: "Admin", locked: false, ownRole: true },
        { code: "hr", name: "HR", locked: false, ownRole: false },
        { code: "developer", name: "Developer", locked: true, ownRole: false },
      ],
      permissions: [{ code: "view_candidates", name: "View candidates", developerOnly: false }],
      grants: { admin: ["view_candidates"], hr: [], developer: ["view_candidates"] },
    });
    renderAt("/admin/reference-data?tab=roles", await signInAs(DEVELOPER));

    expect(await screen.findByLabelText(/View candidates/)).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Admin" }));
    expect(screen.getByText("You can't change your own role's permissions.")).toBeInTheDocument();
    expect(screen.getByLabelText(/View candidates/)).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Developer" }));
    expect(screen.getByText("The developer role always has every permission.")).toBeInTheDocument();
  });

  it("edits a checklist row", async () => {
    const row = {
      id: "12",
      documentType: { code: "passport", name: "Passport" },
      country: null,
      project: null,
      craft: null,
      driverOnly: false,
      nextOfKinSpouseOnly: false,
      requirementLevel: "required",
      active: true,
      minimumFiles: 1,
      maximumFiles: 1,
      acceptedContentTypes: ["application/pdf"],
      instructionsEn: "",
      instructionsUr: "",
      updatedAt: "2026-11-26T09:00:00Z",
    };
    client.getChecklist.mockResolvedValue({
      requirements: [row],
      documentTypes: [{ code: "passport", name: "Passport" }],
      contentTypes: ["application/pdf", "image/jpeg", "image/png"],
    });
    client.updateRequirement.mockResolvedValue(row);
    renderAt("/admin/reference-data?tab=checklists", await signInAs(DEVELOPER));

    fireEvent.click(within((await screen.findByText("Passport")).closest("tr")).getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Requirement"), { target: { value: "optional" } });
    fireEvent.click(screen.getByLabelText("JPEG"));
    fireEvent.click(screen.getByLabelText("Only if next of kin is wife"));
    fireEvent.change(screen.getByLabelText("Instructions (English)"), { target: { value: "Photo page only" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(client.updateRequirement).toHaveBeenCalledWith(
        "12",
        expect.objectContaining({
          requirementLevel: "optional",
          nextOfKinSpouseOnly: true,
          acceptedContentTypes: ["application/pdf", "image/jpeg"],
          instructionsEn: "Photo page only",
        }),
        "2026-11-26T09:00:00Z"
      )
    );
  });

  it("renames a stage and shows the processes", async () => {
    client.listWorkflowStages.mockResolvedValue([
      { code: "medical_fit", position: 10, name: "Medical fit", defaultNameEn: "Medical fit", defaultNameUr: "میڈیکل فٹ", nameEn: null, nameUr: null },
    ]);
    client.listMobilizationProcesses.mockResolvedValue([
      {
        code: "qatar",
        version: 1,
        status: "active",
        country: { code: "qatar", name: "Qatar" },
        publishedAt: null,
        stages: [{ position: 1, code: "registered", name: "Registered", required: true }],
      },
    ]);
    client.updateWorkflowStage.mockResolvedValue({});
    renderAt("/admin/reference-data?tab=stages", await signInAs(DEVELOPER));

    expect(await screen.findByText("Registered")).toBeInTheDocument();
    fireEvent.click(within(screen.getByText("medical_fit").closest("tr")).getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Name (English)"), { target: { value: "Medically fit" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(client.updateWorkflowStage).toHaveBeenCalledWith("medical_fit", { nameEn: "Medically fit", nameUr: "" })
    );
  });

  const popup = { show: true, titleEn: "Get updates", titleUr: "اطلاع پائیں", bodyEn: "Hear from us.", bodyUr: "خبر پائیں۔" };

  it("lets a developer hide and reword the app's notification pop-up", async () => {
    const saved = { ...popup, show: false, titleEn: "Stay informed" };
    client.getPushPrompt.mockResolvedValueOnce(popup).mockResolvedValue(saved);
    client.updatePushPrompt.mockResolvedValue(saved);
    renderAt("/admin/reference-data?tab=popup", await signInAs(DEVELOPER));

    const show = await screen.findByRole("checkbox", { name: "Show this pop-up" });
    const save = screen.getByRole("button", { name: "Save" });
    expect(show).toBeChecked();
    expect(save).toBeDisabled();
    expect(screen.getByLabelText("Title (Urdu)")).toHaveAttribute("dir", "rtl");
    expect(screen.getByLabelText("Message (English)")).toHaveValue("Hear from us.");

    fireEvent.click(show);
    fireEvent.change(screen.getByLabelText("Title (English)"), { target: { value: "Stay informed" } });
    fireEvent.click(save);

    await waitFor(() => expect(client.updatePushPrompt).toHaveBeenCalledWith(saved));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeDisabled());
    expect(screen.getByRole("checkbox", { name: "Show this pop-up" })).not.toBeChecked();
    expect(screen.getByLabelText("Title (English)")).toHaveValue("Stay informed");
  });

  it("needs all four texts, and can undo the edits", async () => {
    client.getPushPrompt.mockResolvedValue(popup);
    renderAt("/admin/reference-data?tab=popup", await signInAs(DEVELOPER));

    fireEvent.change(await screen.findByLabelText("Message (Urdu)"), { target: { value: "   " } });

    expect(screen.getByText("The title and message are needed in both languages.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Undo changes" }));

    expect(screen.getByLabelText("Message (Urdu)")).toHaveValue("خبر پائیں۔");
    expect(client.updatePushPrompt).not.toHaveBeenCalled();
  });

  it("keeps the edits and shows the server's message when saving fails", async () => {
    client.getPushPrompt.mockResolvedValue(popup);
    client.updatePushPrompt.mockRejectedValue({ code: "VALIDATION_FAILED", message: "Title is too long" });
    renderAt("/admin/reference-data?tab=popup", await signInAs(DEVELOPER));

    fireEvent.change(await screen.findByLabelText("Title (English)"), { target: { value: "A new title" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Title is too long")).toBeInTheDocument();
    expect(screen.getByLabelText("Title (English)")).toHaveValue("A new title");
  });

  const fee = {
    code: "fee_pending", label: "Fee becomes due", group: "fee", groupLabel: "Fee", inApp: true, push: true, placeholders: [], reworded: false,
    title: { en: "Fee payment due", ur: "فیس باقی ہے" }, body: { en: "Please pay your fee.", ur: "فیس ادا کریں۔" }, plainBody: null,
  };
  const qvc = {
    code: "qvc_appointment", label: "QVC appointment booked", group: "qvc", groupLabel: "Qatar Visa Center", inApp: false, push: false,
    placeholders: ["date"], reworded: true, title: { en: "QVC appointment", ur: "کیو وی سی" }, body: { en: "On %{date}.", ur: "%{date} کو۔" },
    plainBody: { en: "Booked.", ur: "بک ہو گئی۔" },
  };

  it("lists the automatic notifications by group and saves a switch on its own", async () => {
    client.listNotificationSettings.mockResolvedValueOnce([fee, qvc]).mockResolvedValue([fee, { ...qvc, push: true }]);
    client.updateNotificationSetting.mockResolvedValue({ ...qvc, push: true });
    renderAt("/admin/reference-data?tab=notifications", await signInAs(DEVELOPER));

    expect(await screen.findByRole("region", { name: "Fee" })).toHaveTextContent("Fee becomes due");
    expect(screen.getByRole("region", { name: "Qatar Visa Center" })).toHaveTextContent("QVC appointment booked");
    expect(screen.getByRole("checkbox", { name: "In app: Fee becomes due" })).toBeChecked();
    const push = screen.getByRole("checkbox", { name: "Phone push: QVC appointment booked" });
    expect(push).not.toBeChecked();

    fireEvent.click(push);

    await waitFor(() => expect(client.updateNotificationSetting).toHaveBeenCalledWith("qvc_appointment", { push: true }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Phone push: QVC appointment booked" })).toBeEnabled());
    expect(screen.getByRole("checkbox", { name: "Phone push: QVC appointment booked" })).toBeChecked();
  });

  it("shows why a switch could not be saved, leaving it as it was", async () => {
    client.listNotificationSettings.mockResolvedValue([fee]);
    client.updateNotificationSetting.mockRejectedValue({ code: "SERVER_ERROR" });
    renderAt("/admin/reference-data?tab=notifications", await signInAs(DEVELOPER));

    fireEvent.click(await screen.findByRole("checkbox", { name: "In app: Fee becomes due" }));

    expect(await screen.findByText("Could not save the change. Try again.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "In app: Fee becomes due" })).toBeChecked();
  });

  it("rewords a notification, naming the values its message may include", async () => {
    client.listNotificationSettings.mockResolvedValue([qvc]);
    client.updateNotificationSetting.mockResolvedValue(qvc);
    renderAt("/admin/reference-data?tab=notifications", await signInAs(DEVELOPER));

    fireEvent.click(await screen.findByRole("button", { name: "Edit wording: QVC appointment booked" }));
    expect(screen.getByText("%{date}")).toBeInTheDocument();
    expect(screen.getByLabelText("Message (Urdu)")).toHaveAttribute("dir", "rtl");
    expect(screen.getByLabelText("Message when the details are not known (English)")).toHaveValue("Booked.");
    fireEvent.change(screen.getByLabelText("Message (English)"), { target: { value: "Come on %{date}." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(client.updateNotificationSetting).toHaveBeenCalledWith("qvc_appointment", {
        titleEn: "QVC appointment", titleUr: "کیو وی سی", bodyEn: "Come on %{date}.", bodyUr: "%{date} کو۔",
        plainBodyEn: "Booked.", plainBodyUr: "بک ہو گئی۔",
      })
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("goes back to the built-in wording by sending every text blank", async () => {
    client.listNotificationSettings.mockResolvedValue([qvc]);
    client.updateNotificationSetting.mockResolvedValue({ ...qvc, reworded: false });
    renderAt("/admin/reference-data?tab=notifications", await signInAs(DEVELOPER));

    fireEvent.click(await screen.findByRole("button", { name: "Edit wording: QVC appointment booked" }));
    fireEvent.click(screen.getByRole("button", { name: "Use built-in wording" }));

    await waitFor(() =>
      expect(client.updateNotificationSetting).toHaveBeenCalledWith("qvc_appointment", {
        titleEn: "", titleUr: "", bodyEn: "", bodyUr: "", plainBodyEn: "", plainBodyUr: "",
      })
    );
  });

  it("keeps the dialog open with the server's message when new wording is refused", async () => {
    client.listNotificationSettings.mockResolvedValue([fee]);
    client.updateNotificationSetting.mockRejectedValue({ code: "VALIDATION_FAILED", message: "Title is too long" });
    renderAt("/admin/reference-data?tab=notifications", await signInAs(DEVELOPER));

    fireEvent.click(await screen.findByRole("button", { name: "Edit wording: Fee becomes due" }));
    expect(screen.queryByRole("button", { name: "Use built-in wording" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Message when the details are not known (English)")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Title is too long")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
