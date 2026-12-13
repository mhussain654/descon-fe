import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminDocumentDownloadsClient } from "../../../../lib/admin-document-downloads-client";
import type { DocumentDownload, DocumentDownloadCandidate, DocumentDownloadCandidatePage } from "../../../../lib/admin-document-downloads-client";
import { adminCandidateClient } from "../../../../lib/admin-candidates-client";
import { adminCampaignClient } from "../../../../lib/admin-campaigns-client";
import { ADMIN, renderWithStaff, signInAs } from "../../bulkCalls/components/bulkCallTestSupport";
import { toast } from "../../../../design-system";
import { triggerBlobDownload } from "../../reports/triggerBlobDownload";
import { CandidateDocumentsArchiveButton } from "./CandidateDocumentsArchiveButton";
import { DocumentDownloadsPage } from "./DocumentDownloadsPage";
import { openDownloadLink } from "./downloadLink";

vi.mock("../../../../lib/admin-document-downloads-client", () => ({
  adminDocumentDownloadsClient: {
    listCandidates: vi.fn(),
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    access: vi.fn(),
    retry: vi.fn(),
    remove: vi.fn(),
    candidateArchive: vi.fn(),
  },
}));
vi.mock("../../../../lib/admin-candidates-client", () => ({
  adminCandidateClient: {
    getCountries: vi.fn(() => Promise.resolve([{ code: "qatar", name: "Qatar" }])),
    getCrafts: vi.fn(() => Promise.resolve([{ code: "mason", name: "Mason" }])),
  },
}));
vi.mock("../../../../lib/admin-campaigns-client", () => ({ adminCampaignClient: { getRunningCampaign: vi.fn() } }));
vi.mock("./downloadLink", () => ({ openDownloadLink: vi.fn() }));
vi.mock("../../reports/triggerBlobDownload", () => ({ triggerBlobDownload: vi.fn() }));

const client = vi.mocked(adminDocumentDownloadsClient);
const MB = 1024 * 1024;

function candidate(overrides: Partial<DocumentDownloadCandidate> = {}): DocumentDownloadCandidate {
  return {
    id: "c1",
    fullName: "Ahmed Khan",
    cnic: "35202-1234567-1",
    registrationNumber: "500123",
    stageCode: "verified",
    craft: { code: "mason", name: "Mason" },
    documents: { all: { fileCount: 6, byteSize: 9 * MB }, verified: { fileCount: 4, byteSize: 6 * MB } },
    ...overrides,
  };
}

function candidatePage(candidates: DocumentDownloadCandidate[], overrides: Partial<DocumentDownloadCandidatePage> = {}): DocumentDownloadCandidatePage {
  return {
    candidates,
    page: 1,
    totalPages: 1,
    totals: {
      candidateCount: candidates.length,
      all: { candidateCount: candidates.length, fileCount: 10, byteSize: 20 * MB },
      verified: { candidateCount: candidates.length, fileCount: 6, byteSize: 10 * MB },
    },
    limits: { maxCandidates: 200, maxParts: 10, secondsPerFile: 0.5, bytesPerSecond: 2 * MB, keptForHours: 48 },
    documentTypes: [],
    ...overrides,
  };
}

function download(overrides: Partial<DocumentDownload> = {}): DocumentDownload {
  return {
    id: "d1",
    status: "ready",
    documentSet: "all",
    candidateSet: "with_documents",
    groupId: "d1",
    partNumber: 1,
    partCount: 1,
    filterCodes: ["craft_code", "document_status"],
    documentTypes: [],
    requestedBy: { id: "u1", role: "developer", name: "Adil" },
    candidateCount: 20,
    processedCount: 20,
    fileCount: 118,
    byteSize: 180 * MB,
    estimatedByteSize: 181 * MB,
    createdAt: "2026-12-08T09:00:00Z",
    completedAt: "2026-12-08T09:02:00Z",
    expiresAt: "2026-12-10T09:02:00Z",
    ...overrides,
  };
}

async function renderPage({
  candidates = [candidate(), candidate({ id: "c2", fullName: "Bilal Raza", registrationNumber: undefined })],
  page = {} as Partial<DocumentDownloadCandidatePage>,
  history = [] as DocumentDownload[],
  runningCampaign = null as { id: string; stageCodes?: string[] } | null,
  permissions = ["download_candidate_documents", "delete_candidate_document_zips"],
} = {}) {
  vi.mocked(adminCampaignClient.getRunningCampaign).mockResolvedValue(runningCampaign as never);
  client.listCandidates.mockResolvedValue(candidatePage(candidates, page));
  client.list.mockResolvedValue({ downloads: history, page: 1, totalPages: 1 });
  renderWithStaff(await signInAs(ADMIN, permissions), <DocumentDownloadsPage />);
  await screen.findByRole("link", { name: candidates[0]?.fullName ?? "" }).catch(() => undefined);
}

