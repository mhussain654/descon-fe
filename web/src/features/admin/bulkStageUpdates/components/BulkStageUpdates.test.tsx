import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminBulkStageUpdatesClient } from "../../../../lib/admin-bulk-stage-updates-client";
import type {
  BulkStageCandidate,
  BulkStageCandidatePage,
  BulkStageFilters,
  BulkStagePreview,
  BulkStageUpdate,
} from "../../../../lib/admin-bulk-stage-updates-client";
import { ADMIN, renderWithStaff, signInAs } from "../../bulkCalls/components/bulkCallTestSupport";
import { BulkStageUpdatesPage } from "./BulkStageUpdatesPage";

vi.mock("../../../../lib/admin-bulk-stage-updates-client", () => ({
  adminBulkStageUpdatesClient: { listCandidates: vi.fn(), preview: vi.fn(), create: vi.fn(), list: vi.fn(), get: vi.fn() },
}));
vi.mock("../../../../lib/admin-candidates-client", () => ({
  adminCandidateClient: {
    getCountries: vi.fn(() => Promise.resolve([])),
    getCrafts: vi.fn(() => Promise.resolve([{ code: "mason", name: "Mason" }])),
  },
}));

const client = vi.mocked(adminBulkStageUpdatesClient);
const MOVE = ["bulk_update_workflow_stage", "view_bulk_stage_updates"];

function candidate(overrides: Partial<BulkStageCandidate> = {}): BulkStageCandidate {
  return {
    id: "c1",
    fullName: "Ahmed Khan",
    cnic: "35202-1234567-1",
    mobileNumber: "03001234567",
    passportNumber: "AB1234567",
    registrationNumber: "500123",
    currentStage: { code: "medical_appointment", name: "Medical appointment" },
    onboardingFee: { amount: "26800.00", voucherAmount: "26860.00", ownFee: false },
    movable: true,
    ...overrides,
  };
}

const EMPTY: BulkStageCandidatePage = {
  fromStages: [],
  nextStages: [],
  candidates: [],
  page: 1,
  totalPages: 1,
  totals: { candidateCount: 0, movableCount: 0, heldCount: 0 },
  fields: [],
  maxCandidates: 100,
};

const FIT_FIELDS: BulkStageCandidatePage["fields"] = [
  { name: "medical_outcome_code", type: "enum", required: true, values: ["fit", "unfit"], defaultValue: "fit" },
  { name: "medical_result_date", type: "iso_date", required: true, values: [], defaultValue: "2026-12-11" },
];

function serve(rows: BulkStageCandidate[]) {
  client.listCandidates.mockImplementation(async (filters: BulkStageFilters) => {
    if (!filters.stageCode) return { ...EMPTY, fromStages: [{ code: "medical_appointment", name: "Medical appointment" }] };
    const next = { ...EMPTY, nextStages: [{ code: "medical_fit", name: "Medically fit", actionType: "medical_outcome", count: rows.length }] };
    if (!filters.toStageCode) return next;
    const held = rows.filter((row) => !row.movable).length;
    return {
      ...next,
      toStage: { code: "medical_fit", name: "Medically fit" },
      candidates: rows,
      totals: { candidateCount: rows.length, movableCount: rows.length - held, heldCount: held },
      fields: FIT_FIELDS,
    };
  });
}

const PREVIEW: BulkStagePreview = {
  fromStage: { code: "medical_appointment", name: "Medical appointment" },
  toStage: { code: "medical_fit", name: "Medically fit", actionType: "medical_outcome" },
  evidence: { medical_outcome_code: "fit", medical_result_date: "2026-12-11" },
  candidateCount: 2,
  movableCount: 2,
  skipped: [],
  staysAtStage: false,
  thenMovesTo: [{ code: "fee_pending", name: "Fee pending" }],
  feeVoucher: {
    candidateCount: 2,
    notReadyCount: 0,
    feeAmount: "26800.00",
    kuickpayFee: "60.00",
    voucherAmount: "26860.00",
    ownFeeCandidates: [{ id: "c2", fullName: "Bilal Raza", voucherAmount: "20060.00" }],
  },
};

function update(overrides: Partial<BulkStageUpdate> = {}): BulkStageUpdate {
  return {
    id: "b1",
    status: "completed",
    createdBy: { id: "u1", role: "developer", name: "Adil" },
    fromStage: { code: "medical_appointment", name: "Medical appointment" },
    toStage: { code: "medical_fit", name: "Medically fit" },
    evidence: {},
    candidateCount: 2,
    movedCount: 1,
    skippedCount: 1,
    processedCount: 2,
    createdAt: "2026-12-11T09:00:00Z",
    items: [
      { candidate: { id: "c1", fullName: "Ahmed Khan", cnic: "35202-1234567-1" }, status: "moved" },
      { candidate: { id: "c2", fullName: "Bilal Raza", cnic: "35202-7654321-1" }, status: "skipped", skipReason: "workflow_transition_stale" },
    ],
    ...overrides,
  };
}

async function renderPage(rows: BulkStageCandidate[], permissions = MOVE) {
  serve(rows);
  client.list.mockResolvedValue({ updates: [update()], page: 1, totalPages: 1 });
  renderWithStaff(await signInAs(ADMIN, permissions), <BulkStageUpdatesPage />);
}

async function pickStage() {
  const from = await screen.findByLabelText("Current stage");
  await screen.findByRole("option", { name: "Medical appointment" });
  fireEvent.change(from, { target: { value: "medical_appointment" } });
  await screen.findByRole("link", { name: "Ahmed Khan" });
}

beforeEach(() => vi.stubEnv("VITE_API_BASE_URL", "http://localhost:3000/api/v1"));

