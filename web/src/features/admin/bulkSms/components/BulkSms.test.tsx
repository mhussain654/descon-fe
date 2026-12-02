import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adminBulkSmsClient } from "../../../../lib/admin-bulk-sms-client";
import type { BulkSmsBatch, BulkSmsCandidatesResult } from "../../../../lib/admin-bulk-sms-client";
import { ADMIN, FINANCE, renderWithStaff, signInAs } from "../../bulkCalls/components/bulkCallTestSupport";
import { BulkSmsBatchDetail } from "./BulkSmsBatchDetail";
import { BulkSmsBatchList } from "./BulkSmsBatchList";
import { BulkSmsPlanner } from "./BulkSmsPlanner";

vi.mock("../../../../lib/admin-bulk-sms-client", () => ({
  adminBulkSmsClient: {
    listTemplates: vi.fn(),
    listCandidates: vi.fn(),
    startBatch: vi.fn(),
    listBatches: vi.fn(),
    getBatch: vi.fn(),
  },
}));

const client = vi.mocked(adminBulkSmsClient);

afterEach(() => {
  Object.values(client).forEach((fn) => fn.mockReset());
});

function candidatesResult(overrides: Partial<BulkSmsCandidatesResult> = {}): BulkSmsCandidatesResult {
  return {
    candidates: [
      { id: "c1", fullName: "Ahmed Khan", registrationNumber: "500001", mobileNumberMasked: "+92300*****12", smsState: "not_sent" },
      { id: "c2", fullName: "Bilal Raza", mobileNumberMasked: "+92301*****34", smsState: "sent", lastSms: { status: "sent", createdAt: "2026-11-30T08:00:00Z", sentAt: "2026-11-30T08:00:03Z" } },
    ],
    pagination: { page: 1, perPage: 25, totalCount: 2, totalPages: 1 },
    summary: { matching: 340, sent: 140, remaining: 200 },
    batchLimit: 500,
    perMinute: 20,
    ...overrides,
  };
}

function batch(overrides: Partial<BulkSmsBatch> = {}): BulkSmsBatch {
  return {
    id: "batch-1",
    messageCode: "kit_reminder",
    messageName: "Kit reminder",
    workflowStageCode: "verified",
    filters: {},
    requestedLimit: 200,
    selectedCount: 200,
    counts: { pending: 150, sent: 40, skipped: 7, failed: 3 },
    sendIntervalSeconds: 3,
    sendsUntil: "2026-12-01T09:10:00Z",
    createdBy: { id: "staff-1", role: "developer", name: null },
    createdAt: "2026-12-01T09:00:00Z",
    ...overrides,
  };
}

async function renderPlanner() {
  client.listTemplates.mockResolvedValue([
    { messageCode: "registered", locales: ["en"], variables: [] },
    { messageCode: "kit_reminder", name: "Kit reminder", locales: ["en", "ur"], variables: ["name", "country"] },
  ]);
  renderWithStaff(await signInAs(ADMIN), <BulkSmsPlanner />);
  await screen.findByRole("option", { name: "Kit reminder" });
}