const openDownloads = () => fireEvent.click(screen.getByRole("tab", { name: /^Downloads/ }));

beforeEach(() => vi.stubEnv("VITE_API_BASE_URL", "http://localhost:3000/api/v1"));

afterEach(() => {
  Object.values(client).forEach((fn) => fn.mockReset());
  vi.mocked(openDownloadLink).mockReset();
  vi.mocked(triggerBlobDownload).mockReset();
  vi.unstubAllEnvs();
});

describe("DocumentDownloadsPage", () => {
  it("lists candidates with their documents and estimates the whole list", async () => {
    await renderPage();

    expect(screen.getByRole("link", { name: "Ahmed Khan" })).toHaveAttribute("href", "/admin/candidates/c1");
    // The tick-all sentence appears once, above the table; the column has a short header.
    expect(screen.getAllByText("Select every candidate on this page")).toHaveLength(1);
    expect(screen.getByRole("columnheader", { name: "Select" })).toBeInTheDocument();
    expect(screen.getAllByText("35202-1234567-1")).toHaveLength(2);
    expect(screen.getAllByText("6 files · 9 MB")).toHaveLength(2);
    expect(screen.getByText("Everyone in this list: 2 · With documents: 2")).toBeInTheDocument();
    expect(screen.getByText("All documents: 20 MB · Verified only: 10 MB · About 15 sec to prepare")).toBeInTheDocument();
  });

  it("bases the time on the files, not on how many candidates are listed", async () => {
    // 150 candidates, but only 20 small files between them: seconds, not 30 minutes.
    await renderPage({ page: { totals: { candidateCount: 150, all: { fileCount: 20, byteSize: 42 * 1024 }, verified: { fileCount: 12, byteSize: 28 * 1024 } } } });

    expect(screen.getByText("All documents: 42 KB · Verified only: 28 KB · About 11 sec to prepare")).toBeInTheDocument();
  });

  it("shows the country filter only under all campaigns", async () => {
    await renderPage({ runningCampaign: { id: "camp-1" } });
    await waitFor(() => expect(adminCampaignClient.getRunningCampaign).toHaveBeenCalled());

    expect(screen.queryByLabelText("Country")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Craft")).toBeInTheDocument();
  });

  it("offers only the running campaign's country stages", async () => {
    await renderPage({ runningCampaign: { id: "camp-1", stageCodes: ["registered", "verified", "qvc_appointment_booked"] } });
    // Every stage is listed until the running campaign loads, so wait for the list to narrow.
    const stageValues = () => within(screen.getByLabelText("Stage")).getAllByRole("option").map((option) => option.getAttribute("value"));
    await waitFor(() => expect(stageValues()).toEqual(["", "registered", "verified", "qvc_appointment_booked"]));
  });

  it("filters by craft, stage and document status", async () => {
    await renderPage();
    expect(await screen.findByLabelText("Country")).toBeInTheDocument();
    await screen.findByRole("option", { name: "Mason" });

    fireEvent.change(screen.getByLabelText("Craft"), { target: { value: "mason" } });
    fireEvent.change(screen.getByLabelText("Documents"), { target: { value: "verified" } });
    fireEvent.change(screen.getByLabelText("Stage"), { target: { value: "verified" } });

    await waitFor(() =>
      expect(client.listCandidates).toHaveBeenLastCalledWith({ craftCode: "mason", documentStatus: "verified", stageCode: "verified", search: undefined }, 1)
    );

    fireEvent.change(screen.getByLabelText("Documents"), { target: { value: "without_documents" } });
    await waitFor(() => expect(client.listCandidates).toHaveBeenLastCalledWith(expect.objectContaining({ documentStatus: "without_documents" }), 1));
    expect(screen.getByRole("option", { name: "Has documents" })).toBeInTheDocument();
  });

  it("narrows the ZIP to document types chosen from the server's list", async () => {
    client.create.mockResolvedValue([download({ status: "queued" })]);
    const documentTypes = [
      { code: "passport", name: "Passport" },
      { code: "ppc", name: "PPC" },
      { code: "signature", name: "Signature" },
    ];
    await renderPage({ page: { documentTypes } });
    const field = screen.getByRole("button", { name: "Document types" });
    expect(field).toHaveTextContent("All document types");

    fireEvent.click(field);
    fireEvent.change(screen.getByPlaceholderText("Search document types"), { target: { value: "pp" } });
    expect(screen.getByRole("checkbox", { name: "PPC" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Passport" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "PPC" }));
    fireEvent.change(screen.getByPlaceholderText("Search document types"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Passport" }));

    expect(field).toHaveTextContent("Passport, PPC");
    // The sizes shown follow the chosen types.
    await waitFor(() => expect(client.listCandidates).toHaveBeenLastCalledWith({ documentTypeCodes: ["ppc", "passport"], search: undefined }, 1));

    fireEvent.click(screen.getByRole("button", { name: "Prepare ZIP – all documents" }));
    await waitFor(() =>
      expect(client.create).toHaveBeenCalledWith(expect.objectContaining({ documentSet: "all", filters: { documentTypeCodes: ["ppc", "passport"], search: undefined } }))
    );
  });

  it("goes back to every document type when the choice is cleared", async () => {
    await renderPage({ page: { documentTypes: [{ code: "passport", name: "Passport" }] } });
    fireEvent.click(screen.getByRole("button", { name: "Document types" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Passport" }));
    await waitFor(() => expect(client.listCandidates).toHaveBeenLastCalledWith(expect.objectContaining({ documentTypeCodes: ["passport"] }), 1));

    fireEvent.click(screen.getByRole("button", { name: "Clear, include all types" }));

    await waitFor(() => expect(client.listCandidates).toHaveBeenLastCalledWith({ documentTypeCodes: undefined, search: undefined }, 1));
    expect(screen.getByRole("button", { name: "Document types" })).toHaveTextContent("All document types");
  });

  it("asks for a ZIP of the ticked candidates", async () => {
    client.create.mockResolvedValue([download({ status: "queued" })]);
    await renderPage();

    fireEvent.click(screen.getByRole("checkbox", { name: "Select Bilal Raza" }));

    expect(screen.getByText("Ticked candidates: 1 · With documents: 1")).toBeInTheDocument();
    expect(screen.getByText("All documents: 9 MB · Verified only: 6 MB · About 8 sec to prepare")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Prepare ZIP – all documents" }));

    await waitFor(() =>
      expect(client.create).toHaveBeenCalledWith({
        documentSet: "all",
        candidateSet: "with_documents",
        filters: { search: undefined },
        candidateIds: ["c2"],
        idempotencyKey: expect.stringMatching(/^admin-document-download-/),
      })
    );
    expect(await screen.findByText("Everyone in this list: 2 · With documents: 2")).toBeInTheDocument();
  });

  it("asks for everyone the filters match when nobody is ticked", async () => {
    client.create.mockResolvedValue([download({ status: "queued" })]);
    await renderPage();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select every candidate on this page" }));
    expect(screen.getByText("Ticked candidates: 2 · With documents: 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear ticks" }));

    fireEvent.click(screen.getByRole("button", { name: "Prepare ZIP – verified documents only" }));

    await waitFor(() => expect(client.create).toHaveBeenCalledWith(expect.objectContaining({ documentSet: "verified", candidateSet: "with_documents", filters: { search: undefined } })));
    expect(client.create.mock.calls[0][0].candidateIds).toBeUndefined();
  });

  it("sends the filters with ticked candidates, so the ZIP is named after the craft", async () => {
    client.create.mockResolvedValue([download({ status: "queued" })]);
    await renderPage();
    await screen.findByRole("option", { name: "Mason" });
    fireEvent.change(screen.getByLabelText("Craft"), { target: { value: "mason" } });
    await waitFor(() => expect(client.listCandidates).toHaveBeenLastCalledWith(expect.objectContaining({ craftCode: "mason" }), 1));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Ahmed Khan" }));

    fireEvent.click(screen.getByRole("button", { name: "Prepare ZIP – all documents" }));

    await waitFor(() =>
      expect(client.create).toHaveBeenCalledWith(expect.objectContaining({ candidateIds: ["c1"], filters: expect.objectContaining({ craftCode: "mason" }) }))
    );
  });

  it("offers three ZIPs, counting only candidates with documents unless everyone is asked for", async () => {
    // A long list where few have documents is still one ZIP of documents.
    client.create.mockResolvedValue([download({ status: "queued" }), download({ id: "d2", status: "queued", partNumber: 2, partCount: 2 })]);
    await renderPage({
      page: {
        totals: {
          candidateCount: 318,
          all: { candidateCount: 12, fileCount: 20, byteSize: 42 * 1024 },
          verified: { candidateCount: 8, fileCount: 12, byteSize: 28 * 1024 },
        },
      },
    });

    expect(screen.getByText("Everyone in this list: 318 · With documents: 12")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prepare ZIP – all documents" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Prepare ZIP – verified documents only" })).toBeEnabled();
    expect(screen.getByText("More than 200 candidates come as several ZIP files of up to 200 each, in the list’s order.")).toBeInTheDocument();

    const success = vi.spyOn(toast, "success");
    fireEvent.click(screen.getByRole("button", { name: "Prepare ZIP – include all candidates and empty folders (2 ZIP files)" }));
    await waitFor(() => expect(client.create).toHaveBeenCalledWith(expect.objectContaining({ documentSet: "all", candidateSet: "everyone" })));
    await waitFor(() => expect(success).toHaveBeenCalledWith("2 ZIP files are being prepared. You can leave this page and return later."));
    success.mockRestore();
  });

  it("splits a long list into parts, each button counting its own candidates", async () => {
    await renderPage({
      page: {
        totals: {
          candidateCount: 450,
          all: { candidateCount: 450, fileCount: 900, byteSize: 900 * MB },
          verified: { candidateCount: 9, fileCount: 9, byteSize: MB },
        },
      },
    });

    expect(screen.getByText("About 15 min to prepare", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prepare ZIP – all documents (3 ZIP files)" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Prepare ZIP – verified documents only" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Prepare ZIP – include all candidates and empty folders (3 ZIP files)" })).toBeEnabled();
  });

  it("does not allow more candidates than one request holds", async () => {
    await renderPage({
      page: {
        totals: {
          candidateCount: 2500,
          all: { candidateCount: 1500, fileCount: 9000, byteSize: 900 * MB },
          verified: { candidateCount: 9, fileCount: 9, byteSize: MB },
        },
      },
    });

    expect(screen.getByText("Choose no more than 2,000 candidates in one request. Narrow the filters or tick candidates.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prepare ZIP – all documents (8 ZIP files)" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Prepare ZIP – verified documents only" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Prepare ZIP – include all candidates and empty folders (13 ZIP files)" })).toBeDisabled();
  });

  it("shows only the buttons that make sense for the Documents filter", async () => {
    await renderPage();
    const all = "Prepare ZIP – all documents";
    const verified = "Prepare ZIP – verified documents only";
    const everyone = "Prepare ZIP – include all candidates and empty folders";
    const shown = () => [all, verified, everyone].filter((name) => screen.queryByRole("button", { name }));
    const choose = async (value: string) => {
      fireEvent.change(screen.getByLabelText("Documents"), { target: { value } });
      await waitFor(() => expect(client.listCandidates).toHaveBeenLastCalledWith(expect.objectContaining({ documentStatus: value || undefined }), 1));
    };

    expect(shown()).toEqual([all, verified, everyone]);
    await choose("with_documents");
    expect(shown()).toEqual([all, verified]);
    await choose("pending");
    expect(shown()).toEqual([all]);
    await choose("verified");
    expect(shown()).toEqual([all]);
    expect(screen.queryByText(/to prepare$/)).toBeInTheDocument();
    await choose("");
    expect(shown()).toEqual([all, verified, everyone]);
  });

  it("offers no ZIP for candidates without documents, and says why", async () => {
    await renderPage();

    fireEvent.change(screen.getByLabelText("Documents"), { target: { value: "without_documents" } });

    expect(await screen.findByText("None of these candidates has documents to download yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Prepare ZIP/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/to prepare$/)).not.toBeInTheDocument();
  });

  it("offers nothing to download when nobody has documents", async () => {
    await renderPage({
      page: { totals: { candidateCount: 3, all: { candidateCount: 0, fileCount: 0, byteSize: 0 }, verified: { candidateCount: 0, fileCount: 0, byteSize: 0 } } },
    });

    expect(screen.getByRole("button", { name: "Prepare ZIP – all documents" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Prepare ZIP – verified documents only" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Prepare ZIP – include all candidates and empty folders" })).toBeDisabled();
  });

  it("shows why a ZIP could not be asked for", async () => {
    client.create.mockRejectedValue({ code: "VALIDATION_FAILED", message: "No candidate matches this choice." });
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Prepare ZIP – all documents" }));

    expect(await screen.findByText("No candidate matches this choice.")).toBeInTheDocument();
  });

  it("says when no candidate matches", async () => {
    await renderPage({ candidates: [] });

    expect(await screen.findByText("No candidates match")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prepare ZIP – all documents" })).not.toBeInTheDocument();
  });

  it("names the document types a ZIP holds, and nothing when it holds every type", async () => {
    await renderPage({
      history: [
        download({ id: "d1", groupId: "d1", documentTypes: [{ code: "passport", name: "Passport" }, { code: "ppc", name: "PPC" }] }),
        download({ id: "d2", groupId: "d2" }),
      ],
    });
    openDownloads();
    const history = within(await screen.findByRole("region", { name: "Download history" }));

    expect(history.getAllByText(/Only Passport, PPC/).length).toBeGreaterThan(0);
    expect(history.queryAllByText(/Only /)).toHaveLength(history.getAllByText(/Only Passport, PPC/).length);
  });

  it("shows each ZIP's progress and expiry on one line, with just the candidate count", async () => {
    await renderPage({
      history: [
        download({ id: "d1", groupId: "d1", status: "building", processedCount: 5, candidateCount: 20, filterCodes: ["chosen"] }),
        download({ id: "d2", groupId: "d2", candidateCount: 118 }),
        download({ id: "d3", groupId: "d3", status: "expired", filterCodes: [] }),
        download({ id: "d4", groupId: "d4", status: "failed" }),
      ],
    });
    openDownloads();
    const history = within(await screen.findByRole("region", { name: "Download history" }));

    expect(history.getByRole("progressbar", { name: "Preparing: 5 of 20 done" })).toBeInTheDocument();
    expect(history.getByText(/^\(until .*\)$/)).toBeInTheDocument();
    expect(history.getByText("118")).toBeInTheDocument();
    // Which filters were used is kept for the audit, not shown in the table.
    expect(history.queryByText(/Filters:|Ticked candidates/)).not.toBeInTheDocument();
    expect(history.getByText("Expired")).toBeInTheDocument();
    expect(history.getByText("Failed")).toBeInTheDocument();
    expect(history.getAllByRole("button", { name: /^Download the ZIP/ })).toHaveLength(1);
    expect(history.queryByText(/^Part /)).not.toBeInTheDocument();
  });

  it("labels and shades the parts of one request together", async () => {
    await renderPage({
      history: [
        download({ id: "a1", groupId: "a", partNumber: 1, partCount: 2, candidateCount: 200, candidateSet: "everyone" }),
        download({ id: "a2", groupId: "a", partNumber: 2, partCount: 2, candidateCount: 118, candidateSet: "everyone" }),
        download({ id: "b1", groupId: "b", partNumber: 1, partCount: 2, candidateCount: 199 }),
        download({ id: "b2", groupId: "b", partNumber: 2, partCount: 2, candidateCount: 50 }),
        download({ id: "c", groupId: "c", candidateCount: 7 }),
      ],
    });
    openDownloads();
    const history = within(await screen.findByRole("region", { name: "Download history" }));
    const row = (count: string) => history.getByText(count).closest("tr") as HTMLElement;

    expect(history.getAllByText("Part 1 of 2")).toHaveLength(2);
    expect(history.getAllByText("Part 2 of 2")).toHaveLength(2);
    // The request's heading says what the parts have in common, once.
    expect(history.getByText("All documents · Empty folders included · 318 candidates · 2 ZIP files · 2 of 2 ready")).toBeInTheDocument();
    expect(history.getByText("All documents · 249 candidates · 2 ZIP files · 2 of 2 ready")).toBeInTheDocument();
    expect(history.getAllByText(/ · Adil \(Developer\)$/)).toHaveLength(2);
    expect(history.getAllByText("Adil (Developer)")).toHaveLength(1);
    // One request's rows share a shade; the next request's differs; a single ZIP has none.
    expect(row("200")).toHaveClass("bg-brand-subtle/45", "border-s-brand");
    expect(row("118")).toHaveClass("bg-brand-subtle/45");
    expect(row("199")).toHaveClass("bg-warning-subtle/55", "border-s-warning");
    expect(row("50")).toHaveClass("bg-warning-subtle/55");
    expect(row("7").className).not.toMatch(/bg-(brand|warning)-subtle/);
    // The last part closes the request's card on a phone; the first does not.
    expect(row("118")).toHaveClass("download-group-last");
    expect(row("200")).not.toHaveClass("download-group-last");
    expect(row("50")).toHaveClass("download-group-last");
    expect(row("7")).not.toHaveClass("download-group");
  });

  it("keeps a part's Part badge in its first cell and its two buttons together", async () => {
    await renderPage({ history: [download({ id: "a1", groupId: "a", partNumber: 1, partCount: 2, candidateCount: 200 }), download({ id: "a2", groupId: "a", partNumber: 2, partCount: 2, candidateCount: 118 })] });
    openDownloads();
    const history = within(await screen.findByRole("region", { name: "Download history" }));
    const part = history.getByText("Part 1 of 2");

    expect(part.closest("td")).toBe(part.closest("tr")?.querySelector("td"));
    const [download1] = history.getAllByRole("button", { name: /^Download the ZIP/ });
    const delete1 = history.getAllByRole("button", { name: /^Delete the ZIP/ })[0];
    expect(download1.parentElement).toBe(delete1.parentElement);
    expect(download1.closest("td")).toHaveAttribute("data-phone-full");
  });

  it("downloads every part of a request with one button once all are ready", async () => {
    client.access
      .mockResolvedValueOnce({ url: "/rails/active_storage/blobs/proxy/a/one.zip?disposition=attachment", expiresAt: "2026-12-08T09:07:00Z" })
      .mockResolvedValueOnce({ url: "/rails/active_storage/blobs/proxy/b/two.zip?disposition=attachment", expiresAt: "2026-12-08T09:07:00Z" });
    await renderPage({
      history: [
        download({ id: "a1", groupId: "a", partNumber: 1, partCount: 2, candidateCount: 200 }),
        download({ id: "a2", groupId: "a", partNumber: 2, partCount: 2, candidateCount: 118 }),
        download({ id: "c", groupId: "c", candidateCount: 7 }),
      ],
    });
    openDownloads();

    fireEvent.click(await screen.findByRole("button", { name: /^Download all 2 ZIP files requested/ }));

    await waitFor(() => expect(openDownloadLink).toHaveBeenCalledTimes(2), { timeout: 4000 });
    expect(client.access.mock.calls).toEqual([["a1"], ["a2"]]);
    expect(vi.mocked(openDownloadLink).mock.calls.map(([url]) => url)).toEqual([
      "http://localhost:3000/rails/active_storage/blobs/proxy/a/one.zip?disposition=attachment",
      "http://localhost:3000/rails/active_storage/blobs/proxy/b/two.zip?disposition=attachment",
    ]);
    // A single ZIP has no heading and no Download all.
    expect(screen.getAllByRole("button", { name: /^Download all/ })).toHaveLength(1);
  });

  it("offers Download all only when every part of the request is ready", async () => {
    await renderPage({
      history: [
        download({ id: "a1", groupId: "a", partNumber: 1, partCount: 2 }),
        download({ id: "a2", groupId: "a", partNumber: 2, partCount: 2, status: "building", processedCount: 3 }),
        download({ id: "b1", groupId: "b", partNumber: 1, partCount: 3 }),
      ],
    });
    openDownloads();
    const history = within(await screen.findByRole("region", { name: "Download history" }));

    expect(history.getByText(/1 of 2 ready/)).toBeInTheDocument();
    // Request b has only part 1 on this page, so it is not offered either.
    expect(history.getByText(/3 ZIP files · 1 of 3 ready/)).toBeInTheDocument();
    expect(history.queryByRole("button", { name: /^Download all/ })).not.toBeInTheDocument();
  });

  it("says when one of the files could not be downloaded", async () => {
    client.access.mockRejectedValue({ code: "VALIDATION_FAILED", message: "This download is not available." });
    await renderPage({
      history: [download({ id: "a1", groupId: "a", partNumber: 1, partCount: 2 }), download({ id: "a2", groupId: "a", partNumber: 2, partCount: 2 })],
    });
    openDownloads();

    fireEvent.click(await screen.findByRole("button", { name: /^Download all 2 ZIP files requested/ }));

    expect(await screen.findByText("This download is not available.")).toBeInTheDocument();
    expect(openDownloadLink).not.toHaveBeenCalled();
  });

  it("downloads a ready ZIP through a fresh short-lived link", async () => {
    client.access.mockResolvedValue({ url: "/rails/active_storage/blobs/proxy/abc/candidate-documents.zip?disposition=attachment", expiresAt: "2026-12-08T09:07:00Z" });
    await renderPage({ history: [download()] });
    openDownloads();

    fireEvent.click(await screen.findByRole("button", { name: /^Download the ZIP/ }));

    await waitFor(() => expect(openDownloadLink).toHaveBeenCalledWith("http://localhost:3000/rails/active_storage/blobs/proxy/abc/candidate-documents.zip?disposition=attachment"));
    expect(client.access).toHaveBeenCalledWith("d1");
  });

  it("deletes a ready ZIP after a confirmation, keeping the row as Deleted", async () => {
    client.remove.mockResolvedValue(download({ status: "deleted" }));
    await renderPage({ history: [download({ id: "r", groupId: "r", candidateCount: 33 })] });
    openDownloads();
    const success = vi.spyOn(toast, "success");

    const deleteButton = await screen.findByRole("button", { name: /^Delete the ZIP/ });
    expect(deleteButton).toHaveClass("bg-danger");
    fireEvent.click(deleteButton);
    const dialog = within(await screen.findByRole("dialog", { name: "Delete this ZIP?" }));
    expect(dialog.getByText(/deleted from the server permanently/)).toBeInTheDocument();
    expect(client.remove).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Delete ZIP" }));

    await waitFor(() => expect(client.remove).toHaveBeenCalledWith("r"));
    await waitFor(() => expect(success).toHaveBeenCalledWith("The ZIP was deleted."));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    success.mockRestore();
  });

  it("shows no Delete button to staff without the delete permission", async () => {
    await renderPage({ history: [download()], permissions: ["download_candidate_documents"] });
    openDownloads();

    expect(await screen.findByRole("button", { name: /^Download the ZIP/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete the ZIP/ })).not.toBeInTheDocument();
  });

  it("keeps the ZIP when the confirmation is cancelled", async () => {
    await renderPage({ history: [download()] });
    openDownloads();

    fireEvent.click(await screen.findByRole("button", { name: /^Delete the ZIP/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(client.remove).not.toHaveBeenCalled();
  });

  it("says why a ZIP could not be deleted, inside the dialog", async () => {
    client.remove.mockRejectedValue({ code: "VALIDATION_FAILED", message: "Only a ready download can be deleted." });
    await renderPage({ history: [download()] });
    openDownloads();

    fireEvent.click(await screen.findByRole("button", { name: /^Delete the ZIP/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete ZIP" }));

    expect(await within(screen.getByRole("dialog")).findByText("Only a ready download can be deleted.")).toBeInTheDocument();
  });

  it("shows a deleted ZIP as Deleted, with Prepare again and nothing to delete or download", async () => {
    client.retry.mockResolvedValue(download({ id: "n", status: "queued" }));
    await renderPage({ history: [download({ id: "x", groupId: "x", status: "deleted", candidateCount: 36 })] });
    openDownloads();
    const history = within(await screen.findByRole("region", { name: "Download history" }));
    const row = within(history.getByText("36").closest("tr") as HTMLElement);

    expect(row.getByText("Deleted")).toBeInTheDocument();
    expect(row.queryByRole("button", { name: /^Delete the ZIP|^Download the ZIP/ })).not.toBeInTheDocument();

    fireEvent.click(row.getByRole("button", { name: /^Prepare again the ZIP/ }));
    await waitFor(() => expect(client.retry).toHaveBeenCalledWith("x", expect.any(String)));
  });

  it("says when a ZIP can no longer be downloaded", async () => {
    client.access.mockRejectedValue({ code: "VALIDATION_FAILED", message: "This download is not available." });
    await renderPage({ history: [download()] });
    openDownloads();

    fireEvent.click(await screen.findByRole("button", { name: /^Download the ZIP/ }));

    expect(await screen.findByText("This download is not available.")).toBeInTheDocument();
    expect(openDownloadLink).not.toHaveBeenCalled();
  });

  it("opens on Prepare download, and asking for a ZIP takes the page to Downloads", async () => {
    client.create.mockResolvedValue([download({ id: "d9", status: "queued", processedCount: 0 })]);
    client.list.mockResolvedValue({ downloads: [], page: 1, totalPages: 1 });
    await renderPage();
    expect(screen.getByRole("tab", { name: "Prepare download" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Download history", hidden: true })).not.toBeVisible();

    const success = vi.spyOn(toast, "success");
    fireEvent.click(screen.getByRole("button", { name: "Prepare ZIP – all documents" }));

    await waitFor(() => expect(success).toHaveBeenCalledWith("Your ZIP is being prepared. You can leave this page and return later."));
    expect(screen.getByRole("tab", { name: /^Downloads/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Download history" })).toBeVisible();
    success.mockRestore();
  });

  it("keeps the choices made on Prepare download while Downloads is open", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Bilal Raza" }));

    openDownloads();
    fireEvent.click(screen.getByRole("tab", { name: "Prepare download" }));

    expect(screen.getByRole("checkbox", { name: "Select Bilal Raza" })).toBeChecked();
  });

  it("says when ZIPs are ready, on the tab and above the candidates, and links to them", async () => {
    await renderPage({ history: [download({ id: "r1", groupId: "r1" }), download({ id: "r2", groupId: "r2" }), download({ id: "f1", groupId: "f1", status: "failed" })] });

    expect(await screen.findByRole("tab", { name: "Downloads (2 ready)" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 ZIP files are ready");

    fireEvent.click(screen.getByRole("button", { name: "View downloads" }));

    expect(screen.getByRole("region", { name: "Download history" })).toBeVisible();
  });

  it("shows no ready notice while nothing is ready", async () => {
    await renderPage({ history: [download({ status: "queued" }), download({ id: "d2", status: "building", processedCount: 2 })] });

    await waitFor(() => expect(client.list).toHaveBeenCalled());
    expect(screen.getByRole("tab", { name: "Downloads" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows queued, preparing, ready, failed and expired, with an action only where it helps", async () => {
    await renderPage({
      history: [
        download({ id: "q", groupId: "q", status: "queued", processedCount: 0, candidateCount: 31 }),
        download({ id: "b", groupId: "b", status: "building", processedCount: 4, candidateCount: 32 }),
        download({ id: "r", groupId: "r", candidateCount: 33 }),
        download({ id: "f", groupId: "f", status: "failed", candidateCount: 34 }),
        download({ id: "e", groupId: "e", status: "expired", candidateCount: 35 }),
      ],
    });
    openDownloads();
    const history = within(await screen.findByRole("region", { name: "Download history" }));
    const row = (count: string) => within(history.getByText(count).closest("tr") as HTMLElement);

    expect(row("31").getByText("Queued")).toBeInTheDocument();
    expect(row("32").getByRole("progressbar", { name: "Preparing: 4 of 32 done" })).toBeInTheDocument();
    expect(row("33").getByText("Ready")).toBeInTheDocument();
    expect(row("33").getByRole("button", { name: /^Download the ZIP/ })).toHaveTextContent("Download ZIP");
    expect(row("34").getByText("Failed")).toBeInTheDocument();
    expect(row("34").getByRole("button", { name: /^Retry the ZIP/ })).toHaveTextContent("Retry");
    expect(row("35").getByText("Expired")).toBeInTheDocument();
    expect(row("35").getByRole("button", { name: /^Prepare again the ZIP/ })).toHaveTextContent("Prepare again");
    expect(row("31").queryByRole("button")).not.toBeInTheDocument();
    expect(row("32").queryByRole("button")).not.toBeInTheDocument();
  });

  it("asks again for a failed or expired ZIP", async () => {
    client.retry.mockResolvedValue(download({ id: "n", status: "queued" }));
    await renderPage({ history: [download({ id: "f", groupId: "f", status: "failed" }), download({ id: "e", groupId: "e", status: "expired", candidateCount: 35 })] });
    openDownloads();
    const success = vi.spyOn(toast, "success");

    fireEvent.click(await screen.findByRole("button", { name: /^Retry the ZIP/ }));
    await waitFor(() => expect(client.retry).toHaveBeenCalledWith("f", expect.stringMatching(/^admin-document-download-/)));
    await waitFor(() => expect(success).toHaveBeenCalledWith("Your ZIP is being prepared. You can leave this page and return later."));

    fireEvent.click(screen.getByRole("button", { name: /^Prepare again the ZIP/ }));
    await waitFor(() => expect(client.retry).toHaveBeenLastCalledWith("e", expect.any(String)));
    success.mockRestore();
  });

  it("says why a ZIP could not be asked for again", async () => {
    client.retry.mockRejectedValue({ code: "VALIDATION_FAILED", message: "Only a failed or expired download can be asked for again." });
    await renderPage({ history: [download({ status: "failed" })] });
    openDownloads();

    fireEvent.click(await screen.findByRole("button", { name: /^Retry the ZIP/ }));

    expect(await screen.findByText("Only a failed or expired download can be asked for again.")).toBeInTheDocument();
  });

  it("reads in Urdu", async () => {
    window.localStorage.setItem("descon.language", "ur");
    await renderPage({ history: [download()] });

    expect(await screen.findByRole("heading", { name: "دستاویزات ڈاؤن لوڈ کریں" })).toBeInTheDocument();
    expect(await screen.findByText("تیار")).toBeInTheDocument();
    window.localStorage.removeItem("descon.language");
  });

  it("shows a forbidden state to staff without the permission", async () => {
    vi.mocked(adminCampaignClient.getRunningCampaign).mockResolvedValue(null);
    client.listCandidates.mockRejectedValue({ code: "FORBIDDEN" });
    client.list.mockRejectedValue({ code: "FORBIDDEN" });
    renderWithStaff(await signInAs(ADMIN), <DocumentDownloadsPage />);

    await waitFor(() => expect(screen.getAllByText("Access restricted")).toHaveLength(2));
  });
});

describe("CandidateDocumentsArchiveButton", () => {
  async function renderButton() {
    renderWithStaff(await signInAs(ADMIN, ["download_candidate_documents"]), <CandidateDocumentsArchiveButton candidateId="c1" />);
  }

  it("downloads the candidate's documents as one ZIP", async () => {
    const blob = new Blob(["zip"]);
    client.candidateArchive.mockResolvedValue({ blob, filename: "Ahmed Khan_35202-1234567-1_500123.zip" });
    await renderButton();

    fireEvent.click(screen.getByRole("button", { name: "Download all documents" }));

    await waitFor(() => expect(triggerBlobDownload).toHaveBeenCalledWith(blob, "Ahmed Khan_35202-1234567-1_500123.zip"));
    expect(client.candidateArchive).toHaveBeenCalledWith("c1");
  });

  it("says when there is nothing to download", async () => {
    client.candidateArchive.mockRejectedValue({ code: "VALIDATION_FAILED", message: "This candidate has no submitted documents to download." });
    await renderButton();

    fireEvent.click(screen.getByRole("button", { name: "Download all documents" }));

    expect(await screen.findByText("This candidate has no submitted documents to download.")).toBeInTheDocument();
  });
});
