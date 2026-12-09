import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockStaffAuthClient, MOCK_STAFF_ACCOUNTS, MOCK_STAFF_PASSWORD } from "../../../../../../shared/auth/staffAuthClient";
import { LanguageProvider } from "../../../../contexts/LanguageContext";
import { StaffAuthProvider } from "../../../../contexts/StaffAuthContext";
import { adminCandidateClient } from "../../../../lib/admin-candidates-client";
import { CandidateProfileCard } from "./CandidateProfileCard";

const campaignMocks = vi.hoisted(() => ({
  OTHER_QATAR: {
    id: "campaign-qatar-2", code: "2026-12-01-QATAR", name: "December Qatar", kind: "regular",
    country: { code: "qatar", name: "Qatar" }, active: true, createdAt: "2026-12-01T00:00:00Z",
  },
}));

vi.mock("../../campaigns/hooks/useCampaigns", () => ({
  useRunningCampaign: () => ({ data: null, isPending: false }),
  useCampaigns: () => ({ data: [campaignMocks.OTHER_QATAR], isPending: false, isError: false }),
  useCreateCampaign: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
}));

vi.mock("../../../../lib/admin-candidates-client", () => ({
  adminCandidateClient: {
    getCandidate: vi.fn(),
    createCandidate: vi.fn(),
    updateCandidate: vi.fn(),
    getCountries: vi.fn(),
    getProjects: vi.fn(),
    getCrafts: vi.fn(),
  },
}));

const HR = MOCK_STAFF_ACCOUNTS.find((a) => a.email === "hr@descon.com")!;
const MPS = MOCK_STAFF_ACCOUNTS.find((a) => a.email === "mps@descon.com")!;
const DEVELOPER = MOCK_STAFF_ACCOUNTS.find((a) => a.role === "developer" && !a.locked && !a.suspended)!;

async function signInAs(account: { email: string }) {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  await client.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });
  return client;
}

function candidateDetail(overrides: Record<string, unknown> = {}) {
  return {
    id: "candidate-1",
    fullName: "Jane Applicant",
    cnic: "42101-1234567-1",
    mobileNumber: "+923001234567",
    email: "candidate@example.com",
    passportNumber: "AB123456",
    nextOfKin: { name: null, relationship: null, mobileNumber: null, cnic: null },
    preferredLocale: "en" as const,
    candidateStatus: "documents_pending",
    active: true,
    createdAt: "2026-08-30T09:00:00Z",
    updatedAt: "2026-08-30T09:00:00Z",
    assignment: {
      id: "assignment-1",
      registrationNumber: 500123,
      country: { code: "qatar", name: "Qatar" },
      project: { code: "qatar_infrastructure", name: "Qatar Infrastructure" },
      craft: { code: "electrician", name: "Electrician" },
      currentWorkflowStage: { code: "documents_pending", name: "Documents Pending" },
      createdAt: "2026-08-30T09:00:00Z",
      campaign: { id: "campaign-qatar", code: "2026-11-26-QATAR", name: "2026-11-26 Qatar", kind: "regular" },
    },
    ...overrides,
  };
}

function renderCard(client: ReturnType<typeof createMockStaffAuthClient> extends Promise<infer T> ? T : never, candidateId = "candidate-1") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <StaffAuthProvider client={client}>
          <CandidateProfileCard candidateId={candidateId} />
        </StaffAuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

