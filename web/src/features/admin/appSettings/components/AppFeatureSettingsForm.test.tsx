import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockStaffAuthClient, MOCK_STAFF_ACCOUNTS, MOCK_STAFF_PASSWORD } from "../../../../../../shared/auth/staffAuthClient";
import { LanguageProvider } from "../../../../contexts/LanguageContext";
import { StaffAuthProvider } from "../../../../contexts/StaffAuthContext";
import { adminAppSettingsClient } from "../../../../lib/admin-app-settings-client";
import { AppFeatureSettingsForm } from "./AppFeatureSettingsForm";

vi.mock("../../../../lib/admin-app-settings-client", () => ({
  adminAppSettingsClient: { getAppSettings: vi.fn(), updateAppSettings: vi.fn() },
}));

const ADMIN = MOCK_STAFF_ACCOUNTS.find((account) => account.email === "admin@descon.com")!;

async function signInAs(account: { email: string }) {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  await client.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });
  return client;
}

async function renderForm() {
  const client = await signInAs(ADMIN);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <StaffAuthProvider client={client}>
          <AppFeatureSettingsForm />
        </StaffAuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

function settings(overrides: Record<string, unknown> = {}) {
  const allOn = { cardPayment: true, voucherPayment: true, progressSms: true, automaticCalls: true, bulkCalls: true, documentOcr: true, documentIdentityCheck: true, accessScoping: true, documentApproval: true };
  return {
    enabled: allOn,
    serverReady: { ...allOn, documentOcr: false },
    voucherDueDays: 15,
    voucherGraceDays: 2,
    updatedBy: undefined,
    updatedAt: "2026-10-29T09:00:00Z",
    ...overrides,
  };
}

describe("AppFeatureSettingsForm", () => {
  afterEach(() => {
    vi.mocked(adminAppSettingsClient.getAppSettings).mockReset();
    vi.mocked(adminAppSettingsClient.updateAppSettings).mockReset();
    sessionStorage.clear();
  });

  it("shows each switch, and why a switch that is on may still do nothing", async () => {
    vi.mocked(adminAppSettingsClient.getAppSettings).mockResolvedValue(settings());

    await renderForm();

    expect(await screen.findByRole("switch", { name: "Payment code" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Not set up on the server, so it stays off")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Please pay the fee" })).not.toBeInTheDocument();
  });

  it("saves the switches changed", async () => {
    vi.mocked(adminAppSettingsClient.getAppSettings).mockResolvedValue(settings());
    vi.mocked(adminAppSettingsClient.updateAppSettings).mockResolvedValue(settings());

    await renderForm();
    fireEvent.click(await screen.findByRole("switch", { name: "Payment code" }));
    fireEvent.click(screen.getByRole("switch", { name: "Progress SMS" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminAppSettingsClient.updateAppSettings).toHaveBeenCalledWith({
        enabled: expect.objectContaining({ voucherPayment: false, cardPayment: true, progressSms: false }),
        voucherDueDays: 15,
        voucherGraceDays: 2,
      })
    );
  });

  it("turns limiting staff to their countries and campaigns off", async () => {
    vi.mocked(adminAppSettingsClient.getAppSettings).mockResolvedValue(settings());
    vi.mocked(adminAppSettingsClient.updateAppSettings).mockResolvedValue(settings());

    await renderForm();
    expect(await screen.findByText("Staff access")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Limit staff to their countries and campaigns" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminAppSettingsClient.updateAppSettings).toHaveBeenCalledWith(
        expect.objectContaining({ enabled: expect.objectContaining({ accessScoping: false }) })
      )
    );
  });

  it("saves the voucher due and grace days, and will not save a value out of range", async () => {
    vi.mocked(adminAppSettingsClient.getAppSettings).mockResolvedValue(settings());
    vi.mocked(adminAppSettingsClient.updateAppSettings).mockResolvedValue(settings());

    await renderForm();
    fireEvent.change(await screen.findByLabelText("Grace days after due date"), { target: { value: "16" } });
    expect(screen.getByText("Enter a whole number from 0 to 15.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Grace days after due date"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Days until due date"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminAppSettingsClient.updateAppSettings).toHaveBeenCalledWith(
        expect.objectContaining({ voucherDueDays: 10, voucherGraceDays: 3 })
      )
    );
  });

  it("shows the forbidden state for a staff member without manage_app_settings", async () => {
    vi.mocked(adminAppSettingsClient.getAppSettings).mockRejectedValue({ code: "FORBIDDEN" });

    await renderForm();

    expect(await screen.findByText("Access restricted")).toBeInTheDocument();
  });
});
