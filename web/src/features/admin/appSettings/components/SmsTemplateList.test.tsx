import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockStaffAuthClient, MOCK_STAFF_ACCOUNTS, MOCK_STAFF_PASSWORD } from "../../../../../../shared/auth/staffAuthClient";
import { LanguageProvider } from "../../../../contexts/LanguageContext";
import { StaffAuthProvider } from "../../../../contexts/StaffAuthContext";
import { adminAppSettingsClient } from "../../../../lib/admin-app-settings-client";
import type { SmsTemplate } from "../../../../lib/admin-app-settings-client";
import { SmsTemplateList } from "./SmsTemplateList";

vi.mock("../../../../lib/admin-app-settings-client", () => ({
  adminAppSettingsClient: { listSmsTemplates: vi.fn(), updateSmsTemplate: vi.fn(), createSmsTemplate: vi.fn(), deleteSmsTemplate: vi.fn() },
}));

const DEVELOPER = MOCK_STAFF_ACCOUNTS.find((account) => account.role === "developer")!;

async function renderList() {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  await client.signIn({ email: DEVELOPER.email, password: MOCK_STAFF_PASSWORD });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <StaffAuthProvider client={client}>
          <SmsTemplateList />
        </StaffAuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

function template(overrides: Partial<SmsTemplate> = {}): SmsTemplate {
  return {
    messageCode: "fee_pending",
    custom: false,
    nameEn: null,
    nameUr: null,
    workflowStageCode: null,
    templateIdEn: "20010",
    templateIdUr: null,
    enabled: true,
    canDisable: true,
    variables: ["name", "amount"],
    updatedBy: undefined,
    updatedAt: "2026-10-30T09:00:00Z",
    ...overrides,
  };
}

const OTP = template({ messageCode: "otp", templateIdEn: "11062", canDisable: false, variables: ["code", "minutes"] });

function card(heading: string) {
  return screen.getByRole("heading", { name: heading }).closest("div.h-full") as HTMLElement;
}

describe("SmsTemplateList", () => {
  afterEach(() => {
    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockReset();
    vi.mocked(adminAppSettingsClient.updateSmsTemplate).mockReset();
    vi.mocked(adminAppSettingsClient.createSmsTemplate).mockReset();
    vi.mocked(adminAppSettingsClient.deleteSmsTemplate).mockReset();
    sessionStorage.clear();
  });

  it("adds a custom SMS with its names, template ids, stage and values", async () => {
    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockResolvedValue([OTP]);
    vi.mocked(adminAppSettingsClient.createSmsTemplate).mockResolvedValue(template({ messageCode: "kit_reminder", custom: true }));
    await renderList();

    fireEvent.click(await screen.findByRole("button", { name: "Add SMS" }));
    const form = screen.getByRole("dialog", { name: "New SMS" });
    expect(within(form).queryByLabelText("Code")).not.toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText("Name"), { target: { value: "Kit reminder" } });
    fireEvent.change(within(form).getByLabelText("English template id"), { target: { value: "22001" } });
    fireEvent.change(within(form).getByLabelText("Send automatically"), { target: { value: "on" } });

    expect(within(form).getByText("Choose a stage to send it automatically.")).toBeInTheDocument();
    expect(within(form).getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.change(within(form).getByLabelText("Sent on stage"), { target: { value: "documents_pending" } });
    expect(within(form).getByLabelText("Message type")).toHaveValue("none");
    fireEvent.change(within(form).getByLabelText("Message type"), { target: { value: "name" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminAppSettingsClient.createSmsTemplate).toHaveBeenCalledWith(
        expect.objectContaining({
          nameEn: "Kit reminder", nameUr: "", templateIdEn: "22001",
          enabled: true, workflowStageCode: "documents_pending", customVariables: ["name"],
        })
      )
    );
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "New SMS" })).not.toBeInTheDocument());
  });

  it("closes the new SMS dialog on Cancel without saving", async () => {
    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockResolvedValue([OTP]);
    await renderList();

    fireEvent.click(await screen.findByRole("button", { name: "Add SMS" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "New SMS" })).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(adminAppSettingsClient.createSmsTemplate).not.toHaveBeenCalled();
  });

  it("shows a custom SMS by its own name and stage, and deletes it after confirming", async () => {
    const custom = template({
      messageCode: "kit_reminder", custom: true, nameEn: "Kit reminder", nameUr: "کٹ", workflowStageCode: "documents_pending",
      enabled: true, variables: ["name", "country"],
    });
    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockResolvedValue([custom]);
    vi.mocked(adminAppSettingsClient.deleteSmsTemplate).mockResolvedValue(undefined);
    await renderList();

    const view = card(await screen.findByRole("heading", { name: "Kit reminder" }).then((node) => node.textContent ?? ""));
    expect(within(view).getByText("Added")).toBeInTheDocument();
    expect(within(view).getByText(/Sent on stage: Documents Pending/)).toBeInTheDocument();

    fireEvent.click(within(view).getByRole("button", { name: /Edit/ }));
    expect(screen.getByLabelText("Message type")).toHaveValue("name_country");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" }).at(-1)!);

    await waitFor(() => expect(adminAppSettingsClient.deleteSmsTemplate).toHaveBeenCalledWith("kit_reminder"));
  });

  it("shows each message with its template ids, status and the values its template must use", async () => {
    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockResolvedValue([
      OTP,
      template(),
      template({ messageCode: "visa_issued", templateIdEn: null, variables: ["name"] }),
      template({ messageCode: "visa_rejected", enabled: false, variables: ["name"] }),
    ]);

    await renderList();

    await screen.findByRole("heading", { name: "Please pay the fee" });
    const fee = card("Please pay the fee");
    expect(within(fee).getByText("20010")).toBeInTheDocument();
    expect(within(fee).getByText("Not set")).toBeInTheDocument();
    expect(within(fee).getByText("#amount#")).toBeInTheDocument();
    expect(within(fee).getByText("Automatic")).toBeInTheDocument();
    expect(within(card("Login code (OTP)")).getByText("#code#")).toBeInTheDocument();
    expect(within(card("Visa issued")).getByText("No template: not sent")).toBeInTheDocument();
    expect(within(card("Visa not approved")).getByText("Manual only")).toBeInTheDocument();
  });

  it("explains that only automatic SMS go out on their own and the rest are sent from the candidate page", async () => {
    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockResolvedValue([
      template({ messageCode: "documents_submitted", variables: [] }),
    ]);

    await renderList();

    expect(await screen.findByRole("note")).toHaveTextContent(/sent by hand from the candidate page, on the SMS tab/);
    expect(within(card("All documents submitted for review")).getByText("None")).toBeInTheDocument();
  });

  it("saves new template ids and the switch for a message", async () => {
    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockResolvedValue([template()]);
    vi.mocked(adminAppSettingsClient.updateSmsTemplate).mockResolvedValue(template());

    await renderList();
    fireEvent.click(await screen.findByRole("button", { name: "Edit: Please pay the fee" }));
    fireEvent.change(screen.getByLabelText("English template id"), { target: { value: "20020" } });
    fireEvent.change(screen.getByLabelText("Urdu template id"), { target: { value: "20021" } });
    fireEvent.change(screen.getByLabelText("Send automatically"), { target: { value: "off" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminAppSettingsClient.updateSmsTemplate).toHaveBeenCalledWith("fee_pending", {
        templateIdEn: "20020",
        templateIdUr: "20021",
        enabled: false,
      })
    );
    expect(await screen.findByRole("button", { name: "Edit: Please pay the fee" })).toBeInTheDocument();
  });

  it("never offers to switch off the OTP and never sends a switch for it", async () => {
    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockResolvedValue([OTP]);
    vi.mocked(adminAppSettingsClient.updateSmsTemplate).mockResolvedValue(OTP);

    await renderList();
    fireEvent.click(await screen.findByRole("button", { name: "Edit: Login code (OTP)" }));

    expect(screen.queryByLabelText("Send automatically")).not.toBeInTheDocument();
    expect(screen.getByText(/Always on: candidates need it to log in/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(adminAppSettingsClient.updateSmsTemplate).toHaveBeenCalledWith("otp", { templateIdEn: "11062", templateIdUr: "" })
    );
  });

  it("shows the server's message when a template id is rejected, and stays in edit mode", async () => {
    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockResolvedValue([template()]);
    vi.mocked(adminAppSettingsClient.updateSmsTemplate).mockRejectedValue({ code: "VALIDATION_FAILED", message: "Template id is invalid" });

    await renderList();
    fireEvent.click(await screen.findByRole("button", { name: "Edit: Please pay the fee" }));
    fireEvent.change(screen.getByLabelText("English template id"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Template id is invalid")).toBeInTheDocument();
    expect(screen.getByLabelText("English template id")).toHaveValue("abc");
  });

  it("goes back to the saved values on cancel", async () => {
    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockResolvedValue([template()]);

    await renderList();
    fireEvent.click(await screen.findByRole("button", { name: "Edit: Please pay the fee" }));
    fireEvent.change(screen.getByLabelText("English template id"), { target: { value: "999" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByText("20010")).toBeInTheDocument();
    expect(adminAppSettingsClient.updateSmsTemplate).not.toHaveBeenCalled();
  });

  it("shows the empty state when there are no rows, and the forbidden state for a non-developer", async () => {
    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockResolvedValueOnce([]);
    const { unmount } = await renderList();
    expect(await screen.findByText("No SMS messages yet")).toBeInTheDocument();
    unmount();

    vi.mocked(adminAppSettingsClient.listSmsTemplates).mockRejectedValueOnce({ code: "FORBIDDEN" });
    await renderList();
    expect(await screen.findByText("Access restricted")).toBeInTheDocument();
  });
});