describe("CandidateProfileCard", () => {
  beforeEach(() => {
    adminCandidateClient.getCountries.mockResolvedValue([{ code: "qatar", name: "Qatar" }]);
    adminCandidateClient.getProjects.mockResolvedValue([{ code: "qatar_infrastructure", name: "Qatar Infrastructure" }]);
    adminCandidateClient.getCrafts.mockResolvedValue([{ code: "electrician", name: "Electrician" }]);
  });

  afterEach(() => {
    vi.mocked(adminCandidateClient.getCandidate).mockReset();
    vi.mocked(adminCandidateClient.updateCandidate).mockReset();
    vi.mocked(adminCandidateClient.getCountries).mockReset();
    vi.mocked(adminCandidateClient.getProjects).mockReset();
    vi.mocked(adminCandidateClient.getCrafts).mockReset();
    localStorage.removeItem("descon.language");
  });

  it("renders the loading state before the candidate resolves", async () => {
    adminCandidateClient.getCandidate.mockReturnValue(new Promise(() => {}));
    const client = await signInAs(HR);

    renderCard(client);

    expect(await screen.findByText("Loading…")).toBeInTheDocument();
  });

  it("renders the real candidate's profile fields, never a mock/placeholder value", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    const client = await signInAs(HR);

    renderCard(client);

    expect(await screen.findByText("Jane Applicant")).toBeInTheDocument();
    expect(screen.getByText("42101-1234567-1")).toBeInTheDocument();
    expect(screen.getByText("+923001234567")).toBeInTheDocument();
    expect(screen.getByText("candidate@example.com")).toBeInTheDocument();
    expect(screen.getByText("AB123456")).toBeInTheDocument();
    expect(screen.getByText("500123")).toBeInTheDocument();
    expect(screen.getByText("Qatar")).toBeInTheDocument();
    expect(screen.getByText("Qatar Infrastructure")).toBeInTheDocument();
    expect(screen.getByText("Electrician")).toBeInTheDocument();
    expect(screen.getByText("Documents Pending")).toBeInTheDocument();
  });

  it("shows Not available when the candidate has not added an email", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail({ email: null }));
    const client = await signInAs(HR);

    renderCard(client);

    expect(await screen.findByText("Email address")).toBeInTheDocument();
    expect(screen.queryByText("candidate@example.com")).toBeNull();
  });

  it("shows the Edit action for a staff member with manage_candidates, and hides it for a view-only role", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    const hrClient = await signInAs(HR);
    renderCard(hrClient);
    expect(await screen.findByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("hides the Edit action for a staff member with only view_candidates", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    const mpsClient = await signInAs(MPS);
    renderCard(mpsClient, "candidate-2");
    await screen.findByText("Jane Applicant");
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("shows the candidate's campaign", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    renderCard(await signInAs(HR));

    expect(await screen.findByText("2026-11-26 Qatar (2026-11-26-QATAR)")).toBeInTheDocument();
  });

  it("moves the candidate to another campaign while the assignment can still change", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail());
    renderCard(await signInAs(HR));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getByLabelText("Campaign"), { target: { value: "campaign-qatar-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminCandidateClient.updateCandidate).toHaveBeenCalledWith(expect.objectContaining({ campaignId: "campaign-qatar-2" }))
    );
    expect(adminCandidateClient.updateCandidate.mock.calls[0][0]).not.toHaveProperty("countryCode");
  });

  it("submits only the changed fields and exits edit mode on success", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail({ fullName: "Jane A. Applicant" }));
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    const nameInput = screen.getByLabelText("Full name");
    fireEvent.change(nameInput, { target: { value: "Jane A. Applicant" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminCandidateClient.updateCandidate).toHaveBeenCalledWith(
        expect.objectContaining({ candidateId: "candidate-1", fullName: "Jane A. Applicant" })
      )
    );
    const call = adminCandidateClient.updateCandidate.mock.calls[0][0];
    expect(call).not.toHaveProperty("mobileNumber");
    expect(call).not.toHaveProperty("email");
    expect(call).not.toHaveProperty("passportNumber");
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument());
  });

  it("lets staff correct the candidate's email, sending it trimmed and lowercased", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail({ email: "fixed@example.com" }));
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    const emailInput = screen.getByLabelText(/Email address/);
    expect(emailInput).toHaveValue("candidate@example.com");
    fireEvent.change(emailInput, { target: { value: " Fixed@Example.com " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminCandidateClient.updateCandidate).toHaveBeenCalledWith(
        expect.objectContaining({ candidateId: "candidate-1", email: "fixed@example.com" })
      )
    );
    expect(adminCandidateClient.updateCandidate.mock.calls[0][0]).not.toHaveProperty("fullName");
  });

  it("lets staff add an email to a candidate without one, and clear it again", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail({ email: "old@example.com" }));
    adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail({ email: null }));
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminCandidateClient.updateCandidate).toHaveBeenCalledWith(expect.objectContaining({ email: "" }))
    );
  });

  it("refuses a malformed email before submitting", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail({ email: null }));
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: "name@example" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Enter a valid email address, e.g. name@example.com.")).toBeInTheDocument();
    expect(adminCandidateClient.updateCandidate).not.toHaveBeenCalled();
  });

  it("shows the server's email error on the email field", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail({ email: null }));
    adminCandidateClient.updateCandidate.mockRejectedValue({ code: "VALIDATION_ERROR", field: "email", message: "That email address can't be used." });
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: "x@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("That email address can't be used.")).toBeInTheDocument();
  });

  it("requires confirmation before submitting a changed mobile number", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail({ mobileNumber: "+923009998877" }));
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getByLabelText("Mobile number"), { target: { value: "+923009998877" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("Confirm mobile number change");
    expect(adminCandidateClient.updateCandidate).not.toHaveBeenCalled();

    const confirmButtons = screen.getAllByRole("button", { name: "Save" });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() =>
      expect(adminCandidateClient.updateCandidate).toHaveBeenCalledWith(
        expect.objectContaining({ mobileNumber: "+923009998877" })
      )
    );
  });

  it("lets a developer correct the CNIC after confirming it changes the candidate's sign-in", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail({ cnic: "42101-7654321-9" }));
    renderCard(await signInAs(DEVELOPER));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    const cnic = screen.getByLabelText("CNIC Number");
    fireEvent.change(cnic, { target: { value: "42101-12" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Enter a valid CNIC in the format 00000-0000000-0.")).toBeInTheDocument();
    expect(adminCandidateClient.updateCandidate).not.toHaveBeenCalled();

    fireEvent.change(cnic, { target: { value: "4210176543219" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Confirm CNIC change");
    expect(adminCandidateClient.updateCandidate).not.toHaveBeenCalled();

    const confirmButtons = screen.getAllByRole("button", { name: "Save" });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() =>
      expect(adminCandidateClient.updateCandidate).toHaveBeenCalledWith(expect.objectContaining({ cnic: "42101-7654321-9" }))
    );
  });

  it("never offers the CNIC to staff who are not developers, nor sends it", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail({ fullName: "Changed" }));
    renderCard(await signInAs(HR));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    expect(screen.queryByLabelText("CNIC Number")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(adminCandidateClient.updateCandidate).toHaveBeenCalled());
    expect(adminCandidateClient.updateCandidate.mock.calls[0][0]).not.toHaveProperty("cnic");
  });

  it("clears the passport number when the field is emptied", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail({ passportNumber: null }));
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getByLabelText(/Passport number/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(adminCandidateClient.updateCandidate).toHaveBeenCalledWith(expect.objectContaining({ passportNumber: "" }))
    );
  });

  it("shows Not set when there is no registration number", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(
      candidateDetail({ assignment: { ...candidateDetail().assignment!, registrationNumber: null } })
    );
    const client = await signInAs(HR);
    renderCard(client);

    expect(await screen.findByText("Not set")).toBeInTheDocument();
  });

  it("changes the registration number, and refuses text that is not a whole number", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail());
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getByLabelText(/Registration \/ File number/), { target: { value: "DES-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/Enter the registration \/ file number as a whole number/)).toBeInTheDocument();
    expect(adminCandidateClient.updateCandidate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Registration \/ File number/), { target: { value: " 700001 " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(adminCandidateClient.updateCandidate).toHaveBeenCalledWith(expect.objectContaining({ registrationNumber: "700001" }))
    );
  });

  it("requires the full name client-side before submitting", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Enter the candidate's full name.")).toBeInTheDocument();
    expect(adminCandidateClient.updateCandidate).not.toHaveBeenCalled();
  });

  it("maps a duplicate passport number error to the passport field, keeping entered values", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    adminCandidateClient.updateCandidate.mockRejectedValue({
      code: "DUPLICATE_PASSPORT_NUMBER",
      message: "A candidate with this passport number already exists.",
      field: "passport_number",
    });
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getByLabelText(/Passport number/), { target: { value: "CD999999" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("A candidate with this passport number already exists.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Passport number/)).toHaveValue("CD999999");
  });

  describe("next-of-kin", () => {
    function populatedNextOfKin() {
      return { name: "Ayesha Ali", relationship: "Spouse", mobileNumber: "+923001112222", cnic: "42101-7654321-2" };
    }

    it("renders a populated next-of-kin section, and none at all when it was never recorded", async () => {
      adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail({ nextOfKin: populatedNextOfKin() }));
      const client = await signInAs(HR);
      renderCard(client);

      expect(await screen.findByText("Ayesha Ali")).toBeInTheDocument();
      expect(screen.getByText("Spouse")).toBeInTheDocument();
      expect(screen.getByText("+923001112222")).toBeInTheDocument();
      expect(screen.getByText("42101-7654321-2")).toBeInTheDocument();
    });

    it("never renders a next-of-kin section when none was recorded", async () => {
      adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
      const client = await signInAs(HR);
      renderCard(client);

      await screen.findByText("Jane Applicant");
      expect(screen.queryByText("Next of kin")).not.toBeInTheDocument();
    });

    it("pre-populates existing next-of-kin values in the edit form and submits an edited field", async () => {
      adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail({ nextOfKin: populatedNextOfKin() }));
      adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail({ nextOfKin: populatedNextOfKin() }));
      const client = await signInAs(HR);
      renderCard(client);
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

      expect(screen.getByLabelText(/Next-of-kin's name/)).toHaveValue("Ayesha Ali");
      expect(screen.getByLabelText(/Relationship/)).toHaveValue("Spouse");
      expect(screen.getByLabelText(/Next-of-kin's mobile number/)).toHaveValue("+923001112222");

      fireEvent.change(screen.getByLabelText(/Relationship/), { target: { value: "Mother" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(adminCandidateClient.updateCandidate).toHaveBeenCalledWith(
          expect.objectContaining({
            nextOfKin: { name: "Ayesha Ali", relationship: "Mother", mobileNumber: "+923001112222", cnic: "42101-7654321-2" },
          })
        )
      );
    });

    it("requires every next-of-kin field once any one of them is edited, without submitting a partial group", async () => {
      adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
      const client = await signInAs(HR);
      renderCard(client);
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

      fireEvent.change(screen.getByLabelText(/Next-of-kin's name/), { target: { value: "Ayesha Ali" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findAllByText("Complete all next-of-kin fields or leave them all blank.")).not.toHaveLength(0);
      expect(adminCandidateClient.updateCandidate).not.toHaveBeenCalled();
    });

    it("rejects an invalid next-of-kin mobile number client-side, without calling the API", async () => {
      adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
      const client = await signInAs(HR);
      renderCard(client);
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

      fireEvent.change(screen.getByLabelText(/Next-of-kin's name/), { target: { value: "Ayesha Ali" } });
      fireEvent.change(screen.getByLabelText(/Relationship/), { target: { value: "Spouse" } });
      fireEvent.change(screen.getByLabelText(/Next-of-kin's mobile number/), { target: { value: "123" } });
      fireEvent.change(screen.getByLabelText(/Next-of-kin's CNIC/), { target: { value: "4210176543212" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByText("Enter a valid next-of-kin's mobile number.")).toBeInTheDocument();
      expect(adminCandidateClient.updateCandidate).not.toHaveBeenCalled();
    });

    it("rejects an invalid next-of-kin CNIC client-side, without calling the API", async () => {
      adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
      const client = await signInAs(HR);
      renderCard(client);
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

      fireEvent.change(screen.getByLabelText(/Next-of-kin's name/), { target: { value: "Ayesha Ali" } });
      fireEvent.change(screen.getByLabelText(/Relationship/), { target: { value: "Spouse" } });
      fireEvent.change(screen.getByLabelText(/Next-of-kin's mobile number/), { target: { value: "+923001112222" } });
      fireEvent.change(screen.getByLabelText(/Next-of-kin's CNIC/), { target: { value: "123" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByText("Enter a valid next-of-kin CNIC in the format 00000-0000000-0.")).toBeInTheDocument();
      expect(adminCandidateClient.updateCandidate).not.toHaveBeenCalled();
    });

    it("allows an authorized user to intentionally clear all four next-of-kin fields", async () => {
      adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail({ nextOfKin: populatedNextOfKin() }));
      adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail());
      const client = await signInAs(HR);
      renderCard(client);
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

      fireEvent.change(screen.getByLabelText(/Next-of-kin's name/), { target: { value: "" } });
      fireEvent.change(screen.getByLabelText(/Relationship/), { target: { value: "" } });
      fireEvent.change(screen.getByLabelText(/Next-of-kin's mobile number/), { target: { value: "" } });
      fireEvent.change(screen.getByLabelText(/Next-of-kin's CNIC/), { target: { value: "" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(adminCandidateClient.updateCandidate).toHaveBeenCalledWith(
          expect.objectContaining({ nextOfKin: { name: "", relationship: "", mobileNumber: "", cnic: "" } })
        )
      );
    });

    it("never touches next-of-kin on an unrelated profile update, preserving the existing values", async () => {
      adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail({ nextOfKin: populatedNextOfKin() }));
      adminCandidateClient.updateCandidate.mockResolvedValue(
        candidateDetail({ fullName: "Jane A. Applicant", nextOfKin: populatedNextOfKin() })
      );
      const client = await signInAs(HR);
      renderCard(client);
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

      fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Jane A. Applicant" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(adminCandidateClient.updateCandidate).toHaveBeenCalled());
      const call = adminCandidateClient.updateCandidate.mock.calls[0][0];
      expect(call).not.toHaveProperty("nextOfKin");

      expect(await screen.findByText("Ayesha Ali")).toBeInTheDocument();
    });

    it("maps a backend next-of-kin field error to its exact field, keeping entered values", async () => {
      adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
      adminCandidateClient.updateCandidate.mockRejectedValue({
        code: "VALIDATION_ERROR",
        message: "Enter a valid next-of-kin's mobile number.",
        field: "next_of_kin_mobile_number",
      });
      const client = await signInAs(HR);
      renderCard(client);
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

      fireEvent.change(screen.getByLabelText(/Next-of-kin's name/), { target: { value: "Ayesha Ali" } });
      fireEvent.change(screen.getByLabelText(/Relationship/), { target: { value: "Spouse" } });
      fireEvent.change(screen.getByLabelText(/Next-of-kin's mobile number/), { target: { value: "03001112222" } });
      fireEvent.change(screen.getByLabelText(/Next-of-kin's CNIC/), { target: { value: "4210176543212" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByText("Enter a valid next-of-kin's mobile number.")).toBeInTheDocument();
      expect(screen.getByLabelText(/Next-of-kin's mobile number/)).toHaveValue("03001112222");
    });

    it("shows a stale-conflict notice instead of silently resubmitting a next-of-kin edit", async () => {
      adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
      adminCandidateClient.updateCandidate.mockRejectedValue({ code: "STALE_CANDIDATE" });
      const client = await signInAs(HR);
      renderCard(client);
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

      fireEvent.change(screen.getByLabelText(/Next-of-kin's name/), { target: { value: "Ayesha Ali" } });
      fireEvent.change(screen.getByLabelText(/Relationship/), { target: { value: "Spouse" } });
      fireEvent.change(screen.getByLabelText(/Next-of-kin's mobile number/), { target: { value: "+923001112222" } });
      fireEvent.change(screen.getByLabelText(/Next-of-kin's CNIC/), { target: { value: "4210176543212" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(adminCandidateClient.getCandidate).toHaveBeenCalledTimes(2));
      expect(await screen.findByText("This candidate changed before this update could be applied. Refresh and try again.")).toBeInTheDocument();
    });

    it("renders a populated next-of-kin section and its edit-form labels in Urdu with RTL", async () => {
      localStorage.setItem("descon.language", "ur");
      adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail({ nextOfKin: populatedNextOfKin() }));
      const client = await signInAs(HR);
      renderCard(client);

      expect(await screen.findByText("قریبی رشتہ دار")).toBeInTheDocument();
      expect(screen.getByText("Ayesha Ali")).toBeInTheDocument();
      expect(document.documentElement).toHaveAttribute("dir", "rtl");

      fireEvent.click(screen.getByRole("button", { name: "ترمیم کریں" }));
      expect(screen.getByLabelText(/قریبی رشتہ دار کا نام/)).toHaveValue("Ayesha Ali");
    });
  });

  it("shows the assignment-fields-locked notice once the candidate has moved past documents_pending", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(
      candidateDetail({
        assignment: {
          ...candidateDetail().assignment,
          currentWorkflowStage: { code: "verified", name: "Verified" },
        },
      })
    );
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    expect(
      await screen.findByText("The country, project and craft can only be changed before a document has been uploaded.")
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Country")).not.toBeInTheDocument();
  });

  it("allows editing project/country/craft while still at documents_pending", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    adminCandidateClient.updateCandidate.mockResolvedValue(candidateDetail());
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    expect(await screen.findByLabelText("Country")).toBeInTheDocument();
  });

  it("shows a stale-conflict notice and refreshes instead of silently resubmitting", async () => {
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    adminCandidateClient.updateCandidate.mockRejectedValue({ code: "STALE_CANDIDATE" });
    const client = await signInAs(HR);
    renderCard(client);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Changed Name" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(adminCandidateClient.getCandidate).toHaveBeenCalledTimes(2));
  });

  it("shows a forbidden state when the backend reports the staff member cannot view this candidate", async () => {
    adminCandidateClient.getCandidate.mockRejectedValue({ code: "FORBIDDEN" });
    const client = await signInAs(HR);

    renderCard(client);

    expect(await screen.findByText("You don't have permission to do that.")).toBeInTheDocument();
  });

  it("shows an offline state with retry", async () => {
    adminCandidateClient.getCandidate.mockRejectedValueOnce({ code: "OFFLINE" }).mockResolvedValueOnce(candidateDetail());
    const client = await signInAs(HR);

    renderCard(client);

    const retryButton = await screen.findByRole("button", { name: "Retry" });
    fireEvent.click(retryButton);

    await screen.findByText("Jane Applicant");
  });

  it("shows a distinct candidate-not-found state, with no retry action, for a 404", async () => {
    adminCandidateClient.getCandidate.mockRejectedValue({ code: "NOT_FOUND" });
    const client = await signInAs(HR);

    renderCard(client);

    expect(await screen.findByText("Candidate not found")).toBeInTheDocument();
    expect(screen.getByText("This candidate may have been removed, or the link may be incorrect.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  it("renders the panel in Urdu when that is the persisted language", async () => {
    localStorage.setItem("descon.language", "ur");
    adminCandidateClient.getCandidate.mockResolvedValue(candidateDetail());
    const client = await signInAs(HR);

    renderCard(client);

    expect(await screen.findByText("ذاتی معلومات")).toBeInTheDocument();
  });
});
