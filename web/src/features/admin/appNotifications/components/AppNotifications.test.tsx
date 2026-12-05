import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adminAppNotificationsClient } from "../../../../lib/admin-app-notifications-client";
import type { AppAnnouncement } from "../../../../lib/admin-app-notifications-client";
import { adminCandidateClient } from "../../../../lib/admin-candidates-client";
import { ADMIN, renderWithStaff, signInAs } from "../../bulkCalls/components/bulkCallTestSupport";
import { AppNotificationsPage } from "./AppNotificationsPage";
import { CandidateNotificationsCard } from "./CandidateNotificationsCard";

vi.mock("../../../../lib/admin-app-notifications-client", () => ({
  adminAppNotificationsClient: {
    getSetting: vi.fn(),
    updateSetting: vi.fn(),
    countRecipients: vi.fn(),
    send: vi.fn(),
    get: vi.fn(),
    list: vi.fn(),
    listRecipients: vi.fn(),
    listForCandidate: vi.fn(),
  },
}));
vi.mock("../../../../lib/admin-candidates-client", () => ({
  adminCandidateClient: {
    listCandidates: vi.fn(),
    getCountries: vi.fn(() => Promise.resolve([])),
  },
}));

const client = vi.mocked(adminAppNotificationsClient);
const candidates = vi.mocked(adminCandidateClient);

function foundCandidates(...rows: { id: string; fullName: string; active?: boolean }[]) {
  candidates.listCandidates.mockResolvedValue({
    items: rows.map((row) => ({ cnic: "35202-1234567-1", active: true, assignment: null, ...row })),
    pagination: { page: 1, perPage: 50, totalCount: rows.length, totalPages: 1 },
  } as never);
}

afterEach(() => {
  Object.values(client).forEach((fn) => fn.mockReset());
  candidates.listCandidates.mockReset();
});

function announcement(overrides: Partial<AppAnnouncement> = {}): AppAnnouncement {
  return {
    id: "a-1",
    titleEn: "Office closed",
    bodyEn: "Closed on Friday.",
    audience: {},
    recipientCount: 120,
    createdBy: { id: "u-1", role: "developer", name: "Adil" },
    createdAt: "2026-12-03T09:00:00Z",
    ...overrides,
  };
}

async function renderPage({
  enabled = true,
  sent = [] as AppAnnouncement[],
  permissions = ['manage_app_notifications', 'manage_app_notification_settings'],
} = {}) {
  client.getSetting.mockResolvedValue({ inAppEnabled: enabled, bellEnabled: true, tabEnabled: false });
  client.list.mockResolvedValue({ announcements: sent, page: 1, totalPages: 1 });
  renderWithStaff(await signInAs(ADMIN, permissions), <AppNotificationsPage />);
  await screen.findByRole("heading", { name: "Send a message" });
}

function write() {
  openSendTab();
  fireEvent.change(screen.getByLabelText("Title (English)"), { target: { value: " Office closed " } });
  fireEvent.change(screen.getByLabelText("Message (English)"), { target: { value: "Closed on Friday." } });
}

const openSendTab = () => fireEvent.click(screen.getAllByRole("tab")[0]);
const openSentTab = () => fireEvent.click(screen.getAllByRole("tab")[1]);
const openSettingsTab = () => fireEvent.click(screen.getAllByRole("tab")[2]);
const reviewButton = () => {
  if (!screen.queryByRole("button", { name: "Review and send" })) openSendTab();
  return screen.getByRole("button", { name: "Review and send" });
};
const chooseByHand = () => {
  openSendTab();
  fireEvent.change(screen.getByLabelText("Send to"), { target: { value: "chosen" } });
};
const candidateBox = () => screen.getByRole("combobox", { name: "Candidates" });