afterEach(() => {
  Object.values(client).forEach((fn) => fn.mockReset());
  vi.unstubAllEnvs();
});

describe("BulkStageUpdatesPage", () => {
  it("lists the candidates at a stage, every movable one ticked, held ones last and not tickable", async () => {
    await renderPage([
      candidate({ craft: { code: "mason", name: "Mason" } }),
      candidate({ id: "c2", fullName: "Bilal Raza", movable: false, holdReason: "medical_fit_required" }),
    ]);
    await pickStage();

    // The only next stage is picked for you.
    expect(screen.getByLabelText("Move to")).toHaveValue("medical_fit");
    expect(screen.getByRole("checkbox", { name: "Select Ahmed Khan" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Select Bilal Raza" })).toBeDisabled();
    expect(screen.getByText("Not medically fit")).toBeInTheDocument();
    expect(screen.getAllByText("03001234567")).toHaveLength(2);
    expect(screen.getByRole("columnheader", { name: "Craft" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Mason" })).toBeInTheDocument();
    expect(screen.getByText(/^2 at this stage: 1 can move, 1 on hold/)).toBeInTheDocument();
    // Filters and the values to set sit side by side, both on the page at once.
    expect(screen.getByRole("heading", { name: "Values for Medically fit" })).toBeInTheDocument();
    // The form opens with the server's defaults.
    expect(screen.getByLabelText(/Medical outcome|Outcome/)).toHaveValue("fit");
  });

  it("unticks and ticks the page, and keeps a move from starting with nobody ticked", async () => {
    await renderPage([candidate(), candidate({ id: "c2", fullName: "Bilal Raza" })]);
    await pickStage();

    fireEvent.click(screen.getByRole("button", { name: "Unselect all" }));
    expect(screen.getByText("0 of 2 on this page selected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Move 0 selected" }));
    expect(screen.getByText("Select at least one candidate.")).toBeInTheDocument();
    expect(client.preview).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Bilal Raza" }));
    expect(screen.getByText("1 of 2 on this page selected")).toBeInTheDocument();
  });

  it("confirms with the count, the values, the fee voucher and own fees, then moves and shows the result", async () => {
    await renderPage([candidate(), candidate({ id: "c2", fullName: "Bilal Raza", onboardingFee: { amount: "20000.00", voucherAmount: "20060.00", ownFee: true } })]);
    await pickStage();
    client.preview.mockResolvedValue(PREVIEW);
    client.create.mockResolvedValue(update({ status: "queued", movedCount: 0, skippedCount: 0, processedCount: 0, items: [] }));
    client.get.mockResolvedValue(update());

    fireEvent.click(screen.getByRole("button", { name: "Move 2 selected" }));
    const dialog = await screen.findByRole("dialog");

    expect(client.preview).toHaveBeenCalledWith({
      fromStageCode: "medical_appointment",
      toStageCode: "medical_fit",
      candidateIds: ["c1", "c2"],
      evidence: { medical_outcome_code: "fit", medical_result_date: "2026-12-11" },
      note: "",
    });
    expect(within(dialog).getByText("All selected candidates (2) will be moved from Medical appointment to Medically fit.")).toBeInTheDocument();
    expect(within(dialog).getByText(/^2 then move straight on to Fee pending: a fee voucher is created/)).toBeInTheDocument();
    expect(within(dialog).getByText("1 have a fee of their own:")).toBeInTheDocument();
    expect(within(dialog).getByText("Bilal Raza")).toBeInTheDocument();
    expect(within(dialog).queryByText("Ahmed Khan")).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Move 2" }));

    await waitFor(() => expect(client.create).toHaveBeenCalledWith(expect.objectContaining({ candidateIds: ["c1", "c2"] }), expect.stringMatching(/^admin-bulk-stage-update-/)));
    expect(await screen.findByText("1 moved, 1 skipped, of 2")).toBeInTheDocument();
    expect(screen.getByText("Stage changed meanwhile")).toBeInTheDocument();
  });

  it("says who stays behind with no voucher because their documents are not verified", async () => {
    await renderPage([candidate(), candidate({ id: "c2", fullName: "Bilal Raza" })]);
    await pickStage();
    client.preview.mockResolvedValue({
      ...PREVIEW,
      thenMovesTo: [],
      feeVoucher: { ...PREVIEW.feeVoucher!, candidateCount: 0, notReadyCount: 2, ownFeeCandidates: [] },
    });

    fireEvent.click(screen.getByRole("button", { name: "Move 2 selected" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByText("2 stay at Medically fit with no voucher: their documents or bank account are not verified yet.")).toBeInTheDocument();
    expect(within(dialog).queryByText(/then move straight on/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Voucher amount")).not.toBeInTheDocument();
  });

  it("shows the server's message when the preview is refused", async () => {
    await renderPage([candidate()]);
    await pickStage();
    client.preview.mockRejectedValue({ code: "VALIDATION_FAILED", message: "Nobody selected can be moved." });

    fireEvent.click(screen.getByRole("button", { name: "Move 1 selected" }));

    expect(await screen.findByText("Nobody selected can be moved.")).toBeInTheDocument();
  });

  it("shows only the history to staff who may look but not move", async () => {
    await renderPage([candidate()], ["view_bulk_stage_updates"]);

    expect(await screen.findByText("Medical appointment → Medically fit")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Current stage")).not.toBeInTheDocument();
    expect(client.listCandidates).not.toHaveBeenCalled();

    client.get.mockResolvedValue(update());
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(await screen.findByText("Stage changed meanwhile")).toBeInTheDocument();
  });

  it("is forbidden without either permission", async () => {
    await renderPage([], []);

    expect(await screen.findByText("Access restricted")).toBeInTheDocument();
    expect(client.listCandidates).not.toHaveBeenCalled();
  });
});