describe("BulkSmsPlanner", () => {
  it("asks for a message first, and says in a few words what each filter does", async () => {
    await renderPlanner();

    expect(screen.getByText("Choose a message to see the candidates.")).toBeInTheDocument();
    expect(client.listCandidates).not.toHaveBeenCalled();
    expect(screen.getByText("The send.pk template that is sent")).toBeInTheDocument();
    expect(screen.getByText("Who is listed and texted")).toBeInTheDocument();
  });

  it("lists the candidates with their SMS state, the totals and the pace, then sends the next batch", async () => {
    client.listCandidates.mockResolvedValue(candidatesResult());
    client.startBatch.mockResolvedValue(batch());
    await renderPlanner();

    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "kit_reminder" } });
    fireEvent.change(screen.getByLabelText("Workflow stage"), { target: { value: "verified" } });

    expect(screen.getByText("Fills in: Candidate name, Country")).toBeInTheDocument();
    expect(await screen.findByText("Ahmed Khan")).toBeInTheDocument();
    expect(screen.getByText("Not sent")).toBeInTheDocument();
    expect(screen.getByText("About 20 SMS a minute, so this takes about 10 min.")).toBeInTheDocument();
    await waitFor(() => expect(client.listCandidates).toHaveBeenLastCalledWith(expect.objectContaining({ messageCode: "kit_reminder", stageCode: "verified", sent: "not_sent" })));

    fireEvent.click(screen.getByRole("button", { name: "Send to next 200" }));
    fireEvent.click(screen.getByRole("button", { name: "Start sending" }));

    await waitFor(() =>
      expect(client.startBatch).toHaveBeenCalledWith(
        expect.objectContaining({ messageCode: "kit_reminder", stageCode: "verified", limit: 200, idempotencyKey: expect.stringMatching(/^admin-bulk-sms-/) })
      )
    );
    expect(await screen.findByText("Bulk SMS started")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View results" })).toHaveAttribute("href", "/admin/bulk-sms/batch-1");
  });

  it("sends again to those last sent before the chosen day, and keeps the key when retrying", async () => {
    client.listCandidates.mockResolvedValue(candidatesResult());
    client.startBatch.mockRejectedValueOnce({ code: "NETWORK_ERROR" }).mockResolvedValueOnce(batch());
    await renderPlanner();
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "registered" } });
    expect(screen.getByText("Fixed text, nothing filled in")).toBeInTheDocument();
    await screen.findByText("Ahmed Khan");

    fireEvent.change(screen.getByLabelText("Show"), { target: { value: "sent" } });
    fireEvent.change(screen.getByLabelText("Send again if last sent before"), { target: { value: "2026-11-20" } });
    await waitFor(() => expect(client.listCandidates).toHaveBeenLastCalledWith(expect.objectContaining({ sent: "sent", sentBefore: "2026-11-20" })));

    fireEvent.click(await screen.findByRole("button", { name: "Send again: next 200" }));
    fireEvent.click(screen.getByRole("button", { name: "Start sending" }));
    await waitFor(() => expect(client.startBatch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Start sending" }));
    await waitFor(() => expect(client.startBatch).toHaveBeenCalledTimes(2));

    const [first, second] = client.startBatch.mock.calls.map(([input]) => input);
    expect(first).toMatchObject({ sent: "sent", sentBefore: "2026-11-20" });
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
  });

  it("shows the server's message when nobody is left to send to", async () => {
    client.listCandidates.mockResolvedValue(candidatesResult());
    client.startBatch.mockRejectedValue({ code: "NOTHING_TO_SEND", message: "No one is left." });
    await renderPlanner();
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "registered" } });

    fireEvent.click(await screen.findByRole("button", { name: "Send to next 200" }));
    fireEvent.click(screen.getByRole("button", { name: "Start sending" }));

    expect(await screen.findByText("No one is left.")).toBeInTheDocument();
  });

  it("shows the forbidden state to staff without send_bulk_sms", async () => {
    client.listTemplates.mockRejectedValue({ code: "FORBIDDEN" });
    renderWithStaff(await signInAs(FINANCE), <BulkSmsPlanner />);

    expect(await screen.findByText("Access restricted")).toBeInTheDocument();
  });
});

describe("BulkSmsBatchList and BulkSmsBatchDetail", () => {
  it("lists recent batches with their progress", async () => {
    client.listBatches.mockResolvedValue([batch()]);
    renderWithStaff(await signInAs(ADMIN), <BulkSmsBatchList />);

    expect(await screen.findByText("Kit reminder")).toBeInTheDocument();
    expect(screen.getByText("40 sent, 150 waiting, 7 skipped, 3 failed")).toBeInTheDocument();
  });

  it("shows each candidate's SMS and why one failed", async () => {
    client.getBatch.mockResolvedValue(
      batch({
        counts: { pending: 0, sent: 1, skipped: 0, failed: 1 },
        items: [
          { id: "d1", candidate: { id: "c1", fullName: "Ahmed Khan", mobileNumberMasked: "+92300*****12" }, status: "sent", locale: "en", sentAt: "2026-12-01T09:00:03Z" },
          { id: "d2", candidate: { id: "c2", fullName: "Bilal Raza", mobileNumberMasked: "+92301*****34" }, status: "failed", errorCode: "invalid_recipient", locale: "ur" },
        ],
      })
    );
    renderWithStaff(await signInAs(ADMIN), <BulkSmsBatchDetail batchId="batch-1" />);

    expect(await screen.findByText("Bilal Raza")).toBeInTheDocument();
    expect(screen.getByText("Invalid mobile number")).toBeInTheDocument();
    expect(client.getBatch).toHaveBeenCalledWith("batch-1");
  });
});