describe("AppNotificationsPage", () => {
  it("puts sending first, history second and the occasional settings last", async () => {
    await renderPage({ sent: [announcement()] });

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Send message", "Message history", "Settings"]);
    expect(screen.getByRole("heading", { name: "Latest sent message" })).toBeInTheDocument();
    expect(await screen.findByRole("columnheader", { name: "Message" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Candidates" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Sent at" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Details" })).toHaveAttribute("href", "/admin/app-notifications/messages/a-1");
  });

  it("hides Settings when staff may send and review messages but may not change notification settings", async () => {
    await renderPage({ permissions: ['manage_app_notifications'] });

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Send message", "Message history"]);
    expect(screen.queryByRole("tab", { name: "Settings" })).not.toBeInTheDocument();
  });

  it("turns notifications on, which allows sending", async () => {
    client.updateSetting.mockResolvedValue({ inAppEnabled: true, bellEnabled: true, tabEnabled: false });
    await renderPage({ enabled: false });
    write();
    expect(screen.getByText("Turn notifications on to send a message.")).toBeInTheDocument();
    expect(reviewButton()).toBeDisabled();

    openSettingsTab();
    fireEvent.click(screen.getByRole("switch"));

    await waitFor(() => expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true"));
    expect(client.updateSetting).toHaveBeenCalledWith({ inAppEnabled: true });
    openSendTab();
    expect(reviewButton()).toBeEnabled();
  });

  it("sets the bell and the tab each on its own", async () => {
    client.updateSetting.mockResolvedValue({ inAppEnabled: true, bellEnabled: true, tabEnabled: true });
    await renderPage();
    openSettingsTab();
    const bell = screen.getByRole("checkbox", { name: "Bell at the top of each tab page" });
    const tab = screen.getByRole("checkbox", { name: "Notifications tab in the bottom bar" });
    expect(bell).toBeChecked();
    expect(tab).not.toBeChecked();

    fireEvent.click(tab);

    await waitFor(() => expect(client.updateSetting).toHaveBeenCalledWith({ tabEnabled: true }));
    await waitFor(() => expect(tab).toBeChecked());
    expect(bell).toBeChecked();
    await waitFor(() => expect(bell).toBeEnabled());

    fireEvent.click(bell);

    await waitFor(() => expect(client.updateSetting).toHaveBeenLastCalledWith({ bellEnabled: false }));
  });

  it("shows how many it will reach, then sends once confirmed", async () => {
    client.countRecipients.mockResolvedValue(120);
    client.send.mockResolvedValue(announcement());
    await renderPage();
    expect(reviewButton()).toBeDisabled();
    write();

    fireEvent.click(reviewButton());

    expect(await screen.findByText("“Office closed” will be sent to this many candidates: 120.")).toBeInTheDocument();
    expect(client.send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Send now" }));

    await waitFor(() =>
      expect(client.send).toHaveBeenCalledWith(
        expect.objectContaining({
          titleEn: "Office closed",
          bodyEn: "Closed on Friday.",
          idempotencyKey: expect.stringMatching(/^admin-app-announcement-/),
        })
      )
    );
    await waitFor(() => expect(screen.getByLabelText("Title (English)")).toHaveValue(""));
  });

  it("picks several candidates in one searchable box and removes one by its tag", async () => {
    foundCandidates(
      { id: "c1", fullName: "Ahmed Khan" },
      { id: "c2", fullName: "Bilal Raza" },
      { id: "c3", fullName: "Gone Person", active: false }
    );
    client.countRecipients.mockResolvedValue(1);
    await renderPage();
    write();
    chooseByHand();
    expect(reviewButton()).toBeDisabled();

    fireEvent.click(candidateBox());
    fireEvent.click(await screen.findByRole("option", { name: "Ahmed Khan · 35202-1234567-1" }));
    // The list stays open for the next pick.
    fireEvent.click(screen.getByRole("option", { name: "Bilal Raza · 35202-1234567-1" }));
    expect(screen.queryByRole("option", { name: /Gone Person/ })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Ahmed Khan/ })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("button", { name: "Remove Ahmed Khan" }));
    expect(screen.queryByRole("button", { name: "Remove Ahmed Khan" })).not.toBeInTheDocument();
    fireEvent.click(reviewButton());

    expect(await screen.findByRole("button", { name: "Send now" })).toBeInTheDocument();
    expect(client.countRecipients).toHaveBeenCalledWith({ candidateIds: ["c2"] });
  });

  it("keeps every pick made in quick succession", async () => {
    foundCandidates({ id: "c1", fullName: "Ahmed Khan" }, { id: "c2", fullName: "Bilal Raza" });
    await renderPage();
    chooseByHand();
    fireEvent.click(candidateBox());
    const first = await screen.findByRole("option", { name: /Ahmed Khan/ });

    // Both clicks land before the screen has redrawn.
    act(() => {
      first.click();
      screen.getByRole("option", { name: /Bilal Raza/ }).click();
    });

    expect(screen.getByRole("button", { name: "Remove Ahmed Khan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Bilal Raza" })).toBeInTheDocument();
  });

  it("picks with the keyboard, and unpicks by picking again", async () => {
    foundCandidates({ id: "c1", fullName: "Ahmed Khan" });
    await renderPage();
    write();
    chooseByHand();
    fireEvent.click(candidateBox());
    await screen.findByRole("option", { name: /Ahmed Khan/ });

    fireEvent.keyDown(candidateBox(), { key: "ArrowDown" });
    fireEvent.keyDown(candidateBox(), { key: "Enter" });
    expect(screen.getByRole("button", { name: "Remove Ahmed Khan" })).toBeInTheDocument();
    expect(client.countRecipients).not.toHaveBeenCalled();

    fireEvent.keyDown(candidateBox(), { key: "Enter" });
    expect(screen.queryByRole("button", { name: "Remove Ahmed Khan" })).not.toBeInTheDocument();
    expect(reviewButton()).toBeDisabled();
  });

  it("searches as you type and says when nobody is found or nobody matches", async () => {
    foundCandidates();
    client.countRecipients.mockResolvedValue(0);
    await renderPage();
    write();
    chooseByHand();
    fireEvent.change(candidateBox(), { target: { value: "zzz" } });

    await waitFor(() =>
      expect(candidates.listCandidates).toHaveBeenLastCalledWith({ search: "zzz" }, "full_name", { number: 1, size: 50 })
    );
    expect(await screen.findByText("No active candidate found.")).toBeInTheDocument();
    fireEvent.blur(candidateBox());
    expect(candidateBox()).toHaveValue("");

    fireEvent.change(screen.getByLabelText("Send to"), { target: { value: "all" } });
    fireEvent.click(reviewButton());
    expect(await screen.findByText("No active candidate matches this choice.")).toBeInTheDocument();
  });

  it("needs only the message, quoting it when there is no title", async () => {
    client.countRecipients.mockResolvedValue(2);
    client.send.mockResolvedValue(announcement({ titleEn: undefined }));
    await renderPage();
    fireEvent.change(screen.getByLabelText("Message (English)"), { target: { value: "Closed on Friday." } });

    fireEvent.click(reviewButton());
    expect(await screen.findByText("“Closed on Friday.” will be sent to this many candidates: 2.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send now" }));

    await waitFor(() => expect(client.send).toHaveBeenCalled());
    expect(client.send.mock.calls[0][0].titleEn).toBeUndefined();
  });

  it("says who will read what, and sends a message written only in Urdu", async () => {
    client.countRecipients.mockResolvedValue(2);
    client.send.mockResolvedValue(announcement({ titleEn: undefined, bodyEn: undefined, bodyUr: "دفتر بند ہے" }));
    await renderPage();
    expect(screen.getByText("Write the message in English, Urdu or both.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Message (English)"), { target: { value: "Office closed" } });
    expect(screen.getByText(/Only English is written/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Message (Urdu)"), { target: { value: "دفتر بند ہے" } });
    expect(screen.getByText(/Both are written/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Message (English)"), { target: { value: "" } });

    fireEvent.click(reviewButton());
    expect(await screen.findByText("“دفتر بند ہے” will be sent to this many candidates: 2.")).toBeInTheDocument();
    expect(screen.getAllByText(/Only Urdu is written/)).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Send now" }));

    await waitFor(() => expect(client.send).toHaveBeenCalled());
    expect(client.send.mock.calls[0][0]).toMatchObject({ bodyUr: "دفتر بند ہے" });
    expect(client.send.mock.calls[0][0].bodyEn).toBeUndefined();
  });

  it("does not allow a title without a message in its language", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText("Title (Urdu)"), { target: { value: "دفتر بند" } });
    expect(screen.queryByText(/message too/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Message (English)"), { target: { value: "Office closed" } });

    expect(screen.getByText("Write the Urdu message too, or remove the Urdu title.")).toBeInTheDocument();
    expect(reviewButton()).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Title (Urdu)"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Title (English)"), { target: { value: "Office" } });
    fireEvent.change(screen.getByLabelText("Message (English)"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Message (Urdu)"), { target: { value: "دفتر بند ہے" } });

    expect(screen.getByText("Write the English message too, or remove the English title.")).toBeInTheDocument();
    expect(reviewButton()).toBeDisabled();
  });

  it("lists a message written only in Urdu", async () => {
    await renderPage({ sent: [announcement({ titleEn: undefined, bodyEn: undefined, bodyUr: "دفتر بند ہے" })] });
    openSentTab();

    expect(await screen.findByText("دفتر بند ہے")).toBeInTheDocument();
  });

  it("keeps the dialog and shows why when sending fails", async () => {
    client.countRecipients.mockResolvedValue(3);
    client.send.mockRejectedValue({ code: "VALIDATION_FAILED", message: "Turn app notifications on before sending a message." });
    await renderPage();
    write();
    fireEvent.click(reviewButton());

    fireEvent.click(await screen.findByRole("button", { name: "Send now" }));

    expect(await screen.findByText("Turn app notifications on before sending a message.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send now" })).toBeInTheDocument();
  });

  it("lists what was sent, to whom and by whom", async () => {
    await renderPage({
      sent: [
        announcement(),
        announcement({ id: "a-2", titleEn: "Bring your passport", audience: { candidate: { id: "c1", fullName: "Ahmed Khan" } }, recipientCount: 1 }),
        announcement({ id: "a-3", titleEn: "Come early", audience: { chosenCandidates: true }, recipientCount: 3 }),
      ],
    });
    openSentTab();

    expect(await screen.findByText("Office closed")).toBeInTheDocument();
    expect(screen.getByText("Ahmed Khan")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Chosen candidates" })).toBeInTheDocument();
    expect(screen.getByText("120")).toBeInTheDocument();

    expect(screen.getAllByRole("link", { name: "Details" })[0]).toHaveAttribute("href", "/admin/app-notifications/messages/a-1");
    expect(screen.getAllByRole("link", { name: "Open sent message details" })).toHaveLength(3);
  });

  it("reads in Urdu, showing a message’s Urdu wording", async () => {
    window.localStorage.setItem("descon.language", "ur");
    client.getSetting.mockResolvedValue({ inAppEnabled: true });
    client.list.mockResolvedValue({ announcements: [announcement({ titleUr: "دفتر بند" })], page: 1, totalPages: 1 });
    renderWithStaff(
      await signInAs(ADMIN, ['manage_app_notifications', 'manage_app_notification_settings']),
      <AppNotificationsPage />
    );

    expect(await screen.findByRole("heading", { name: "پیغام بھیجیں" })).toBeInTheDocument();
    openSentTab();
    expect(await screen.findByText("دفتر بند")).toBeInTheDocument();
    window.localStorage.removeItem("descon.language");
  });

  it("shows a forbidden state to staff without the permission", async () => {
    client.getSetting.mockRejectedValue({ code: "FORBIDDEN" });
    renderWithStaff(await signInAs(ADMIN), <AppNotificationsPage />);

    expect(await screen.findByText("Access restricted")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(client.list).not.toHaveBeenCalled();
  });
});

describe("CandidateNotificationsCard", () => {
  const entry = {
    id: "n-1",
    fromStaff: false,
    title: { en: "QVC appointment", ur: "کیو وی سی" },
    body: { en: "Your QVC appointment is on 12-12-2026.", ur: "…" },
    read: true,
    createdAt: "2026-12-03T09:00:00Z",
  };

  async function renderCard(inAppEnabled: boolean, notifications = [entry]) {
    client.listForCandidate.mockResolvedValue({ notifications, page: 1, totalPages: 1, inAppEnabled });
    renderWithStaff(await signInAs(ADMIN), <CandidateNotificationsCard candidateId="c1" candidateName="Ahmed Khan" />);
    await screen.findByText("In this candidate’s app");
  }

  it("lists what the candidate has, and whether they read it", async () => {
    await renderCard(true, [entry, { ...entry, id: "n-2", fromStaff: true, read: false, title: { en: "", ur: "" }, body: { en: "Come on Monday.", ur: "…" } }]);

    expect(screen.getByText("QVC appointment")).toBeInTheDocument();
    expect(screen.getByText("Read")).toBeInTheDocument();
    expect(screen.getByText("Automatic update")).toBeInTheDocument();
    expect(screen.getByText("Come on Monday.")).toBeInTheDocument();
    expect(screen.getByText("Not read")).toBeInTheDocument();
    expect(screen.getByText("Staff message")).toBeInTheDocument();
  });

  it("sends to this candidate without choosing anyone", async () => {
    client.countRecipients.mockResolvedValue(1);
    await renderCard(true, []);
    expect(screen.getByText("No notifications yet")).toBeInTheDocument();
    expect(screen.queryByLabelText("Send to")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Message (English)"), { target: { value: "Come on Monday." } });
    fireEvent.click(reviewButton());

    await waitFor(() => expect(client.countRecipients).toHaveBeenCalledWith({ candidateIds: ["c1"] }));
  });

  it("says when the candidate cannot see them, and does not allow sending", async () => {
    await renderCard(false);

    expect(screen.getByText("Notifications are switched off, so the candidate cannot see these yet.")).toBeInTheDocument();
    expect(reviewButton()).toBeDisabled();
  });
});
